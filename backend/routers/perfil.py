"""
Perfil: cómo va quedando el Instagram de la marca (openspec/changes/panel-y-cerebro 4.1.i)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Una sola grilla, en el orden de Instagram: arriba lo que viene (lo más lejano primero) y abajo lo publicado (lo más nuevo
primero). Junta tres cosas: las entregas que van a Instagram, las ideas con fecha de Estrategia que todavía no tienen pieza
y lo que ya se publicó por afuera de Studio (`brand_posts`). Sólo equipo. Nada de acá publica: «ya se publicó» es una marca.
"""
import asyncio
import io
import re
import shutil
import uuid
from datetime import date, datetime, time, timedelta, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, Response, UploadFile
from PIL import Image, ImageDraw, ImageFont, ImageOps
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from db import get_session
from db.models import BrandIdea, BrandPost, Delivery
from routers.deliveries import FILES_DIR, _iso, _phase, _require_brand, _show, _store_items, _who
from services.roles import is_client

router = APIRouter(tags=["perfil"])

AR = timezone(timedelta(hours=-3))      # los días de la grilla son los de Argentina
STATE = {"lista": "aprobada", "por_revisar": "por_aprobar", "en_desarrollo": "en_desarrollo", "en_postiz": "programada", "publicada": "publicada"}


def _team(request: Request) -> None:
    if is_client(request):
        raise HTTPException(status_code=403, detail="No tenés acceso a esto.")


def _day(at: Optional[datetime]) -> Optional[str]:
    return at.astimezone(AR).date().isoformat() if at else None


def _at(day: date, keep: Optional[datetime] = None) -> datetime:
    """Ese día, a la hora que ya tenía; si no tenía, a las 13."""
    return datetime.combine(day, keep.astimezone(AR).time() if keep else time(13), AR)


def _cell(type_: str, id_: str, state: str, title: str, at: Optional[datetime], item: Optional[dict], **more) -> dict:
    return {"type": type_, "id": id_, "state": state, "title": title, "day": _day(at), "at": _iso(at),
            "item": _show(item) if item else None, "pieces": 1, "text": None, "link": None, "kind": None, "delivery": None, **more}


async def _cells(s: AsyncSession, brand_id: str) -> dict:
    """{upcoming, published, undated}. Las dos primeras, pegadas, son la grilla."""
    ds = {d.id: d for d in (await s.execute(select(Delivery).where(Delivery.brand_id == brand_id, Delivery.kind != "storyboard"))).scalars()}
    ideas = list((await s.execute(select(BrandIdea).where(BrandIdea.brand_id == brand_id, BrandIdea.archived_at.is_(None)))).scalars())
    posts = list((await s.execute(select(BrandPost).where(BrandPost.brand_id == brand_id))).scalars())
    posted = {p.delivery_id for p in posts}
    alive = {i: d for i, d in ds.items() if d.publish_state not in ("pausada", "descartada")}
    idea_day = {i.delivery_id: i.day for i in ideas if i.delivery_id in alive}
    upcoming, published, undated = [], [], []
    for d in alive.values():
        if not d.items or (d.channels and "instagram" not in d.channels):
            continue
        out = d.publish_state == "publicada"
        if out and d.id in posted:      # ya está en la grilla, como posteo
            continue
        at = (d.published_at or d.scheduled_at) if out else d.scheduled_at or (_at(idea_day[d.id]) if d.id in idea_day else None)
        c = _cell("pieza", d.id, STATE[_phase(d)], d.title, at, d.items[0], pieces=len(d.items), kind=d.kind)
        (published if out else upcoming if at else undated).append(c)
    # Una idea cuyo día ya pasó sin pieza no va a salir ese día: se ve en Estrategia, no acá.
    today = datetime.now(AR).date()
    upcoming += [_cell("idea", i.id, "falta_hacerla", i.title, _at(i.day), None, kind=i.kind, text=i.next_step)
                 for i in ideas if i.delivery_id not in alive and i.day >= today]
    for p in posts:
        text = (p.text or "").strip()
        # La primera línea que dice algo: muchos posteos arrancan con un punto o un emoji.
        title = next((ln.strip()[:120] for ln in text.split("\n") if re.search(r"\w{2}", ln)), "Posteo")
        published.append(_cell("posteo", p.id, "publicada", title, p.posted_at, p.item, text=text or None, link=p.link,
                               delivery={"id": p.delivery_id, "title": ds[p.delivery_id].title} if p.delivery_id in ds else None))
    for xs in (upcoming, published):
        xs.sort(key=lambda c: (datetime.fromisoformat(c["at"]) if c["at"] else datetime.min.replace(tzinfo=timezone.utc), c["id"]), reverse=True)
    return {"upcoming": upcoming, "published": published, "undated": sorted(undated, key=lambda c: c["title"])}


@router.get("/api/brands/{brand_id}/perfil")
async def profile(brand_id: str, request: Request, s: AsyncSession = Depends(get_session)):
    _team(request)
    _require_brand(brand_id)
    return await _cells(s, brand_id)


def _sheet(cells: List[dict]) -> bytes:
    """La grilla en una imagen, con un número en cada celda (el orden de la lista)."""
    w, h, gap = 300, 400, 4
    rows = max(1, -(-len(cells) // 3))
    out = Image.new("RGB", (w * 3 + gap * 2, rows * (h + gap) - gap), "white")
    draw, font = ImageDraw.Draw(out), ImageFont.load_default(26)
    for n, c in enumerate(cells):
        x, y = (n % 3) * (w + gap), (n // 3) * (h + gap)
        it = c["item"] or {}
        url = it.get("poster") if it.get("kind") == "video" else it.get("url")
        try:
            with Image.open(FILES_DIR / url.split("/static/deliveries/", 1)[1]) as im:
                im.draft("RGB", (w * 2, h * 2))
                out.paste(ImageOps.fit(ImageOps.exif_transpose(im).convert("RGB"), (w, h), Image.LANCZOS), (x, y))
        except Exception:      # una idea sin pieza, o un archivo que no se puede leer: la celda queda gris
            draw.rectangle((x, y, x + w - 1, y + h - 1), fill="#e3e6ea")
        draw.rectangle((x, y, x + 52, y + 40), fill="black")
        draw.text((x + 26, y + 20), str(n + 1), fill="white", font=font, anchor="mm")
    buf = io.BytesIO()
    out.save(buf, "JPEG", quality=80)
    return buf.getvalue()


@router.get("/api/brands/{brand_id}/perfil/imagen")
async def profile_sheet(brand_id: str, request: Request, limit: int = 18, s: AsyncSession = Depends(get_session)):
    """Las primeras `limit` celdas en una sola imagen: la mira Claude antes de proponer algo nuevo (MCP `ver_perfil`)."""
    _team(request)
    _require_brand(brand_id)
    c = await _cells(s, brand_id)
    jpg = await asyncio.to_thread(_sheet, (c["upcoming"] + c["published"])[:max(1, min(limit, 30))])
    return Response(jpg, media_type="image/jpeg", headers={"Cache-Control": "no-store"})


@router.post("/api/brands/{brand_id}/perfil/posteos")
async def add_post(brand_id: str, request: Request, files: List[UploadFile] = File(...), postedAt: str = Form(...), text: str = Form("", max_length=4000),
                   link: str = Form("", max_length=1000), s: AsyncSession = Depends(get_session)):
    """Suma algo ya publicado. `postedAt`: un día (AAAA-MM-DD) o fecha y hora con zona."""
    _team(request)
    _require_brand(brand_id)
    if len(files) != 1:
        raise HTTPException(status_code=400, detail="Un archivo por posteo: la portada, o el video.")
    try:
        at = _at(date.fromisoformat(postedAt)) if len(postedAt) == 10 else datetime.fromisoformat(postedAt)
    except ValueError:
        at = None
    if at is None or at.tzinfo is None:
        raise HTTPException(status_code=400, detail="Falta el día en que se publicó.")
    if at.astimezone(AR).date() > datetime.now(AR).date():
        raise HTTPException(status_code=400, detail="Ese día todavía no llegó: lo que viene se carga en Estrategia o en Entregas.")
    link = link.strip()
    if link and not link.startswith("https://"):
        raise HTTPException(status_code=400, detail="El link tiene que empezar con https://.")
    if link and (await s.execute(select(BrandPost.id).where(BrandPost.brand_id == brand_id, BrandPost.link == link))).first():
        raise HTTPException(status_code=409, detail="Ese posteo ya está en la grilla.")
    p = BrandPost(id=f"bp_{uuid.uuid4().hex[:12]}", brand_id=brand_id, posted_at=at, text=text.strip() or None, link=link or None, created_by=_who(request))
    path = f"perfil/{p.id}"
    try:
        p.item = (await _store_items(path, 1, files, []))[0]
        s.add(p)
        await s.commit()
    except Exception:
        shutil.rmtree(FILES_DIR / path, ignore_errors=True)      # sin fila, el archivo no le sirve a nadie
        raise
    return {"id": p.id}


@router.delete("/api/brands/{brand_id}/perfil/posteos/{post_id}")
async def remove_post(brand_id: str, post_id: str, request: Request, s: AsyncSession = Depends(get_session)):
    """Lo saca de la grilla, con su copia en Studio. En Instagram no cambia nada."""
    _team(request)
    p = await s.get(BrandPost, post_id)
    if not p or p.brand_id != brand_id:
        raise HTTPException(status_code=404, detail="Ese posteo ya no está.")
    await s.delete(p)
    await s.commit()
    shutil.rmtree(FILES_DIR / "perfil" / post_id, ignore_errors=True)
    return {"ok": True}


class PostPiece(BaseModel):
    deliveryId: Optional[str] = None


@router.put("/api/brands/{brand_id}/perfil/posteos/{post_id}/pieza")
async def link_post(brand_id: str, post_id: str, req: PostPiece, request: Request, s: AsyncSession = Depends(get_session)):
    """«Este posteo es esta pieza»: la entrega queda publicada ese día y deja de verse aparte. Sin `deliveryId`, lo deshace."""
    _team(request)
    p = await s.get(BrandPost, post_id)
    if not p or p.brand_id != brand_id:
        raise HTTPException(status_code=404, detail="Ese posteo ya no está.")
    new = await s.get(Delivery, req.deliveryId) if req.deliveryId else None
    if req.deliveryId and (not new or new.brand_id != brand_id):
        raise HTTPException(status_code=404, detail="Esa pieza ya no está en Entregas.")
    if new and new.publish_state not in (None, "publicada"):
        raise HTTPException(status_code=400, detail="Esa pieza está pausada, descartada o programada: cambiala en Entregas.")
    old = await s.get(Delivery, p.delivery_id) if p.delivery_id and p.delivery_id != req.deliveryId else None
    if old and not (await s.execute(select(BrandPost.id).where(BrandPost.delivery_id == old.id, BrandPost.id != p.id))).first():
        old.publish_state, old.published_at = None, None      # ningún otro posteo es esa pieza: vuelve a lo que viene
    if new:
        new.publish_state, new.published_at = "publicada", p.posted_at
    p.delivery_id = req.deliveryId or None
    await s.commit()
    return {"ok": True}


class PieceIn(BaseModel):
    day: date
    published: bool


@router.put("/api/brands/{brand_id}/perfil/piezas/{delivery_id}")
async def place_piece(brand_id: str, delivery_id: str, req: PieceIn, request: Request, s: AsyncSession = Depends(get_session)):
    """El día de una pieza, y si ya salió. No publica nada. Si tenía una idea en Estrategia, su día la acompaña."""
    _team(request)
    d = (await s.execute(select(Delivery).where(Delivery.id == delivery_id, Delivery.brand_id == brand_id).with_for_update())).scalar_one_or_none()
    if not d:
        raise HTTPException(status_code=404, detail="Esa pieza ya no está en Entregas.")
    if d.publish_state not in (None, "publicada"):
        raise HTTPException(status_code=400, detail="Esa pieza está pausada, descartada o programada: cambiala en Entregas.")
    if req.published:
        if req.day > datetime.now(AR).date():
            raise HTTPException(status_code=400, detail="Ese día todavía no llegó.")
        d.publish_state, d.published_at = "publicada", _at(req.day, d.published_at or d.scheduled_at)
    else:
        d.publish_state, d.published_at = None, None
        d.scheduled_at = _at(req.day, d.scheduled_at)
        for i in (await s.execute(select(BrandIdea).where(BrandIdea.delivery_id == d.id))).scalars():
            i.day = req.day
    await s.commit()
    return {"ok": True}
