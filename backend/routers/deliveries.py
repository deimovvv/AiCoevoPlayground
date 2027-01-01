"""
Entregas: lo que Coevo le entrega a una marca para revisar (openspec/changes/studio-v2 P.3).

Una entrega es una pieza (carrusel, video, imágenes) con sus láminas en orden y, si hay, su
fuente editable (ej. el HTML del carrusel). Se comenta lámina por lámina, anclando un punto;
se pide cambios o se aprueba. Claude sube y corrige desde el MCP `coevo-studio`.

Archivos: backend/data/deliveries/<id>/ (R2 cuando esté, infra-v1 3.1), servidos en
/static/deliveries/<id>/<archivo>, detrás del mismo login que todo lo demás.
Autor: el mail que firmó Cloudflare Access (o `servicio:<token>` para Claude); en dev, "local".

Dos pasos (studio-v2 §11): toda entrega nace `interna` (la ve el equipo; Claude sube acá).
"Mandar al cliente" la pasa a `cliente`. La vista del cliente (`?vista=cliente`) sólo ve lo
mandado y los comentarios no internos. Una ronda nueva vuelve a `interna`: el equipo la revisa
antes de volver a mandarla. Hasta que haya roles (studio-v2 §3), la vista la elige la pantalla.
"""
import json
import re
import shutil
import tempfile
import unicodedata
import uuid
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from db import get_session
from db.models import BrandFormat, Delivery, DeliveryComment
from services import brands, campaigns as campaigns_service, mailer, vistas
from services.roles import can_approve, can_see_brand, is_client

router = APIRouter(tags=["deliveries"])
FILES_DIR = Path(__file__).parent.parent / "data" / "deliveries"
FILES_DIR.mkdir(parents=True, exist_ok=True)
KINDS = {"carrusel", "video", "imagenes", "storyboard"}
# Estado de un cuadro del storyboard (changes/storyboard-y-mesas): ok = aprobado · cambio = pide cambio.
FRAME_STATES = {"ok", "cambio"}
FRAME_KEYS = ("frame", "clip", "time", "caption")
STATUSES = {"en_revision", "cambios", "aprobada"}
IMAGE_EXT = {".png", ".jpg", ".jpeg", ".webp", ".gif"}
VIDEO_EXT = {".mp4", ".mov", ".webm"}
SOURCE_EXT = {".html", ".json", ".zip"}
AUDIO_EXT = {".webm", ".m4a", ".mp3", ".wav", ".ogg", ".mp4"}
# Después de aprobada (changes/brand-integrations §3). en_postiz y publicada las pone la integración con Postiz.
PUBLISH_STATES = {"pausada", "descartada", "en_postiz", "publicada"}
CHANNELS = ["instagram", "tiktok", "linkedin", "youtube", "facebook", "x", "threads"]
COMMENT_KINDS = {"texto", "color", "encuadre", "tono", "dato", "imagen", "otro"}
MAX_FILE = 200 * 1024 * 1024


def _who(request: Request) -> str:
    return (request.scope.get("state") or {}).get("access_email") or "local"


def _iso(d: Optional[datetime]) -> Optional[str]:
    return d.isoformat() if d else None


def _require_brand(brand_id: str) -> dict:
    b = brands.find_brand(brands.load_brands(), brand_id)
    if not b:
        raise HTTPException(status_code=404, detail=f"No existe la marca {brand_id}")
    return b


def _safe_name(name: str) -> str:
    stem = Path(name or "archivo").name
    return re.sub(r"[^A-Za-z0-9._-]+", "-", stem).strip("-") or "archivo"


async def _store(delivery_id: str, round_: int, f: UploadFile, allowed: set) -> dict:
    ext = Path(f.filename or "").suffix.lower()
    if ext not in allowed:
        raise HTTPException(status_code=400, detail=f"Tipo de archivo no admitido: {f.filename}")
    d = FILES_DIR / delivery_id / f"r{round_}"
    d.mkdir(parents=True, exist_ok=True)
    out = d / f"{uuid.uuid4().hex[:6]}_{_safe_name(f.filename)}"
    size = 0
    with open(out, "wb") as fh:
        while chunk := await f.read(1024 * 1024):
            size += len(chunk)
            if size > MAX_FILE:
                fh.close(); out.unlink()
                raise HTTPException(status_code=413, detail=f"{f.filename} pesa más de 200 MB")
            fh.write(chunk)
    rel = out.relative_to(FILES_DIR).as_posix()
    return {"url": f"/static/deliveries/{rel}", "name": f.filename, "ext": ext}


async def _store_items(delivery_id: str, round_: int, files: List[UploadFile], labels: List[str]) -> list:
    items = []
    for i, f in enumerate(files):
        s = await _store(delivery_id, round_, f, IMAGE_EXT | VIDEO_EXT)
        if s["ext"] in VIDEO_EXT:
            import asyncio
            await asyncio.to_thread(_make_preview, FILES_DIR / s["url"].split("/static/deliveries/", 1)[1])
        items.append({
            "id": uuid.uuid4().hex[:8], "url": s["url"],
            "kind": "video" if s["ext"] in VIDEO_EXT else "image",
            "label": labels[i] if i < len(labels) and labels[i] else f"{i + 1:02d}",
        })
    return items


def _poster(url: str) -> Optional[str]:
    """Portada de un video de la entrega: un cuadro con FFmpeg, junto al archivo (se hace una vez).
    Sin esto, en la lista y en la vista de la pieza el video se ve como una imagen rota."""
    rel = url.split("/static/deliveries/", 1)[-1]
    src = FILES_DIR / rel
    out = src.with_name(src.stem + ".poster.jpg")
    if not out.exists() and src.is_file():
        import subprocess
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "0.5", "-i", str(src), "-frames:v", "1",
                        "-vf", "scale=720:-2", "-q:v", "4", str(out)], timeout=30, check=False)
    return f"/static/deliveries/{out.relative_to(FILES_DIR).as_posix()}" if out.exists() else None


# Lo que Chrome reproduce sin problema. ProRes (con o sin transparencia), DNxHD y compañía no: para esos se
# arma una copia para ver (MP4 H.264) y el original queda para bajar.
PLAYABLE = {"h264", "vp8", "vp9", "av1"}


def _make_preview(path: Path) -> None:
    """Si el video no se puede ver en el navegador (ej. ProRes 4444 de After Effects), arma `<nombre>.preview.mp4`
    sobre un fondo de cuadritos (así se ve qué es transparente) y rehace la portada desde ahí."""
    import json as _json
    import subprocess
    try:
        info = _json.loads(subprocess.run(
            ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=codec_name,pix_fmt,width,height",
             "-of", "json", str(path)], capture_output=True, text=True, timeout=30).stdout or "{}")
        st = (info.get("streams") or [{}])[0]
    except Exception:
        return
    codec, fmt = st.get("codec_name", ""), st.get("pix_fmt", "")
    alpha = fmt.startswith(("yuva", "rgba", "argb", "bgra", "abgr", "gbrap", "ya"))
    if codec in PLAYABLE and not alpha:
        return
    w, h = int(st.get("width") or 720), int(st.get("height") or 1280)
    out = path.with_name(path.stem + ".preview.mp4")
    bg = f"color=c=gray:s={w}x{h},format=yuv420p,geq=lum='if(mod(floor(X/24)+floor(Y/24),2),205,236)':cb=128:cr=128"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(path), "-f", "lavfi", "-i", bg,
                    "-filter_complex", "[1:v][0:v]overlay=shortest=1,format=yuv420p[v]", "-map", "[v]", "-map", "0:a?",
                    "-c:v", "libx264", "-crf", "20", "-preset", "veryfast", "-c:a", "aac", "-movflags", "+faststart", str(out)],
                   timeout=600, check=False)
    if out.exists():
        poster = path.with_name(path.stem + ".poster.jpg")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "0.5", "-i", str(out), "-frames:v", "1",
                        "-vf", "scale=720:-2", "-q:v", "4", str(poster)], timeout=30, check=False)


def _preview(url: str) -> Optional[str]:
    rel = url.split("/static/deliveries/", 1)[-1]
    src = FILES_DIR / rel
    out = src.with_name(src.stem + ".preview.mp4")
    return f"/static/deliveries/{out.relative_to(FILES_DIR).as_posix()}" if out.exists() else None


def _show(it: dict) -> dict:
    """Una lámina como la usa la pantalla: la copia liviana (`view` en la grilla, `large` abierta), el original en
    `url` para descargar, y el tamaño para reservarle el lugar."""
    if it.get("kind") == "video":
        poster = _poster(it["url"])
        out = {**it, "poster": poster, "preview": _preview(it["url"])}
        wh = vistas.size(poster)
    else:
        # Un GIF abierto se ve con su movimiento: ahí va el original.
        gif = it["url"].lower().endswith(".gif")
        out = {**it, "view": vistas.view(it["url"]), "large": it["url"] if gif else vistas.view(it["url"], "g")}
        wh = vistas.size(it["url"])
    return {**out, **({"w": wh[0], "h": wh[1]} if wh else {})}


def _cover(d: Delivery) -> Optional[str]:
    """La portada de la entrega: su primera lámina, liviana."""
    first = (d.items or [None])[0]
    if not first:
        return None
    return first.get("poster") or (_poster(first["url"]) if first.get("kind") == "video" else vistas.view(first.get("url")))


def _items(d: Delivery) -> list:
    return [_show(it) for it in (d.items or [])]


@router.get("/static/deliveries-vista/{size}/{rel:path}")
def light_view(size: str, rel: str):
    """La copia liviana de una lámina. Se hace la primera vez que se pide; después queda guardada."""
    src = vistas.resolve(size, rel)
    if not src:
        raise HTTPException(status_code=404, detail="No existe esa imagen")
    # El nombre del archivo es único por versión: el navegador la puede guardar para siempre.
    return FileResponse(vistas.make(src, size), headers={"Cache-Control": "private, max-age=31536000, immutable"})


def _phase(d: Delivery) -> str:
    """Dónde está la pieza en el circuito: en_desarrollo → por_revisar → lista → en_postiz → publicada
    (+ pausada, descartada). Sale de visibilidad, estado y estado de publicación."""
    if d.publish_state in PUBLISH_STATES:
        return d.publish_state
    if d.status == "aprobada":
        return "lista"
    return "por_revisar" if d.visibility == "cliente" else "en_desarrollo"


def _comment(c: DeliveryComment, clients: Optional[set] = None) -> dict:
    """`byClient`: lo escribió alguien del cliente (no Coevo). Sin la lista de clientes, se deduce de `internal`."""
    by_client = (c.author or "").lower() in clients if clients is not None else not c.internal
    return {
        "id": c.id, "itemId": c.item_id, "x": c.x, "y": c.y, "text": c.text, "author": c.author, "internal": c.internal,
        "byClient": by_client and not c.internal,
        "round": c.round, "resolvedAt": _iso(c.resolved_at), "createdAt": _iso(c.created_at),
        "refs": c.refs or [], "kind": c.kind, "audioUrl": c.audio_url,
    }


def _campaign_names() -> dict:
    return {c["id"]: c.get("name") for c in campaigns_service.load_campaigns()}


def _summary(d: Delivery, open_comments: int = 0, names: Optional[dict] = None) -> dict:
    items = d.items or []
    return {
        "id": d.id, "brandId": d.brand_id, "title": d.title, "kind": d.kind, "status": d.status,
        # Agrupación: mes (de la fecha, en el frontend) › proyecto (opcional) › etapa (opcional).
        "campaignId": d.campaign_id, "campaignName": (names if names is not None else _campaign_names()).get(d.campaign_id) if d.campaign_id else None,
        "stage": d.stage,
        "angle": d.angle, "phase": _phase(d), "publishState": d.publish_state,
        "scheduledAt": _iso(d.scheduled_at), "publishedAt": _iso(d.published_at), "channels": d.channels or [],
        "approvedItems": sum(1 for i in items if not i.get("rejected")) if d.status == "aprobada" else None,
        "visibility": d.visibility, "sentAt": _iso(d.sent_at),
        "round": d.round, "items": len(d.items or []),
        "cover": _cover(d),
        "openComments": open_comments, "createdBy": d.created_by,
        "approvedBy": d.approved_by, "approvedAt": _iso(d.approved_at),
        "createdAt": _iso(d.created_at), "updatedAt": _iso(d.updated_at),
    }


async def _get(s: AsyncSession, delivery_id: str) -> Delivery:
    d = await s.get(Delivery, delivery_id)
    if not d:
        raise HTTPException(status_code=404, detail="No existe esa entrega")
    return d


async def _full(s: AsyncSession, d: Delivery, client: bool = False) -> dict:
    from routers.pauta import ads_of_delivery   # acá adentro: pauta importa de este archivo
    rows = (await s.execute(
        select(DeliveryComment).where(DeliveryComment.delivery_id == d.id).order_by(DeliveryComment.created_at)
    )).scalars().all()
    if client:
        rows = [c for c in rows if not c.internal]
    return {
        **_summary(d, sum(1 for c in rows if not c.resolved_at)),
        "items": _items(d), "source": d.source, "note": d.note, "template": d.template,
        "comments": [_comment(c, {e.lower() for e in await mailer.client_emails(s, d.brand_id)}) for c in rows],
        # Versiones anteriores para comparar; el cliente sólo ve las que se le mandaron.
        "history": [{**h, "items": [_show(i) for i in h.get("items") or []]}
                    for h in (d.history or []) if not client or h.get("sentAt")],
        # La ficha lleva costos y prompts: no es para el cliente.
        **({} if client else {"ficha": d.ficha, "results": d.results, "formatId": d.format_id, "ads": await ads_of_delivery(s, d.id)}),
    }


# ── Entregas ──────────────────────────────────────────────────────────────

@router.get("/api/brands/{brand_id}/deliveries")
async def list_deliveries(brand_id: str, request: Request, vista: Optional[str] = None, s: AsyncSession = Depends(get_session)):
    """`vista=cliente`: sólo lo mandado al cliente, contando sólo sus comentarios. Un cliente siempre la tiene."""
    _require_brand(brand_id)
    client = vista == "cliente" or is_client(request)
    q = select(Delivery).where(Delivery.brand_id == brand_id)
    if client:
        q = q.where(Delivery.visibility == "cliente")
    rows = (await s.execute(q.order_by(Delivery.updated_at.desc()))).scalars().all()
    open_by = {}
    if rows:
        cq = select(DeliveryComment).where(
            DeliveryComment.delivery_id.in_([d.id for d in rows]), DeliveryComment.resolved_at.is_(None))
        if client:
            cq = cq.where(DeliveryComment.internal.is_(False))
        for c in (await s.execute(cq)).scalars():
            open_by[c.delivery_id] = open_by.get(c.delivery_id, 0) + 1
    names = _campaign_names()
    return [_summary(d, open_by.get(d.id, 0), names) for d in rows]


def _slug(text: str) -> str:
    """Nombre de archivo legible y seguro en cualquier sistema: sin tildes, sin barras, con guiones."""
    t = unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode()
    return re.sub(r"[^A-Za-z0-9]+", "-", t).strip("-")[:60] or "sin-nombre"


@router.get("/api/brands/{brand_id}/deliveries/aprobadas")
async def download_approved(brand_id: str, request: Request, entrega: Optional[str] = None, proyecto: Optional[str] = None,
                            pieza: Optional[str] = None, s: AsyncSession = Depends(get_session)):
    """Lo aprobado, en un zip (studio-v2 4.4): los originales (el video con su transparencia), sin las láminas que el
    cliente dijo «esta no», ordenado en Proyecto/Etapa/ y con nombres `Marca_Entrega_vN_01.ext`.
    `entrega`: una sola · `proyecto`: un proyecto (`sin` = las que no tienen) · nada: todo lo aprobado de la marca.
    `pieza` (con `entrega`): sólo ese archivo. Una pieza sola baja tal cual (mp4, jpg), sin zip: en el celular un zip no se abre."""
    brand = _require_brand(brand_id)
    if not can_see_brand(request, brand_id):
        raise HTTPException(status_code=404, detail="No existe esa marca")
    q = select(Delivery).where(Delivery.brand_id == brand_id, Delivery.status == "aprobada")
    if is_client(request):
        q = q.where(Delivery.visibility == "cliente")
    if pieza and not entrega:
        raise HTTPException(status_code=422, detail="Para bajar una pieza hace falta decir de qué entrega es")
    if entrega:
        q = q.where(Delivery.id == entrega)
    elif proyecto == "sin":
        q = q.where(Delivery.campaign_id.is_(None))
    elif proyecto:
        q = q.where(Delivery.campaign_id == proyecto)
    rows = (await s.execute(q.order_by(Delivery.created_at))).scalars().all()
    names = _campaign_names()
    marca = _slug(brand.get("name") or brand_id)
    files = []  # (archivo en disco, carpeta en el zip, nombre)
    for d in rows:
        folder = "/".join(_slug(x) for x in (names.get(d.campaign_id) or "Sin proyecto", d.stage) if x)
        n = 0
        for it in d.items or []:
            if it.get("rejected"):
                continue
            src = FILES_DIR / it["url"].split("/static/deliveries/", 1)[-1]
            if not src.is_file():
                continue
            n += 1
            if pieza and it.get("id") != pieza:
                continue
            files.append((src, folder, f"{marca}_{_slug(d.title)}_v{d.round}_{n:02d}{src.suffix.lower()}"))
    if not files:
        raise HTTPException(status_code=404, detail="No hay piezas aprobadas para bajar")
    if entrega and len(files) == 1:
        return FileResponse(files[0][0], filename=files[0][2])
    tmp = tempfile.NamedTemporaryFile(suffix=".zip", delete=False)
    # Sin comprimir: imágenes y video ya vienen comprimidos; así arma rápido aunque haya video pesado.
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_STORED) as z:
        for src, folder, name in files:
            z.write(src, f"{folder}/{name}")
    tmp.close()
    label = _slug(rows[0].title) if entrega and rows else (_slug(names.get(proyecto) or "") if proyecto and proyecto != "sin" else "aprobadas")
    return FileResponse(tmp.name, media_type="application/zip", filename=f"{marca}_{label}.zip",
                        background=BackgroundTask(lambda: Path(tmp.name).unlink(missing_ok=True)))


def _parse_frames(raw: Optional[str]) -> list:
    if not raw:
        return []
    try:
        data = json.loads(raw)
    except ValueError:
        raise HTTPException(status_code=400, detail="`frames` tiene que ser JSON: [{clip, time, caption}]")
    if not isinstance(data, list) or not all(isinstance(f, dict) for f in data):
        raise HTTPException(status_code=400, detail="`frames` tiene que ser una lista de {clip, time, caption}")
    return data


def _with_frames(items: list, frames: list) -> list:
    """Cuadros de un storyboard: número en orden (#1, #2…) y, si vinieron, clip, tiempo y qué pasa."""
    out = []
    for n, it in enumerate(items, start=1):
        f = frames[n - 1] if n - 1 < len(frames) else {}
        out.append({**it, "frame": n, "label": f"#{n}",
                    "clip": str(f.get("clip") or "")[:80] or None,
                    "time": str(f.get("time") or "")[:30] or None,
                    "caption": str(f.get("caption") or "")[:300] or None})
    return out


@router.post("/api/brands/{brand_id}/deliveries")
async def create_delivery(
    brand_id: str, request: Request,
    title: str = Form(...), kind: str = Form("carrusel"), note: Optional[str] = Form(None),
    template: Optional[str] = Form(None), labels: Optional[str] = Form(None, description="etiquetas separadas por |"),
    campaignId: Optional[str] = Form(None), stage: Optional[str] = Form(None),
    angle: Optional[str] = Form(None, description="ángulo de la estrategia de la marca"),
    formatId: Optional[str] = Form(None, description="formato de la marca con el que se hizo"),
    frames: Optional[str] = Form(None, description='storyboard: JSON [{clip, time, caption}], uno por archivo y en orden'),
    files: List[UploadFile] = File(...), source: Optional[UploadFile] = File(None),
    s: AsyncSession = Depends(get_session),
):
    """Sube una entrega: `files` son las láminas EN ORDEN; `source`, la fuente editable.
    `campaignId` y `stage` (ej. "01 Fotos") son opcionales: agrupan la entrega.
    Un storyboard (`kind=storyboard`) numera los cuadros #1, #2… y `frames` les pone clip, tiempo y qué pasa."""
    _require_brand(brand_id)
    if kind not in KINDS:
        raise HTTPException(status_code=400, detail=f"kind debe ser uno de {sorted(KINDS)}")
    if not files:
        raise HTTPException(status_code=400, detail="Una entrega necesita al menos una lámina")
    if formatId:
        f = await s.get(BrandFormat, formatId)
        if not f or f.brand_id != brand_id:
            raise HTTPException(status_code=400, detail="Ese formato no es de esta marca")
    d = Delivery(format_id=formatId or None, brand_id=brand_id, title=title.strip()[:200], kind=kind, status="en_revision",
                 note=note, template=template, round=1, created_by=_who(request), items=[],
                 campaign_id=_check_campaign(campaignId, brand_id), stage=(stage or "").strip()[:60] or None,
                 angle=(angle or "").strip()[:120] or None)
    d.id = f"dl_{uuid.uuid4().hex[:12]}"
    try:
        d.items = await _store_items(d.id, 1, files, (labels or "").split("|"))
        if kind == "storyboard":
            d.items = _with_frames(d.items, _parse_frames(frames))
        if source and source.filename:
            st = await _store(d.id, 1, source, SOURCE_EXT)
            d.source = {"url": st["url"], "name": st["name"]}
        s.add(d)
        await s.commit()
    except Exception:
        shutil.rmtree(FILES_DIR / d.id, ignore_errors=True)
        raise
    await s.refresh(d)
    return await _full(s, d)


@router.get("/api/deliveries/{delivery_id}")
async def get_delivery(delivery_id: str, request: Request, vista: Optional[str] = None, s: AsyncSession = Depends(get_session)):
    d = await _get(s, delivery_id)
    client = vista == "cliente" or is_client(request)
    if client and (d.visibility != "cliente" or not can_see_brand(request, d.brand_id)):
        raise HTTPException(status_code=404, detail="No existe esa entrega")
    return await _full(s, d, client=client)


@router.post("/api/deliveries/{delivery_id}/send")
async def send_to_client(delivery_id: str, s: AsyncSession = Depends(get_session)):
    """Mandar al cliente: desde acá la ve, en revisión, sin los comentarios internos. Le llega un mail."""
    d = await _get(s, delivery_id)
    d.visibility, d.status, d.sent_at = "cliente", "en_revision", datetime.now(timezone.utc)
    d.approved_by = d.approved_at = None
    await s.commit()
    await s.refresh(d)
    again = d.round > 1
    mailer.send(await mailer.client_emails(s, d.brand_id),
                f"{'Versión corregida' if again else 'Para revisar'}: {d.title}",
                f"Tenés {'la versión corregida de ' if again else ''}«{d.title}» para revisar.",
                [f"Es de {mailer.brand_name(d.brand_id)}. Podés aprobarla o pedirnos cambios, lámina por lámina."],
                "Revisar", mailer.app_url(f"/cliente/entregas?id={d.id}"))
    return await _full(s, d)


@router.post("/api/deliveries/{delivery_id}/round")
async def new_round(
    delivery_id: str, request: Request,
    note: Optional[str] = Form(None), labels: Optional[str] = Form(None),
    replace: Optional[str] = Form(None),
    files: List[UploadFile] = File(...), source: Optional[UploadFile] = File(None),
    s: AsyncSession = Depends(get_session),
):
    """Nueva versión de las láminas (después de aplicar comentarios). Vuelve a 'en revisión'.
    Las láminas viejas quedan en disco: los comentarios de la ronda anterior siguen apuntando ahí.
    Con `replace` (ids separados por «|», uno por archivo) sólo cambian esas láminas, en su lugar;
    las demás pasan iguales a la versión nueva (Keila, 2026-10-28: corregir una de un editorial de varias)."""
    d = await _get(s, delivery_id)
    ids = [x for x in (replace or "").split("|") if x]
    if ids:
        current_ids = {i["id"] for i in (d.items or [])}
        if len(ids) != len(files) or not set(ids) <= current_ids:
            raise HTTPException(status_code=400, detail="Una lámina nueva por cada lámina a reemplazar")
    nxt = d.round + 1
    # La versión que se reemplaza queda en el historial (sin las marcas de «esta no»), para comparar.
    prev = {"round": d.round, "items": [{k: v for k, v in i.items() if k != "rejected"} for i in (d.items or [])],
            "note": d.note, "sentAt": _iso(d.sent_at), "at": datetime.now(timezone.utc).isoformat()}
    d.history = [*(d.history or []), prev]
    if ids:
        old = {i["id"]: i for i in (d.items or [])}
        new = await _store_items(d.id, nxt, files, [old[x].get("label", "") for x in ids])
        # Un cuadro de storyboard conserva su número, clip, tiempo y texto; su estado vuelve a «nuevo».
        by_old = {x: {**n, **{k: old[x][k] for k in FRAME_KEYS if k in old[x]}, "prev": x, "changed": nxt}
                  for x, n in zip(ids, new)}
        for x in ids:
            if "frame" in old[x]:
                by_old[x]["label"] = old[x].get("label", by_old[x]["label"])
        items = [by_old.get(i["id"]) or {k: v for k, v in i.items() if k not in ("changed", "prev")} for i in (d.items or [])]
    else:
        items = await _store_items(d.id, nxt, files, (labels or "").split("|"))
        if d.kind == "storyboard":
            # Todos los cuadros otra vez: conservan clip, tiempo y texto por posición; vuelven a «nuevo».
            prevf = [{k: i.get(k) for k in ("clip", "time", "caption")} for i in (d.items or [])]
            items = _with_frames(items, prevf)
    if source and source.filename:
        st = await _store(d.id, nxt, source, SOURCE_EXT)
        d.source = {"url": st["url"], "name": st["name"]}
    d.items, d.round, d.status = items, nxt, "en_revision"
    if note and note.strip():
        # «Qué cambiamos»: un comentario de Coevo que el cliente ve junto a la versión nueva.
        which = ""
        if ids:
            pos = [str(k + 1).zfill(2) for k, i in enumerate(items) if i.get("changed") == nxt]
            which = f", lámina {', '.join(pos)}" if len(pos) < len(items) else ""
        c = DeliveryComment(delivery_id=d.id, text=f"Versión {nxt}{which}: {note.strip()}"[:4000], author=_who(request),
                            round=nxt, internal=False)
        c.id = f"dc_{uuid.uuid4().hex[:12]}"
        s.add(c)
    d.visibility = "interna"   # el equipo la revisa antes de volver a mandarla
    d.approved_by = d.approved_at = None
    if note:
        d.note = note
    await s.commit()
    await s.refresh(d)
    return await _full(s, d)


def _check_campaign(campaign_id: Optional[str], brand_id: str) -> Optional[str]:
    if not campaign_id:
        return None
    c = campaigns_service.find_campaign(campaigns_service.load_campaigns(), campaign_id)
    if not c or c.get("brandId") != brand_id:
        raise HTTPException(status_code=400, detail="Ese proyecto no es de esta marca")
    return campaign_id


class GroupIn(BaseModel):
    campaignId: Optional[str] = None
    stage: Optional[str] = None
    title: Optional[str] = None      # si viene, renombra la entrega
    note: Optional[str] = None       # si viene, corrige la nota de la versión actual (y su comentario «Versión N: …»)


@router.patch("/api/deliveries/{delivery_id}")
async def set_group(delivery_id: str, req: GroupIn, request: Request, s: AsyncSession = Depends(get_session)):
    """Proyecto, etapa y título de una entrega (equipo)."""
    if is_client(request):
        raise HTTPException(status_code=403, detail="No tenés acceso a esto.")
    d = await _get(s, delivery_id)
    d.campaign_id = _check_campaign(req.campaignId, d.brand_id)
    d.stage = (req.stage or "").strip()[:60] or None
    if req.title is not None:
        if not req.title.strip():
            raise HTTPException(status_code=400, detail="El título no puede quedar vacío")
        d.title = req.title.strip()[:200]
    if req.note is not None:
        d.note = req.note.strip() or None
        if d.round > 1:
            prev = (await s.execute(select(DeliveryComment).where(
                DeliveryComment.delivery_id == d.id, DeliveryComment.round == d.round,
                DeliveryComment.text.like(f"Versión {d.round}%")))).scalars().first()
            if prev and d.note:
                head = prev.text.split(":", 1)[0]
                prev.text = f"{head}: {d.note}"[:4000]
    await s.commit()
    await s.refresh(d)
    return await _full(s, d)


class FichaIn(BaseModel):
    ficha: Optional[str] = None      # None = no se toca; "" la borra
    results: Optional[str] = None


@router.post("/api/deliveries/{delivery_id}/ficha")
async def set_ficha(delivery_id: str, req: FichaIn, request: Request, s: AsyncSession = Depends(get_session)):
    """La ficha de la pieza y «Cómo le fue» (equipo)."""
    if is_client(request):
        raise HTTPException(status_code=403, detail="No tenés acceso a esto.")
    d = await _get(s, delivery_id)
    if req.ficha is not None:
        d.ficha = req.ficha.strip()[:8000] or None
    if req.results is not None:
        d.results = req.results.strip()[:8000] or None
    await s.commit()
    await s.refresh(d)
    return await _full(s, d)


class PlanIn(BaseModel):
    angle: Optional[str] = None          # "" lo saca
    publishState: Optional[str] = None   # pausada · descartada · "" (vuelve a su fase)
    scheduledAt: Optional[datetime] = None
    channels: Optional[List[str]] = None  # redes donde sale; [] las saca


@router.post("/api/deliveries/{delivery_id}/plan")
async def set_plan(delivery_id: str, req: PlanIn, request: Request, s: AsyncSession = Depends(get_session)):
    """Ángulo, pausa/descarte y fecha prevista de una entrega (equipo). Sólo cambia lo que viene.
    Fijar una fecha NO programa nada en Postiz: eso pasa recién al confirmar la semana (brand-integrations 3.5)."""
    if is_client(request):
        raise HTTPException(status_code=403, detail="No tenés acceso a esto.")
    d = await _get(s, delivery_id)
    sent = req.model_fields_set
    if "angle" in sent:
        d.angle = (req.angle or "").strip()[:120] or None
    if "publishState" in sent:
        st = (req.publishState or "").strip() or None
        if st not in (None, "pausada", "descartada"):
            raise HTTPException(status_code=400, detail="A mano sólo se puede pausar o descartar")
        if d.publish_state == "en_postiz":
            raise HTTPException(status_code=400, detail="Ya está en Postiz: cambiarla allá")
        if d.publish_state == "publicada":
            raise HTTPException(status_code=400, detail="Está marcada como publicada. Si no salió, corregilo en Perfil.")
        d.publish_state = st
    if "scheduledAt" in sent:
        d.scheduled_at = req.scheduledAt
    if "channels" in sent:
        bad = [c for c in (req.channels or []) if c not in CHANNELS]
        if bad:
            raise HTTPException(status_code=400, detail=f"Red desconocida: {', '.join(bad)}")
        d.channels = [c for c in CHANNELS if c in (req.channels or [])] or None
    await s.commit()
    await s.refresh(d)
    return await _full(s, d)


@router.post("/api/deliveries/{delivery_id}/items")
async def add_items(delivery_id: str, request: Request, files: List[UploadFile] = File(...),
                    frames: Optional[str] = Form(None, description='storyboard: JSON [{clip, time, caption}], uno por archivo y en orden'),
                    s: AsyncSession = Depends(get_session)):
    """Sumar láminas a la ronda actual (equipo): otra imagen al lado, o la versión corregida de una
    para que el cliente compare. Si ya estaba aprobada, vuelve a «en revisión»."""
    if is_client(request):
        raise HTTPException(status_code=403, detail="No tenés acceso a esto.")
    d = await _get(s, delivery_id)
    start = len(d.items or [])
    new = await _store_items(d.id, d.round, files, [])
    if d.kind == "storyboard":
        # Cuadros nuevos al final: siguen la numeración (#n) y llevan su escena, tiempo y texto.
        fr = _parse_frames(frames)
        for i, it in enumerate(new):
            f = fr[i] if i < len(fr) else {}
            n = start + i + 1
            it.update({"frame": n, "label": f"#{n}", "clip": str(f.get("clip") or "")[:80] or None,
                       "time": str(f.get("time") or "")[:30] or None, "caption": str(f.get("caption") or "")[:300] or None})
    else:
        for i, it in enumerate(new):
            it["label"] = f"{start + i + 1:02d}"
    d.items = [*(d.items or []), *new]
    if d.status == "aprobada":
        d.status, d.approved_by, d.approved_at = "en_revision", None, None
    await s.commit()
    await s.refresh(d)
    return await _full(s, d)


@router.delete("/api/deliveries/{delivery_id}/items/{item_id}")
async def remove_item(delivery_id: str, item_id: str, request: Request, s: AsyncSession = Depends(get_session)):
    """Sacar una lámina de la ronda actual (equipo). El archivo queda en disco por si tenía comentarios."""
    if is_client(request):
        raise HTTPException(status_code=403, detail="No tenés acceso a esto.")
    d = await _get(s, delivery_id)
    items = [i for i in (d.items or []) if i["id"] != item_id]
    if len(items) == len(d.items or []):
        raise HTTPException(status_code=404, detail="Esa lámina no es de la ronda actual")
    if not items:
        raise HTTPException(status_code=400, detail="Tiene que quedar al menos una lámina. Para sacar todo, borrá la entrega.")
    d.items = items
    await s.commit()
    await s.refresh(d)
    return await _full(s, d)


@router.delete("/api/proyectos/{campaign_id}")
async def delete_project(campaign_id: str, request: Request, s: AsyncSession = Depends(get_session)):
    """Borrar un proyecto (equipo). Sus entregas no se borran: quedan sin proyecto."""
    if is_client(request):
        raise HTTPException(status_code=403, detail="No tenés acceso a esto.")
    items = campaigns_service.load_campaigns()
    if not campaigns_service.find_campaign(items, campaign_id):
        raise HTTPException(status_code=404, detail="No existe ese proyecto")
    rows = (await s.execute(select(Delivery).where(Delivery.campaign_id == campaign_id))).scalars().all()
    for d in rows:
        d.campaign_id = None
    await s.commit()
    campaigns_service.save_campaigns([c for c in items if c.get("id") != campaign_id])
    return {"ok": True, "deliveriesFreed": len(rows)}


@router.post("/api/deliveries/{delivery_id}/items/{item_id}/toggle")
async def toggle_item(delivery_id: str, item_id: str, request: Request, s: AsyncSession = Depends(get_session)):
    """«Esta no» / «esta sí» en una lámina, antes de aprobar (el cliente elige 6 de 9)."""
    d = await _get(s, delivery_id)
    if is_client(request) and (d.visibility != "cliente" or not can_see_brand(request, d.brand_id)):
        raise HTTPException(status_code=404, detail="No existe esa entrega")
    if d.status == "aprobada":
        raise HTTPException(status_code=400, detail="Ya está aprobada: pedí cambios para modificarla.")
    items = [dict(i) for i in d.items or []]
    hit = next((i for i in items if i["id"] == item_id), None)
    if not hit:
        raise HTTPException(status_code=404, detail="Esa lámina no es de la ronda actual")
    hit["rejected"] = not hit.get("rejected")
    if all(i.get("rejected") for i in items):
        raise HTTPException(status_code=400, detail="Tiene que quedar al menos una. Si no va ninguna, pedí cambios.")
    d.items = items   # reasignar: JSONB no detecta cambios internos
    await s.commit()
    await s.refresh(d)
    return await _full(s, d, client=is_client(request))


class FrameStateIn(BaseModel):
    state: Optional[str] = None   # ok · cambio · None (vuelve a sin revisar)


@router.post("/api/deliveries/{delivery_id}/items/{item_id}/state")
async def set_frame_state(delivery_id: str, item_id: str, body: FrameStateIn, request: Request, s: AsyncSession = Depends(get_session)):
    """Aprobar un cuadro o pedirle un cambio, sin tocar los demás (storyboard)."""
    d = await _get(s, delivery_id)
    client = is_client(request)
    if client and (d.visibility != "cliente" or not can_see_brand(request, d.brand_id)):
        raise HTTPException(status_code=404, detail="No existe esa entrega")
    if client and body.state == "ok" and not can_approve(request, d.brand_id):
        raise HTTPException(status_code=403, detail="Podés comentar, pero aprobar lo hace otra persona de tu equipo.")
    if body.state is not None and body.state not in FRAME_STATES:
        raise HTTPException(status_code=400, detail=f"state debe ser uno de {sorted(FRAME_STATES)} o null")
    items = [dict(i) for i in d.items or []]
    hit = next((i for i in items if i["id"] == item_id), None)
    if not hit:
        raise HTTPException(status_code=404, detail="Ese cuadro no es de la ronda actual")
    if body.state:
        hit["state"] = body.state
    else:
        hit.pop("state", None)
    d.items = items   # reasignar: JSONB no detecta cambios internos
    await s.commit()
    await s.refresh(d)
    return await _full(s, d, client=client)


class StatusIn(BaseModel):
    status: str


@router.post("/api/deliveries/{delivery_id}/status")
async def set_status(delivery_id: str, req: StatusIn, request: Request, s: AsyncSession = Depends(get_session)):
    if req.status not in STATUSES:
        raise HTTPException(status_code=400, detail=f"status debe ser uno de {sorted(STATUSES)}")
    d = await _get(s, delivery_id)
    if is_client(request):
        if d.visibility != "cliente" or not can_see_brand(request, d.brand_id):
            raise HTTPException(status_code=404, detail="No existe esa entrega")
        # «Cambiar mi elección»: sólo puede volver a «en revisión» algo que él mismo aprobó.
        if req.status == "en_revision" and (d.status != "aprobada" or not can_approve(request, d.brand_id)):
            raise HTTPException(status_code=400, detail="Sólo se puede reabrir una entrega aprobada.")
        if req.status == "aprobada" and not can_approve(request, d.brand_id):
            raise HTTPException(status_code=403, detail="Podés comentar, pero aprobar lo hace otra persona de tu marca.")
    d.status = req.status
    if req.status == "aprobada":
        d.approved_by, d.approved_at = _who(request), datetime.now(timezone.utc)
    else:
        d.approved_by = d.approved_at = None
    await s.commit()
    await s.refresh(d)
    if is_client(request) and req.status in ("aprobada", "cambios"):
        mailer.client_decision(d.id, req.status, d.brand_id, d.title, _who(request), await mailer.team_emails(s))
    return await _full(s, d)


@router.delete("/api/deliveries/{delivery_id}")
async def delete_delivery(delivery_id: str, s: AsyncSession = Depends(get_session)):
    d = await _get(s, delivery_id)
    await s.delete(d)
    await s.commit()
    shutil.rmtree(FILES_DIR / delivery_id, ignore_errors=True)
    return {"ok": True}


# ── Comentarios ───────────────────────────────────────────────────────────

class CommentIn(BaseModel):
    text: str
    # Desde la vista del cliente: no es interno. Con roles lo va a decidir el usuario, no la pantalla.
    asClient: bool = False
    itemId: Optional[str] = None
    x: Optional[float] = None
    y: Optional[float] = None
    kind: Optional[str] = None


@router.post("/api/deliveries/{delivery_id}/comments")
async def add_comment(delivery_id: str, req: CommentIn, request: Request, s: AsyncSession = Depends(get_session)):
    d = await _get(s, delivery_id)
    if is_client(request):
        if not can_see_brand(request, d.brand_id):
            raise HTTPException(status_code=404, detail="No existe esa entrega")
        req.asClient = True   # lo que escribe un cliente nunca es interno
    text = req.text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="El comentario está vacío")
    if req.asClient and d.visibility != "cliente":
        raise HTTPException(status_code=404, detail="No existe esa entrega")
    if req.itemId and req.itemId not in {i["id"] for i in d.items or []}:
        raise HTTPException(status_code=400, detail="Esa lámina no es de la ronda actual")
    clamp = lambda v: None if v is None else min(1.0, max(0.0, float(v)))
    c = DeliveryComment(delivery_id=d.id, item_id=req.itemId, x=clamp(req.x), y=clamp(req.y),
                        text=text[:4000], author=_who(request), round=d.round, internal=not req.asClient,
                        kind=req.kind if req.kind in COMMENT_KINDS else None)
    c.id = f"dc_{uuid.uuid4().hex[:12]}"
    s.add(c)
    if d.status == "aprobada":
        d.status, d.approved_by, d.approved_at = "cambios", None, None
    await s.commit()
    if is_client(request):
        mailer.client_comment(d.id, d.brand_id, d.title, c.author, c.text, await mailer.team_emails(s))
    if not c.kind:
        import asyncio
        asyncio.create_task(_classify_later(c.id, c.text))   # el Aprendizaje cuenta también lo escrito
    return _comment(c)


KIND_PROMPT = (
    "Es un comentario de alguien revisando una pieza de contenido (carrusel, video o imagen) de una marca. "
    "Clasificá qué tipo de corrección pide, con UNA palabra: texto (el copy), color, encuadre, tono, dato "
    "(una cifra o hecho), imagen (cambiar la foto o el dibujo) u otro. Si no pide ninguna corrección "
    "(un elogio, una pregunta), respondé otro. Sólo la palabra.\n\nComentario: "
)


async def _classify_later(comment_id: str, text: str) -> None:
    """Clasifica un comentario escrito en segundo plano (brand-integrations 4.2), con Gemini de Coevo.
    Así el Aprendizaje cuenta todo, no sólo las notas de voz. Si falla, queda sin clasificar."""
    import db
    from services import llm_router
    try:
        raw = await llm_router.call(KIND_PROMPT + text[:1500], task=llm_router.TASK_TEXT, provider="google",
                                    max_tokens=10, timeout=30)
        # El primer tipo que aparezca en la respuesta (un modelo de respaldo puede contestar con una frase).
        m = re.search(r"\b(" + "|".join(sorted(COMMENT_KINDS)) + r")\b", (raw or "").lower())
        if not m:
            return
        kind = m.group(1)
        db.engine()
        async with db._sessions() as s:  # type: ignore[misc]
            c = await s.get(DeliveryComment, comment_id)
            if c and not c.kind:          # si alguien ya lo clasificó a mano, se respeta
                c.kind = kind
                await s.commit()
    except Exception as e:
        print(f"[deliveries] no se pudo clasificar {comment_id}: {str(e)[:160]}", flush=True)


VOICE_PROMPT = (
    "Es una nota de voz de alguien revisando una pieza de contenido (carrusel, video o imagen) de una marca. "
    "Transcribila literal, en el idioma en que habla, sin resumir ni corregir. Después clasificá qué tipo de "
    "corrección pide: texto (el copy), color, encuadre, tono, dato (un dato o cifra), imagen (cambiar la foto o el "
    "dibujo) u otro. Respondé SÓLO un JSON: {\"texto\": \"...\", \"tipo\": \"...\"}"
)


@router.post("/api/deliveries/{delivery_id}/comments/audio")
async def add_voice_comment(
    delivery_id: str, request: Request,
    audio: UploadFile = File(...), itemId: Optional[str] = Form(None),
    x: Optional[float] = Form(None), y: Optional[float] = Form(None), asClient: bool = Form(False),
    s: AsyncSession = Depends(get_session),
):
    """Nota de voz sobre la entrega o una lámina (brand-integrations 4.1): se guarda el audio, Gemini lo
    transcribe y clasifica, y queda como comentario. Si la transcripción falla, el comentario queda igual
    con el audio, para escucharlo."""
    import json as _json
    from services import llm_router
    d = await _get(s, delivery_id)
    if is_client(request):
        if not can_see_brand(request, d.brand_id):
            raise HTTPException(status_code=404, detail="No existe esa entrega")
        asClient = True
    if asClient and d.visibility != "cliente":
        raise HTTPException(status_code=404, detail="No existe esa entrega")
    if itemId and itemId not in {i["id"] for i in d.items or []}:
        raise HTTPException(status_code=400, detail="Esa lámina no es de la ronda actual")
    st = await _store(d.id, d.round, audio, AUDIO_EXT)
    path = FILES_DIR / st["url"].split("/static/deliveries/", 1)[1]
    mime = audio.content_type if (audio.content_type or "").startswith("audio/") else \
        {".m4a": "audio/mp4", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg"}.get(st["ext"], "audio/webm")
    text, kind = "(nota de voz sin transcribir)", None
    try:
        raw = await llm_router.call_audio(VOICE_PROMPT, path.read_bytes(), mime=mime)
        m = re.search(r"\{.*\}", raw or "", re.S)
        out = _json.loads(m.group(0)) if m else {"texto": raw}
        text = (out.get("texto") or "").strip() or text
        kind = out.get("tipo") if out.get("tipo") in COMMENT_KINDS else None
    except Exception as e:
        print(f"[deliveries] nota de voz sin transcribir ({d.id}): {type(e).__name__}: {str(e)[:200]}")
    transcribed = text != "(nota de voz sin transcribir)"
    clamp = lambda v: None if v is None else min(1.0, max(0.0, float(v)))
    c = DeliveryComment(delivery_id=d.id, item_id=itemId, x=clamp(x), y=clamp(y), text=text[:4000],
                        author=_who(request), round=d.round, internal=not asClient, kind=kind, audio_url=st["url"])
    c.id = f"dc_{uuid.uuid4().hex[:12]}"
    s.add(c)
    if d.status == "aprobada":
        d.status, d.approved_by, d.approved_at = "cambios", None, None
    await s.commit()
    if is_client(request):
        mailer.client_comment(d.id, d.brand_id, d.title, c.author, c.text, await mailer.team_emails(s))
    if not c.kind and transcribed:
        import asyncio
        asyncio.create_task(_classify_later(c.id, c.text))
    return _comment(c)


MAX_REFS = 4


@router.post("/api/deliveries/{delivery_id}/comments/{comment_id}/refs")
async def add_comment_refs(delivery_id: str, comment_id: str, request: Request,
                           files: List[UploadFile] = File(...), s: AsyncSession = Depends(get_session)):
    """Adjuntar imágenes de referencia a un comentario (studio-v2 4.6). Las sube quien lo escribió
    (o el equipo); quedan junto a la ronda y las skills las leen con `ver_entrega`."""
    d = await _get(s, delivery_id)
    c = await s.get(DeliveryComment, comment_id)
    if not c or c.delivery_id != d.id:
        raise HTTPException(status_code=404, detail="No existe ese comentario")
    if is_client(request) and (not can_see_brand(request, d.brand_id) or (c.author or "").lower() != _who(request).lower()):
        raise HTTPException(status_code=403, detail="Sólo quien escribió el comentario puede sumarle referencias")
    refs = list(c.refs or [])
    if len(refs) + len(files) > MAX_REFS:
        raise HTTPException(status_code=400, detail=f"Hasta {MAX_REFS} referencias por comentario")
    for f in files:
        st = await _store(d.id, c.round, f, IMAGE_EXT)
        refs.append({"url": st["url"], "name": st["name"]})
    c.refs = refs
    await s.commit()
    return _comment(c)


@router.post("/api/deliveries/{delivery_id}/comments/{comment_id}/resolve")
async def resolve_comment(delivery_id: str, comment_id: str, s: AsyncSession = Depends(get_session)):
    c = await s.get(DeliveryComment, comment_id)
    if not c or c.delivery_id != delivery_id:
        raise HTTPException(status_code=404, detail="No existe ese comentario")
    c.resolved_at = None if c.resolved_at else datetime.now(timezone.utc)
    await s.commit()
    return _comment(c)


@router.delete("/api/deliveries/{delivery_id}/comments/{comment_id}")
async def delete_comment(delivery_id: str, comment_id: str, request: Request, s: AsyncSession = Depends(get_session)):
    """Borrar un comentario (y su punto). El equipo, cualquiera; un cliente, sólo los suyos."""
    c = await s.get(DeliveryComment, comment_id)
    if not c or c.delivery_id != delivery_id:
        raise HTTPException(status_code=404, detail="No existe ese comentario")
    if is_client(request) and (c.internal or (c.author or "").lower() != (_who(request) or "").lower()):
        raise HTTPException(status_code=403, detail="Sólo podés borrar tus comentarios.")
    await s.delete(c)
    await s.commit()
    return {"ok": True}


class CommentVisibilityIn(BaseModel):
    internal: Optional[bool] = None
    kind: Optional[str] = None      # tipo de corrección; "" lo saca


@router.patch("/api/deliveries/{delivery_id}/comments/{comment_id}")
async def set_comment_visibility(delivery_id: str, comment_id: str, req: CommentVisibilityIn, request: Request,
                                 s: AsyncSession = Depends(get_session)):
    """Equipo: pasar un comentario a «lo ve el cliente» o a «sólo el equipo», y/o fijar su tipo de corrección."""
    if is_client(request):
        raise HTTPException(status_code=403, detail="No tenés acceso a esto.")
    c = await s.get(DeliveryComment, comment_id)
    if not c or c.delivery_id != delivery_id:
        raise HTTPException(status_code=404, detail="No existe ese comentario")
    if req.internal is not None:
        c.internal = req.internal
    if req.kind is not None:
        if req.kind and req.kind not in COMMENT_KINDS:
            raise HTTPException(status_code=400, detail=f"tipo debe ser uno de {sorted(COMMENT_KINDS)}")
        c.kind = req.kind or None
    await s.commit()
    return _comment(c)


# ── El plan y lo que se aprende (changes/brand-integrations §3.5 y §4) ─────────────────────

class ConfirmIn(BaseModel):
    start: datetime
    end: datetime


def _plan_item(d: Delivery) -> dict:
    problems = []
    if d.status != "aprobada":
        problems.append("no está aprobada")
    if not d.channels:
        problems.append("sin red")
    if not d.angle:
        problems.append("sin ángulo")
    return {"id": d.id, "title": d.title, "angle": d.angle, "channels": d.channels or [],
            "scheduledAt": _iso(d.scheduled_at), "phase": _phase(d), "problems": problems}


@router.post("/api/brands/{brand_id}/plan/confirm")
async def confirm_plan(brand_id: str, req: ConfirmIn, request: Request, preview: bool = False,
                       s: AsyncSession = Depends(get_session)):
    """Confirmar lo previsto entre `start` y `end` (brand-integrations 3.5): lo listo (aprobado, con red) se
    programa en Postiz y pasa a «en Postiz». `preview=true` sólo devuelve el resumen.
    Hasta que Postiz esté conectado (POSTIZ_API_KEY), devuelve el resumen con `pending: "postiz"` y no cambia nada."""
    import os
    if is_client(request):
        raise HTTPException(status_code=403, detail="No tenés acceso a esto.")
    _require_brand(brand_id)
    rows = (await s.execute(select(Delivery).where(
        Delivery.brand_id == brand_id, Delivery.scheduled_at >= req.start, Delivery.scheduled_at < req.end,
    ).order_by(Delivery.scheduled_at))).scalars().all()
    items = [_plan_item(d) for d in rows if _phase(d) not in ("en_postiz", "publicada", "pausada", "descartada")]
    ready = [i for i in items if "no está aprobada" not in i["problems"] and "sin red" not in i["problems"]]
    out = {"items": items, "ready": len(ready), "scheduled": 0, "pending": None, "postiz": bool(os.getenv("POSTIZ_API_KEY"))}
    if preview:
        return out
    if not out["postiz"]:
        out["pending"] = "postiz"
        return out
    # TODO(brand-integrations 2.1–2.2): subir láminas (POST /upload) y crear los posts (POST /posts, schedule)
    # en los canales de la marca; guardar el id de Postiz y pasar a en_postiz.
    out["pending"] = "postiz-sin-construir"
    return out


@router.get("/api/brands/{brand_id}/aprendizaje")
async def brand_learning(brand_id: str, request: Request, s: AsyncSession = Depends(get_session)):
    """Lo que dicen las correcciones de una marca (brand-integrations §4): cuántas hay de cada tipo, los tipos
    que ya se repitieron 3 veces (candidatos a regla, con ejemplos) y, por ángulo, cuántas piezas salieron a
    la primera. Las métricas de redes llegan con Postiz."""
    if is_client(request):
        raise HTTPException(status_code=403, detail="No tenés acceso a esto.")
    _require_brand(brand_id)
    dels = (await s.execute(select(Delivery).where(Delivery.brand_id == brand_id).order_by(Delivery.updated_at.desc()))).scalars().all()
    titles = {d.id: d.title for d in dels}
    by_id = {d.id: d for d in dels}

    def _thumb(it: Optional[dict]) -> Optional[str]:
        if not it:
            return None
        return (it.get("poster") or _poster(it["url"])) if it.get("kind") == "video" else vistas.view(it.get("url"))

    def _slide(c: DeliveryComment) -> Optional[str]:
        """La lámina que se comentó (o la tapa de la pieza, si fue sobre toda)."""
        d = by_id.get(c.delivery_id)
        items = (d.items or []) if d else []
        it = next((i for i in items if i.get("id") == c.item_id), None) or (items[0] if items else None)
        return _thumb(it)
    comments = (await s.execute(select(DeliveryComment).where(
        DeliveryComment.delivery_id.in_(list(titles) or [""])).order_by(DeliveryComment.created_at.desc()))).scalars().all()
    kinds: dict = {}
    for c in comments:
        k = c.kind or "sin_tipo"
        e = kinds.setdefault(k, {"kind": k, "count": 0, "examples": []})
        e["count"] += 1
        if len(e["examples"]) < 5:
            e["examples"].append({"text": c.text, "delivery": titles.get(c.delivery_id), "byClient": not c.internal,
                                  "image": _slide(c), "x": c.x, "y": c.y})
    # Rechazos con motivo en el lienzo de Campaña (C.5): cuentan igual que una corrección de Entregas.
    for camp in campaigns_service.load_campaigns():
        if camp.get("brandId") != brand_id:
            continue
        for p in camp.get("pieces") or []:
            if p.get("verdict") != "no" or not p.get("rejectReason"):
                continue
            e = kinds.setdefault(p["rejectReason"], {"kind": p["rejectReason"], "count": 0, "examples": []})
            e["count"] += 1
            if len(e["examples"]) < 5:
                e["examples"].append({"text": p.get("rejectNote") or f"Rechazada en la campaña «{camp.get('name') or ''}»",
                                      "delivery": camp.get("name"), "byClient": False,
                                      "image": p.get("url"), "x": None, "y": None})
    angles: dict = {}
    for d in dels:
        a = angles.setdefault(d.angle or "", {"angle": d.angle, "pieces": 0, "approved": 0, "firstTime": 0, "rounds": 0, "covers": []})
        a["pieces"] += 1
        if len(a["covers"]) < 6 and d.items and _phase(d) != "descartada":
            a["covers"].append({"id": d.id, "url": _thumb((d.items or [None])[0]), "title": d.title})
        a["rounds"] += d.round or 1
        if d.status == "aprobada":
            a["approved"] += 1
            a["firstTime"] += 1 if (d.round or 1) == 1 else 0
    return {
        "kinds": sorted(kinds.values(), key=lambda e: -e["count"]),
        "candidates": [e for e in kinds.values() if e["kind"] != "sin_tipo" and e["count"] >= 3],
        "angles": sorted(angles.values(), key=lambda a: -a["pieces"]),
        "metrics": None,   # alcance, guardados, compartidos a 7 días: con Postiz (brand-integrations 4.4)
    }


# ── De una corrida a Entregas (openspec/changes/modulos 1.1) ───────────────────────────────
# Las tools guardan cada corrida como generación. Mandarla a Entregas copia sus piezas a la entrega
# (para que no dependan de un link de Fal que vence) y anota en la generación a qué entrega fue:
# mandar dos veces la misma corrida devuelve la misma entrega.

MAX_PIECES = 20


def _generation_media(gen: dict) -> List[str]:
    """Qué se entrega de una corrida: el video final si hay; si no, cada escena (su video o su imagen)."""
    if gen.get("outputUrl"):
        return [gen["outputUrl"]]
    media = [s.get("videoUrl") or s.get("imageUrl") for s in gen.get("scenes") or []]
    media = [m for m in media if m]
    if not media and gen.get("thumbnailUrl"):
        media = [gen["thumbnailUrl"]]
    return media[:MAX_PIECES]


def _local_static(request: Request, url: str) -> Optional[Path]:
    """`/static/<carpeta>/…` → el archivo en disco, buscando entre los StaticFiles montados en la app."""
    from starlette.routing import Mount
    for route in request.app.routes:
        if isinstance(route, Mount) and url.startswith(route.path + "/") and hasattr(route.app, "directory"):
            base = Path(route.app.directory).resolve()
            path = (base / url[len(route.path) + 1:].split("?", 1)[0]).resolve()
            return path if base in path.parents and path.is_file() else None
    return None


async def _fetch_piece(request: Request, url: str) -> tuple:
    """Bytes y extensión de una pieza: archivo local, data: URI o link remoto (Fal)."""
    import base64
    import httpx
    if url.startswith("data:"):
        head, _, b64 = url.partition(",")
        ext = "." + (re.search(r"data:\w+/(\w+)", head) or [None, "png"])[1].replace("jpeg", "jpg")
        return base64.b64decode(b64), ext
    if url.startswith("/static/"):
        path = _local_static(request, url)
        if not path:
            raise HTTPException(status_code=404, detail=f"No encuentro la pieza {url}")
        return path.read_bytes(), path.suffix.lower()
    async with httpx.AsyncClient(timeout=120, follow_redirects=True) as c:
        r = await c.get(url)
    if r.status_code != 200:
        raise HTTPException(status_code=502, detail="Una pieza ya no está disponible (los links de Fal vencen): abrí la corrida y regenerala.")
    ext = Path(url.split("?", 1)[0]).suffix.lower()
    if ext not in IMAGE_EXT | VIDEO_EXT:
        ctype = r.headers.get("content-type", "")
        ext = ".mp4" if "video" in ctype else ".jpg" if "jpeg" in ctype else ".webp" if "webp" in ctype else ".png"
    return r.content, ext


def _campaign_if_exists(campaign_id: Optional[str], brand_id: str) -> Optional[str]:
    """El proyecto de la corrida, si sigue existiendo y es de la marca; si no, la entrega queda suelta."""
    try:
        return _check_campaign(campaign_id, brand_id)
    except HTTPException:
        return None


async def _delivery_from_urls(request: Request, s: AsyncSession, brand_id: str, title: str, media: List[str],
                              labels: List[str], campaign_id: Optional[str], note: str) -> Delivery:
    """Una entrega interna (ronda 1, en revisión) con las piezas COPIADAS: los links de Fal vencen."""
    import asyncio
    pieces = [await _fetch_piece(request, u) for u in media]
    d = Delivery(brand_id=brand_id, title=title[:200],
                 kind="video" if any(ext in VIDEO_EXT for _, ext in pieces) else "imagenes",
                 status="en_revision", round=1, created_by=_who(request), items=[],
                 campaign_id=campaign_id, note=note)
    d.id = f"dl_{uuid.uuid4().hex[:12]}"
    folder = FILES_DIR / d.id / "r1"
    folder.mkdir(parents=True, exist_ok=True)
    try:
        items = []
        for i, (data, ext) in enumerate(pieces):
            if ext not in IMAGE_EXT | VIDEO_EXT:
                raise HTTPException(status_code=400, detail=f"Tipo de pieza no admitido ({ext})")
            out = folder / f"{uuid.uuid4().hex[:6]}_{i + 1:02d}{ext}"
            out.write_bytes(data)
            if ext in VIDEO_EXT:
                await asyncio.to_thread(_make_preview, out)
            items.append({"id": uuid.uuid4().hex[:8], "url": f"/static/deliveries/{out.relative_to(FILES_DIR).as_posix()}",
                          "kind": "video" if ext in VIDEO_EXT else "image",
                          "label": (labels[i] if i < len(labels) and labels[i] else f"{i + 1:02d}")[:80]})
        d.items = items
        s.add(d)
        await s.commit()
    except Exception:
        shutil.rmtree(FILES_DIR / d.id, ignore_errors=True)
        raise
    return d


@router.post("/api/generations/{gen_id}/deliver")
async def deliver_generation(gen_id: str, request: Request, s: AsyncSession = Depends(get_session)):
    """Una corrida terminada → entrega interna para revisar, con sus piezas copiadas."""
    from services import generations as gens_service
    if is_client(request):
        raise HTTPException(status_code=403, detail="No tenés acceso a esto.")
    gen = next((g for g in gens_service.load_generations() if g.get("id") == gen_id), None)
    if not gen:
        raise HTTPException(status_code=404, detail="No existe esa corrida")
    if not gen.get("brandId"):
        raise HTTPException(status_code=400, detail="Esa corrida no es de ninguna marca (Lab suelto): no va a Entregas.")
    done = (gen.get("metadata") or {}).get("deliveryId")
    if done and await s.get(Delivery, done):
        return {"deliveryId": done, "already": True}
    _require_brand(gen["brandId"])
    media = _generation_media(gen)
    if not media:
        raise HTTPException(status_code=400, detail="Esa corrida no tiene piezas para entregar.")

    labels = [(sc.get("title") or "") for sc in gen.get("scenes") or []] if not gen.get("outputUrl") else []
    d = await _delivery_from_urls(request, s, gen["brandId"], gen.get("title") or "Pieza", media, labels,
                                  _campaign_if_exists(gen.get("campaignId"), gen["brandId"]),
                                  f"Salió de {gen.get('toolId')} · corrida {gen_id}")
    with gens_service.mutate() as all_gens:
        for g in all_gens:
            if g.get("id") == gen_id:
                g["metadata"] = {**(g.get("metadata") or {}), "deliveryId": d.id}
    return {"deliveryId": d.id, "already": False}


# ── De una campaña a Entregas (openspec/changes/modulos C.5) ───────────────────────────────
# En el lienzo de Campaña cada pieza se aprueba o se rechaza con motivo. Las aprobadas se mandan juntas
# a UNA entrega interna; cada pieza anota a qué entrega fue, así mandar otra vez sólo lleva las nuevas.

class CampaignDeliverRequest(BaseModel):
    pieceIds: List[str] = []


@router.post("/api/campaigns/{campaign_id}/deliver")
async def deliver_campaign(campaign_id: str, req: CampaignDeliverRequest, request: Request,
                           s: AsyncSession = Depends(get_session)):
    if is_client(request):
        raise HTTPException(status_code=403, detail="No tenés acceso a esto.")
    camp = campaigns_service.find_campaign(campaigns_service.load_campaigns(), campaign_id)
    if not camp:
        raise HTTPException(status_code=404, detail="No existe esa campaña")
    _require_brand(camp["brandId"])
    wanted = set(req.pieceIds)
    chosen = [p for p in camp.get("pieces") or []
              if p.get("url") and p.get("id") in wanted and not p.get("deliveryId")][:MAX_PIECES]
    if not chosen:
        raise HTTPException(status_code=400, detail="No hay piezas aprobadas nuevas para mandar.")
    d = await _delivery_from_urls(request, s, camp["brandId"], camp.get("name") or "Campaña",
                                  [p["url"] for p in chosen], [p.get("label") or "" for p in chosen],
                                  _campaign_if_exists(campaign_id, camp["brandId"]),
                                  f"Aprobadas en la campaña «{camp.get('name') or campaign_id}»")
    # Releer antes de escribir: el lienzo pudo guardar algo mientras se copiaban las piezas.
    items = campaigns_service.load_campaigns()
    fresh = campaigns_service.find_campaign(items, campaign_id)
    ids = {p["id"] for p in chosen}
    for p in (fresh or {}).get("pieces") or []:
        if p.get("id") in ids:
            p["deliveryId"] = d.id
    if fresh:
        campaigns_service.save_campaigns(items)
    return {"deliveryId": d.id, "count": len(chosen), "pieces": (fresh or camp).get("pieces") or []}
