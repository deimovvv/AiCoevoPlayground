"""
Mesas de una campaña (openspec/changes/storyboard-y-mesas, paso 3)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
La campaña es el espacio de trabajo; adentro hay **mesas por tema** (un elemento —casting, props,
locación— o una escena). Una mesa va de pedido a pedido: cada **tanda** es un pedido y las imágenes
que salieron, venga de una persona («a mano», con el Lab), de Claude (por el MCP) o de una subida.
El pedido de la tanda es el registro de la mesa: no hay chat.

La mesa no muestra el storyboard. Mandar una imagen a un cuadro es una acción aparte
(`POST /api/mesa-items/{id}/storyboard`): la imagen que estaba pasa a `variants` del cuadro y no sube
la ronda de la entrega.

Sólo equipo: `RoleGuard` (services/roles.py) deja pasar a un cliente únicamente por su lista de rutas,
y ninguna de éstas está ahí; además cada ruta lo chequea.
"""
import ipaddress
import shutil
import socket
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional
from urllib.parse import urlparse

import httpx
from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm.attributes import flag_modified

from db import get_session
from db.models import Delivery, Mesa, MesaItem, MesaTanda
from routers.deliveries import FILES_DIR as DELIVERIES_DIR, IMAGE_EXT, VIDEO_EXT, _safe_name
from services import campaigns as campaigns_service
from services.roles import is_client

router = APIRouter(tags=["mesas"])
DATA_DIR = Path(__file__).parent.parent / "data"
FILES_DIR = DATA_DIR / "mesas"
FILES_DIR.mkdir(parents=True, exist_ok=True)
KINDS = {"elemento", "escena"}
VIAS = {"mano", "claude", "subida"}
MAX_FILE = 200 * 1024 * 1024
MAX_REMOTE = 40 * 1024 * 1024


def _team(request: Request) -> str:
    if is_client(request):
        raise HTTPException(status_code=403, detail="No tenés acceso a esto.")
    return (request.scope.get("state") or {}).get("access_email") or "local"


def _iso(d: Optional[datetime]) -> Optional[str]:
    return d.isoformat() if d else None


def _campaign(campaign_id: str) -> dict:
    c = campaigns_service.find_campaign(campaigns_service.load_campaigns(), campaign_id)
    if not c:
        raise HTTPException(status_code=404, detail="No existe esa campaña")
    return c


async def _mesa(s: AsyncSession, mesa_id: str) -> Mesa:
    m = await s.get(Mesa, mesa_id)
    if not m:
        raise HTTPException(status_code=404, detail="No existe esa mesa")
    return m


def _item(i: MesaItem) -> dict:
    return {"id": i.id, "url": i.url, "kind": i.kind, "star": i.star, "sent": i.sent}


def _tanda(t: MesaTanda, items: List[MesaItem]) -> dict:
    return {"id": t.id, "prompt": t.prompt, "author": t.author, "via": t.via, "engine": t.engine,
            "createdAt": _iso(t.created_at), "items": [_item(i) for i in items]}


async def _summary(s: AsyncSession, m: Mesa) -> dict:
    """Para la tarjeta: cuántas imágenes, las últimas tres, quiénes trabajaron y cuándo fue lo último."""
    count = (await s.execute(select(func.count()).select_from(MesaItem).where(MesaItem.mesa_id == m.id))).scalar_one()
    covers = (await s.execute(select(MesaItem.url).where(MesaItem.mesa_id == m.id, MesaItem.kind == "image")
                              .order_by(MesaItem.star.desc(), MesaItem.created_at.desc()).limit(3))).scalars().all()
    rows = (await s.execute(select(MesaTanda.author, func.max(MesaTanda.created_at)).where(MesaTanda.mesa_id == m.id)
                            .group_by(MesaTanda.author))).all()
    last = max((r[1] for r in rows), default=None)
    return {"id": m.id, "brandId": m.brand_id, "campaignId": m.campaign_id, "name": m.name, "kind": m.kind,
            "items": count, "covers": list(covers), "authors": [r[0] for r in rows if r[0]],
            "updatedAt": _iso(last or m.created_at), "createdAt": _iso(m.created_at)}


async def _full(s: AsyncSession, m: Mesa) -> dict:
    tandas = (await s.execute(select(MesaTanda).where(MesaTanda.mesa_id == m.id).order_by(MesaTanda.created_at.desc()))).scalars().all()
    items = (await s.execute(select(MesaItem).where(MesaItem.mesa_id == m.id).order_by(MesaItem.created_at))).scalars().all()
    by: dict = {}
    for i in items:
        by.setdefault(i.tanda_id, []).append(i)
    c = campaigns_service.find_campaign(campaigns_service.load_campaigns(), m.campaign_id)
    return {**(await _summary(s, m)), "campaignName": (c or {}).get("name"),
            "tandas": [_tanda(t, by.get(t.id, [])) for t in tandas]}


# ── Guardar archivos ──────────────────────────────────────────────────────

def _dest(mesa_id: str, name: str) -> Path:
    d = FILES_DIR / mesa_id
    d.mkdir(parents=True, exist_ok=True)
    return d / f"{uuid.uuid4().hex[:8]}_{_safe_name(name)}"


def _url(path: Path) -> str:
    return f"/static/mesas/{path.relative_to(FILES_DIR).as_posix()}"


def _kind(ext: str) -> str:
    return "video" if ext in VIDEO_EXT else "image"


async def _store_upload(mesa_id: str, f: UploadFile) -> dict:
    ext = Path(f.filename or "").suffix.lower()
    if ext not in IMAGE_EXT | VIDEO_EXT:
        raise HTTPException(status_code=400, detail=f"Tipo de archivo no admitido: {f.filename}")
    out = _dest(mesa_id, f.filename or f"archivo{ext}")
    size = 0
    with open(out, "wb") as fh:
        while chunk := await f.read(1024 * 1024):
            size += len(chunk)
            if size > MAX_FILE:
                fh.close(); out.unlink()
                raise HTTPException(status_code=413, detail=f"{f.filename} pesa más de 200 MB")
            fh.write(chunk)
    return {"url": _url(out), "kind": _kind(ext)}


def _local_static(url: str) -> Optional[Path]:
    """Un `/static/<carpeta>/…` de Studio → su archivo en `data/`. Sin salir de `data/`."""
    if not url.startswith("/static/"):
        return None
    p = (DATA_DIR / url[len("/static/"):].split("?", 1)[0]).resolve()
    if DATA_DIR.resolve() not in p.parents or not p.is_file():
        raise HTTPException(status_code=400, detail="Esa imagen no está en Studio")
    return p


def _public_host(host: str) -> bool:
    """Que la dirección no apunte adentro del servidor ni de la red (lo que genera el Lab vive afuera)."""
    try:
        infos = socket.getaddrinfo(host, 443, proto=socket.IPPROTO_TCP)
    except socket.gaierror:
        return False
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast or ip.is_unspecified:
            return False
    return bool(infos)


async def _store_url(mesa_id: str, url: str) -> dict:
    """Una imagen ya generada (por el Lab) pasa a ser de la mesa: se copia, no se enlaza."""
    local = _local_static(url)
    if local:
        ext = local.suffix.lower()
        if ext not in IMAGE_EXT | VIDEO_EXT:
            raise HTTPException(status_code=400, detail="Tipo de archivo no admitido")
        out = _dest(mesa_id, local.name)
        shutil.copyfile(local, out)
        return {"url": _url(out), "kind": _kind(ext)}
    u = urlparse(url)
    if u.scheme != "https" or not u.hostname or not _public_host(u.hostname):
        raise HTTPException(status_code=400, detail="Sólo imágenes de Studio o de una dirección https pública")
    ext = Path(u.path).suffix.lower()
    try:
        async with httpx.AsyncClient(timeout=60, follow_redirects=False) as client:
            async with client.stream("GET", url) as r:
                if r.status_code != 200:
                    raise HTTPException(status_code=400, detail="No se pudo bajar la imagen generada")
                ctype = r.headers.get("content-type", "").split(";")[0].strip()
                if ext not in IMAGE_EXT | VIDEO_EXT:
                    ext = {"image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp", "video/mp4": ".mp4"}.get(ctype, "")
                if not ext:
                    raise HTTPException(status_code=400, detail="Eso no es una imagen ni un video")
                out = _dest(mesa_id, f"generada{ext}")
                size = 0
                with open(out, "wb") as fh:
                    async for chunk in r.aiter_bytes(1024 * 1024):
                        size += len(chunk)
                        if size > MAX_REMOTE:
                            fh.close(); out.unlink()
                            raise HTTPException(status_code=413, detail="La imagen generada pesa demasiado")
                        fh.write(chunk)
    except httpx.HTTPError:
        raise HTTPException(status_code=400, detail="No se pudo bajar la imagen generada")
    return {"url": _url(out), "kind": _kind(ext)}


# ── Mesas ─────────────────────────────────────────────────────────────────

class MesaIn(BaseModel):
    name: str
    kind: str = "escena"


@router.get("/api/campaigns/{campaign_id}/mesas")
async def list_mesas(campaign_id: str, request: Request, s: AsyncSession = Depends(get_session)):
    _team(request)
    _campaign(campaign_id)
    rows = (await s.execute(select(Mesa).where(Mesa.campaign_id == campaign_id).order_by(Mesa.created_at))).scalars().all()
    return [await _summary(s, m) for m in rows]


@router.post("/api/campaigns/{campaign_id}/mesas")
async def create_mesa(campaign_id: str, body: MesaIn, request: Request, s: AsyncSession = Depends(get_session)):
    who = _team(request)
    c = _campaign(campaign_id)
    name = body.name.strip()[:120]
    if not name:
        raise HTTPException(status_code=400, detail="La mesa necesita un nombre")
    if body.kind not in KINDS:
        raise HTTPException(status_code=400, detail=f"kind debe ser uno de {sorted(KINDS)}")
    m = Mesa(brand_id=c.get("brandId"), campaign_id=campaign_id, name=name, kind=body.kind, created_by=who)
    m.id = f"ms_{uuid.uuid4().hex[:12]}"
    s.add(m)
    await s.commit()
    await s.refresh(m)
    return await _full(s, m)


@router.get("/api/mesas/{mesa_id}")
async def get_mesa(mesa_id: str, request: Request, s: AsyncSession = Depends(get_session)):
    _team(request)
    return await _full(s, await _mesa(s, mesa_id))


@router.patch("/api/mesas/{mesa_id}")
async def rename_mesa(mesa_id: str, body: MesaIn, request: Request, s: AsyncSession = Depends(get_session)):
    _team(request)
    m = await _mesa(s, mesa_id)
    name = body.name.strip()[:120]
    if not name:
        raise HTTPException(status_code=400, detail="La mesa necesita un nombre")
    m.name = name
    if body.kind in KINDS:
        m.kind = body.kind
    await s.commit()
    await s.refresh(m)
    return await _full(s, m)


@router.delete("/api/mesas/{mesa_id}")
async def delete_mesa(mesa_id: str, request: Request, s: AsyncSession = Depends(get_session)):
    """Borra la mesa con sus tandas. Lo que ya se mandó a un storyboard no se toca: allá es una copia."""
    _team(request)
    m = await _mesa(s, mesa_id)
    await s.delete(m)
    await s.commit()
    shutil.rmtree(FILES_DIR / mesa_id, ignore_errors=True)
    return {"ok": True}


# ── Tandas ────────────────────────────────────────────────────────────────

@router.post("/api/mesas/{mesa_id}/tandas")
async def add_tanda(
    mesa_id: str, request: Request,
    prompt: str = Form(""), via: str = Form("subida"), engine: Optional[str] = Form(None),
    urls: Optional[str] = Form(None, description="imágenes ya generadas, separadas por salto de línea"),
    files: List[UploadFile] = File(default=[]),
    s: AsyncSession = Depends(get_session),
):
    """Una tanda nueva: el pedido y sus imágenes. `files` para subir; `urls` para lo que ya generó el Lab."""
    who = _team(request)
    m = await _mesa(s, mesa_id)
    if via not in VIAS:
        raise HTTPException(status_code=400, detail=f"via debe ser uno de {sorted(VIAS)}")
    wanted = [u.strip() for u in (urls or "").splitlines() if u.strip()]
    if not files and not wanted:
        raise HTTPException(status_code=400, detail="Una tanda necesita al menos una imagen")
    if len(files) + len(wanted) > 24:
        raise HTTPException(status_code=400, detail="Hasta 24 imágenes por tanda")
    stored: List[dict] = []
    try:
        for f in files:
            stored.append(await _store_upload(m.id, f))
        for u in wanted:
            stored.append(await _store_url(m.id, u))
    except Exception:
        for it in stored:
            (FILES_DIR / it["url"].split("/static/mesas/", 1)[1]).unlink(missing_ok=True)
        raise
    t = MesaTanda(mesa_id=m.id, prompt=prompt.strip()[:4000], author=who, via=via, engine=(engine or "").strip()[:60] or None)
    t.id = f"mt_{uuid.uuid4().hex[:12]}"
    s.add(t)
    await s.flush()
    for it in stored:
        mi = MesaItem(tanda_id=t.id, mesa_id=m.id, url=it["url"], kind=it["kind"])
        mi.id = f"mi_{uuid.uuid4().hex[:12]}"
        s.add(mi)
    await s.commit()
    return await _full(s, m)


@router.delete("/api/mesa-tandas/{tanda_id}")
async def delete_tanda(tanda_id: str, request: Request, s: AsyncSession = Depends(get_session)):
    _team(request)
    t = await s.get(MesaTanda, tanda_id)
    if not t:
        raise HTTPException(status_code=404, detail="No existe esa tanda")
    m = await _mesa(s, t.mesa_id)
    urls = (await s.execute(select(MesaItem.url).where(MesaItem.tanda_id == t.id))).scalars().all()
    await s.delete(t)
    await s.commit()
    for u in urls:
        (FILES_DIR / u.split("/static/mesas/", 1)[1]).unlink(missing_ok=True)
    return await _full(s, m)


# ── Imágenes ──────────────────────────────────────────────────────────────

async def _mesa_item(s: AsyncSession, item_id: str) -> MesaItem:
    i = await s.get(MesaItem, item_id)
    if not i:
        raise HTTPException(status_code=404, detail="No existe esa imagen")
    return i


@router.post("/api/mesa-items/{item_id}/star")
async def toggle_star(item_id: str, request: Request, s: AsyncSession = Depends(get_session)):
    _team(request)
    i = await _mesa_item(s, item_id)
    i.star = not i.star
    await s.commit()
    return await _full(s, await _mesa(s, i.mesa_id))


class ToStoryboardIn(BaseModel):
    deliveryId: str
    frame: int


@router.post("/api/mesa-items/{item_id}/storyboard")
async def to_storyboard(item_id: str, body: ToStoryboardIn, request: Request, s: AsyncSession = Depends(get_session)):
    """Pone esta imagen en un cuadro de un storyboard. La que estaba queda en `variants` del cuadro (se puede
    volver); el cuadro conserva su número, clip, tiempo, texto y comentarios, y vuelve a «sin revisar».
    No sube la ronda de la entrega."""
    who = _team(request)
    i = await _mesa_item(s, item_id)
    m = await _mesa(s, i.mesa_id)
    d = await s.get(Delivery, body.deliveryId)
    if not d or d.kind != "storyboard" or d.brand_id != m.brand_id:
        raise HTTPException(status_code=404, detail="No existe ese storyboard en esta marca")
    items = [dict(x) for x in d.items or []]
    hit = next((x for x in items if x.get("frame") == body.frame), None)
    if not hit:
        raise HTTPException(status_code=404, detail=f"El storyboard no tiene el cuadro #{body.frame}")
    src = FILES_DIR / i.url.split("/static/mesas/", 1)[1]
    if not src.is_file():
        raise HTTPException(status_code=404, detail="Falta el archivo de esa imagen")
    dest_dir = DELIVERIES_DIR / d.id / f"r{d.round}"
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest = dest_dir / f"{uuid.uuid4().hex[:6]}_{src.name}"
    shutil.copyfile(src, dest)
    now = datetime.now(timezone.utc).isoformat()
    prev = {"url": hit["url"], "kind": hit.get("kind", "image"), "at": now, **({"from": hit["from"]} if hit.get("from") else {})}
    hit["variants"] = [prev, *(hit.get("variants") or [])][:20]
    hit["url"] = f"/static/deliveries/{dest.relative_to(DELIVERIES_DIR).as_posix()}"
    hit["kind"] = i.kind
    hit["from"] = {"mesaId": m.id, "mesa": m.name, "itemId": i.id, "by": who, "at": now}
    hit.pop("state", None)
    hit.pop("rejected", None)
    for k in ("poster", "preview"):
        hit.pop(k, None)
    d.items = items
    flag_modified(d, "items")
    if d.status == "aprobada":
        d.status, d.approved_by, d.approved_at = "en_revision", None, None
    i.sent = {"deliveryId": d.id, "title": d.title, "frame": body.frame, "at": now}
    await s.commit()
    return {"ok": True, "deliveryId": d.id, "frame": body.frame, "mesa": await _full(s, m)}
