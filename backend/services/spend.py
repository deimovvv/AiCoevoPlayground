"""
Gasto por persona y tope del mes (openspec/changes/tope-por-persona)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
La pantalla avisa cada operación paga (`POST /api/spend`, desde `lib/costLedger.ts`) con su costo
estimado; acá se suma por mail y por mes. `SpendGuard` corta los pedidos de generación de quien ya
llegó a su tope (`users.spend_cap_usd`; NULL = sin tope). Un admin nunca se bloquea.

Límites, a propósito: el número es el estimado de la tabla de precios, no la factura del proveedor;
y lo que no pasa por la pantalla (el MCP local con la llave de servicio) no se le cuenta a nadie.
"""
from datetime import datetime, timezone
from typing import Dict, Optional

from sqlalchemy import func, select
from starlette.responses import JSONResponse

from db import engine
from db.models import Spend, User

# Rutas que le pagan a un proveedor (Fal, kie, ElevenLabs, Veo). Sólo POST.
PAID_PREFIXES = (
    "/api/image-gen/", "/api/veo/", "/api/kling/", "/api/seedance/", "/api/flux3/", "/api/video-swap/create",
    "/api/tts", "/api/voices/design", "/api/voices/clone", "/api/music/generate", "/api/fal/",
    "/api/heygen-avatar4/create", "/api/synclipsync/create",
)


def month_start() -> datetime:
    now = datetime.now(timezone.utc)
    return now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)


async def spent_by_email(s) -> Dict[str, float]:
    rows = (await s.execute(select(Spend.email, func.sum(Spend.usd)).where(Spend.created_at >= month_start())
                            .group_by(Spend.email))).all()
    return {e: round(float(v or 0), 2) for e, v in rows}


async def status(s, email: str) -> dict:
    """{spent, cap}: lo gastado este mes y el tope (None = sin tope)."""
    spent = (await s.execute(select(func.sum(Spend.usd)).where(Spend.email == email, Spend.created_at >= month_start()))).scalar()
    cap = (await s.execute(select(User.spend_cap_usd).where(User.email == email))).scalar_one_or_none()
    return {"spent": round(float(spent or 0), 2), "cap": cap}


def blocked_message(st: dict) -> Optional[str]:
    if st["cap"] is None or st["spent"] < st["cap"]:
        return None
    return ("Llegaste a tu tope de este mes (USD %.2f de %.2f). Pedile a un admin que lo suba en Accesos."
            % (st["spent"], st["cap"]))


class SpendGuard:
    """Va adentro de RoleGuard: ya está `scope.state.user`."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["method"] != "POST" or not scope["path"].startswith(PAID_PREFIXES):
            return await self.app(scope, receive, send)
        user = (scope.get("state") or {}).get("user") or {}
        email = user.get("email")
        if not email or user.get("role") == "admin":
            return await self.app(scope, receive, send)
        engine()
        from db import _sessions  # se crea con engine()
        async with _sessions() as s:  # type: ignore[misc]
            msg = blocked_message(await status(s, email))
        if msg:
            return await JSONResponse({"detail": msg}, status_code=402)(scope, receive, send)
        return await self.app(scope, receive, send)
