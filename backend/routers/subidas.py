"""
Subidas: archivos de la compu de quien usa el conector remoto (openspec/changes/studio-en-claude, paso 3)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
El conector remoto corre en el servidor y no ve el disco de la persona. Para subir una entrega:
1. `pedir_subida` (MCP) → `POST /api/subidas` con el token de la persona: crea un link que vale 30 minutos.
2. Su Claude Code corre `curl -F files=@… <link>` → `POST /subida/<ticket>` (abierto: el ticket es la llave;
   Cloudflare Access no cubre `/subida`). Devuelve una referencia `subida:<ticket>/<archivo>` por archivo.
3. `subir_entrega`, `nueva_ronda` o `subir_a_mesa` reciben esas referencias; el MCP baja cada archivo con
   `GET /api/subidas/<ticket>/<archivo>` (sólo quien pidió el link) y lo manda como siempre.

Sólo equipo: un cliente no llega a `/api/subidas` (RoleGuard). Las carpetas se borran al día.
"""
import json
import re
import secrets
import shutil
import time
from pathlib import Path
from typing import List

from fastapi import APIRouter, File, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse

from routers.deliveries import _safe_name
from routers.oauth import public_base
from services.roles import is_client, user_of

router = APIRouter(tags=["subidas"])
DIR = Path(__file__).parent.parent / "data" / "subidas"
VIGENCIA_S = 30 * 60
BORRAR_DESPUES_S = 24 * 3600
LIMITE_BYTES = 95 * 1024 * 1024      # Cloudflare corta los pedidos de más de 100 MB
MAX_ARCHIVOS = 60
_TICKET = re.compile(r"^[A-Za-z0-9_-]{20,64}$")


def _limpiar() -> None:
    if not DIR.exists():
        return
    ahora = time.time()
    for d in DIR.iterdir():
        if d.is_dir() and ahora - d.stat().st_mtime > BORRAR_DESPUES_S:
            shutil.rmtree(d, ignore_errors=True)


def _meta(ticket: str) -> dict:
    if not _TICKET.match(ticket):
        raise HTTPException(status_code=404, detail="Ese link de subida no existe.")
    f = DIR / ticket / "meta.json"
    if not f.exists():
        raise HTTPException(status_code=404, detail="Ese link de subida no existe.")
    return json.loads(f.read_text())


@router.post("/api/subidas")
async def pedir(request: Request):
    if is_client(request):
        raise HTTPException(status_code=403, detail="No tenés acceso a esto.")
    _limpiar()
    ticket = secrets.token_urlsafe(24)
    d = DIR / ticket
    d.mkdir(parents=True)
    vence = time.time() + VIGENCIA_S
    (d / "meta.json").write_text(json.dumps({"email": user_of(request).get("email"), "vence": vence}))
    return {"url": f"{public_base(request)}/subida/{ticket}", "vence_en_minutos": VIGENCIA_S // 60,
            "limite_mb": LIMITE_BYTES // (1024 * 1024)}


@router.post("/subida/{ticket}")
async def recibir(ticket: str, files: List[UploadFile] = File(...)):
    meta = _meta(ticket)
    if time.time() > meta["vence"]:
        raise HTTPException(status_code=410, detail="El link venció (dura 30 minutos): pedir otro con pedir_subida.")
    d = DIR / ticket
    if len(list(d.iterdir())) - 1 + len(files) > MAX_ARCHIVOS:
        raise HTTPException(status_code=413, detail=f"Hasta {MAX_ARCHIVOS} archivos por link.")
    refs = []
    for up in files:
        name = _safe_name(up.filename or "archivo")
        if name == "meta.json":
            name = "archivo-meta.json"
        out, n = d / name, 1
        while out.exists():
            out, n = d / f"{Path(name).stem}-{n}{Path(name).suffix}", n + 1
        size = 0
        with out.open("wb") as fh:
            while True:
                chunk = await up.read(1024 * 1024)
                if not chunk:
                    break
                size += len(chunk)
                if size > LIMITE_BYTES:
                    fh.close()
                    out.unlink(missing_ok=True)
                    raise HTTPException(status_code=413, detail=f"{up.filename}: pasa de {LIMITE_BYTES // (1024 * 1024)} MB.")
                fh.write(chunk)
        refs.append(f"subida:{ticket}/{out.name}")
    return {"archivos": refs}


@router.get("/api/subidas/{ticket}/{name}")
async def leer(ticket: str, name: str, request: Request):
    meta = _meta(ticket)
    if meta.get("email") != user_of(request).get("email"):
        raise HTTPException(status_code=404, detail="Ese archivo no existe.")
    f = DIR / ticket / _safe_name(name)
    if f.name == "meta.json" or not f.is_file():
        raise HTTPException(status_code=404, detail="Ese archivo no existe (la subida se borra al día).")
    return FileResponse(f, filename=f.name)
