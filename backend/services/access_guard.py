"""
Traba de Cloudflare Access en la propia app
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
En producción, Cloudflare Access pide el login antes de dejar pasar a app.<dominio> y
agrega a cada pedido un JWT firmado (header `Cf-Access-Jwt-Assertion`, cookie
`CF_Authorization`). Este middleware lo verifica: si falta o no es válido, 403.

Así, si Access queda mal configurado (pasó el 2026-10-17: el túnel se abrió y la app quedó
pública), la app no muestra nada igual.

- `CF_ACCESS_TEAM` (ej. `dawn-credit-95f3`): activa la traba. Sin ella (dev local) no hace nada.
- `CF_ACCESS_AUD`: el "Application Audience (AUD) Tag" de la app de Access. Si está, sólo
  vale un token emitido para ESA app.
- Abiertos (sin datos): `/api/health`, la puerta `/` y sus imágenes `/puerta/`. En la puerta, si hay
  sesión válida igual se reconoce (para mandar directo a Studio); si no, se muestra igual.
- Conectar Claude (openspec/changes/studio-en-claude): el descubrimiento OAuth, `/oauth/register`,
  `/oauth/token` y `/mcp` pasan sin JWT de Access (claude.ai llama desde la nube de Anthropic). `/mcp` exige
  su propio token. Un pedido con `Authorization: Bearer stk_…` válido entra como el mail de quien lo
  autorizó, y `roles.py` le aplica su rol como a cualquiera; si el token no sirve, 401.
- `/subida/<ticket>`: recibe archivos de la compu de quien usa el conector (routers/subidas.py). La llave es
  el ticket (30 minutos, lo pide alguien del equipo); sin ticket válido, 404.
"""

import logging
import os
from typing import Optional

import jwt
from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, PlainTextResponse

from services import oauth

log = logging.getLogger("access_guard")
OPEN_PATHS = {"/api/health", "/", "/oauth/register", "/oauth/token", "/mcp"}
OPEN_PREFIXES = ("/puerta/", "/.well-known/oauth-", "/subida/")


class AccessGuard:
    def __init__(self, app):
        self.app = app
        self.team = os.getenv("CF_ACCESS_TEAM", "").strip()
        self.aud = os.getenv("CF_ACCESS_AUD", "").strip() or None
        self.issuer = f"https://{self.team}.cloudflareaccess.com"
        self.jwks = jwt.PyJWKClient(f"{self.issuer}/cdn-cgi/access/certs", cache_keys=True) if self.team else None
        if self.team:
            log.warning("Access guard activo (team=%s, aud=%s)", self.team, "sí" if self.aud else "NO — falta CF_ACCESS_AUD")

    def _verify(self, token: str) -> dict:
        key = self.jwks.get_signing_key_from_jwt(token).key
        return jwt.decode(
            token, key, algorithms=["RS256"], issuer=self.issuer,
            audience=self.aud, options={"verify_aud": bool(self.aud)},
        )

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http":
            bearer = oauth.bearer_of(Request(scope).headers)
            if bearer:
                email = await oauth.email_for_token(bearer)
                if email is None:
                    return await JSONResponse({"detail": "El acceso de Claude venció o se cortó. Volvé a conectar."},
                                              status_code=401, headers={"WWW-Authenticate": 'Bearer error="invalid_token"'})(scope, receive, send)
                st = scope.setdefault("state", {})
                st["via_token"] = True
                if email != "local":           # «local» = token sacado en dev, sin Access: admin
                    st["access_email"] = email
                return await self.app(scope, receive, send)
        if not self.team or scope["type"] not in ("http", "websocket"):
            return await self.app(scope, receive, send)
        is_open = scope["path"] in OPEN_PATHS or scope["path"].startswith(OPEN_PREFIXES)
        req = Request(scope)
        token: Optional[str] = req.headers.get("cf-access-jwt-assertion") or req.cookies.get("CF_Authorization")
        claims = None
        if token:
            try:
                claims = await run_in_threadpool(self._verify, token)
            except Exception as e:  # firma, vencimiento, emisor o audiencia
                log.warning("Access: token rechazado en %s: %s", scope["path"], e)
        if claims is not None:
            # Persona: su mail. Token de servicio (Claude, scripts): no trae mail, trae common_name.
            who = claims.get("email") or (f"servicio:{claims['common_name']}" if claims.get("common_name") else None)
            scope.setdefault("state", {})["access_email"] = who
            # Fuera del try: un error de la app no es un token rechazado.
            return await self.app(scope, receive, send)
        if is_open:
            return await self.app(scope, receive, send)
        if scope["type"] == "websocket":
            return await send({"type": "websocket.close", "code": 1008})
        return await PlainTextResponse("Acceso restringido.", status_code=403)(scope, receive, send)
