"""
Tableros de referencias (openspec/changes/tableros, paso 2)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Un tablero es un tema de una marca, sin campaña y sin el tope de 24 del moodboard. Es de una persona:
lo ve ella, el admin y a quien se comparta (`shared`: emails o "equipo"). Puede verse también en otras
marcas (`brands`) sin copiarse. Sólo la imagen es obligatoria; la ficha (qué es, fuente, link, licencia,
por qué) se completa cuando se puede. Cada imagen se guarda con una miniatura: la grilla nunca carga
originales. El cliente nunca ve tableros.
"""
import uuid
from pathlib import Path
from typing import List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile
from PIL import Image, ImageOps
from pydantic import BaseModel
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from db import get_session
from db.models import Tablero, TableroItem
from routers.deliveries import IMAGE_EXT, _safe_name
from services.roles import is_client, user_of

router = APIRouter(tags=["tableros"])
FILES_DIR = Path(__file__).parent.parent / "data" / "tableros"
FILES_DIR.mkdir(parents=True, exist_ok=True)
MAX_FILE = 40 * 1024 * 1024
THUMB = 640
TEAM = "equipo"


# ── Quién ve qué ──────────────────────────────────────────────────────────

def _who(request: Request) -> dict:
    if is_client(request):
        raise HTTPException(status_code=403, detail="No tenés acceso a esto.")
    u = user_of(request)
    return {"email": (u.get("email") or "local").lower(), "admin": u.get("role") == "admin"}


def _can_see(t: Tablero, who: dict) -> bool:
    shared = [x.lower() for x in (t.shared or [])]
    return who["admin"] or t.owner == who["email"] or TEAM in shared or who["email"] in shared


def _can_edit(t: Tablero, who: dict) -> bool:
    """Renombrar, compartir o borrar el tablero: su dueño o el admin. Sumar imágenes: cualquiera que lo vea."""
    return who["admin"] or t.owner == who["email"]


async def _tablero(s: AsyncSession, tablero_id: str, who: dict) -> Tablero:
    t = await s.get(Tablero, tablero_id)
    if not t or not _can_see(t, who):          # el que no lo ve tampoco sabe que existe
        raise HTTPException(status_code=404, detail="No existe ese tablero")
    return t


def _iso(d) -> Optional[str]:
    return d.isoformat() if d else None


def _item(i: TableroItem) -> dict:
    return {"id": i.id, "url": i.url, "thumb": i.thumb or i.url, "width": i.width, "height": i.height,
            "what": i.what, "source": i.source, "link": i.link, "license": i.license, "why": i.why,
            "addedBy": i.added_by, "createdAt": _iso(i.created_at)}


async def _summary(s: AsyncSession, t: Tablero, who: dict) -> dict:
    count = (await s.execute(select(func.count()).select_from(TableroItem).where(TableroItem.tablero_id == t.id))).scalar_one()
    covers = (await s.execute(select(TableroItem.thumb).where(TableroItem.tablero_id == t.id)
                              .order_by(TableroItem.position.desc(), TableroItem.created_at.desc()).limit(4))).scalars().all()
    last = (await s.execute(select(func.max(TableroItem.created_at)).where(TableroItem.tablero_id == t.id))).scalar_one()
    return {"id": t.id, "brandId": t.brand_id, "name": t.name, "purpose": t.purpose, "owner": t.owner,
            "shared": t.shared or [], "brands": t.brands or [], "items": count, "covers": [c for c in covers if c],
            "mine": t.owner == who["email"], "canEdit": _can_edit(t, who),
            "updatedAt": _iso(last or t.updated_at or t.created_at), "createdAt": _iso(t.created_at)}


async def _full(s: AsyncSession, t: Tablero, who: dict) -> dict:
    items = (await s.execute(select(TableroItem).where(TableroItem.tablero_id == t.id)
                             .order_by(TableroItem.position.desc(), TableroItem.created_at.desc()))).scalars().all()
    return {**(await _summary(s, t, who)), "itemsList": [_item(i) for i in items]}


# ── Tableros ──────────────────────────────────────────────────────────────

class TableroIn(BaseModel):
    name: Optional[str] = None
    purpose: Optional[str] = None
    shared: Optional[List[str]] = None
    brands: Optional[List[str]] = None


def _clean_list(xs: Optional[List[str]], limit: int) -> List[str]:
    out: List[str] = []
    for x in xs or []:
        x = (x or "").strip()[:200]
        if x and x not in out:
            out.append(x.lower() if "@" in x or x.lower() == TEAM else x)
    return out[:limit]


@router.get("/api/brands/{brand_id}/tableros")
async def list_tableros(brand_id: str, request: Request, s: AsyncSession = Depends(get_session)):
    """Los tableros de la marca y los de otras marcas compartidos con ella, sólo los que la persona ve."""
    who = _who(request)
    rows = (await s.execute(select(Tablero).where(or_(Tablero.brand_id == brand_id, Tablero.brands.contains([brand_id])))
                            .order_by(Tablero.updated_at.desc()))).scalars().all()
    return [await _summary(s, t, who) for t in rows if _can_see(t, who)]


@router.post("/api/brands/{brand_id}/tableros")
async def create_tablero(brand_id: str, body: TableroIn, request: Request, s: AsyncSession = Depends(get_session)):
    who = _who(request)
    name = (body.name or "").strip()[:120]
    if not name:
        raise HTTPException(status_code=400, detail="El tablero necesita un nombre")
    t = Tablero(brand_id=brand_id, name=name, purpose=(body.purpose or "").strip()[:300] or None,
                owner=who["email"], shared=_clean_list(body.shared, 50),
                brands=[b for b in _clean_list(body.brands, 20) if b != brand_id])
    t.id = f"tb_{uuid.uuid4().hex[:12]}"
    s.add(t)
    await s.commit()
    await s.refresh(t)
    return await _full(s, t, who)


@router.get("/api/tableros/{tablero_id}")
async def get_tablero(tablero_id: str, request: Request, s: AsyncSession = Depends(get_session)):
    who = _who(request)
    return await _full(s, await _tablero(s, tablero_id, who), who)


@router.patch("/api/tableros/{tablero_id}")
async def update_tablero(tablero_id: str, body: TableroIn, request: Request, s: AsyncSession = Depends(get_session)):
    who = _who(request)
    t = await _tablero(s, tablero_id, who)
    if not _can_edit(t, who):
        raise HTTPException(status_code=403, detail="Sólo quien lo creó puede cambiarlo")
    if body.name is not None:
        name = body.name.strip()[:120]
        if not name:
            raise HTTPException(status_code=400, detail="El tablero necesita un nombre")
        t.name = name
    if body.purpose is not None:
        t.purpose = body.purpose.strip()[:300] or None
    if body.shared is not None:
        t.shared = _clean_list(body.shared, 50)
    if body.brands is not None:
        t.brands = [b for b in _clean_list(body.brands, 20) if b != t.brand_id]
    await s.commit()
    await s.refresh(t)
    return await _full(s, t, who)


@router.delete("/api/tableros/{tablero_id}")
async def delete_tablero(tablero_id: str, request: Request, s: AsyncSession = Depends(get_session)):
    who = _who(request)
    t = await _tablero(s, tablero_id, who)
    if not _can_edit(t, who):
        raise HTTPException(status_code=403, detail="Sólo quien lo creó puede borrarlo")
    await s.delete(t)
    await s.commit()
    import shutil
    shutil.rmtree(FILES_DIR / tablero_id, ignore_errors=True)
    return {"ok": True}


# ── Imágenes ──────────────────────────────────────────────────────────────

def _url(p: Path) -> str:
    return f"/static/tableros/{p.relative_to(FILES_DIR).as_posix()}"


async def _store(tablero_id: str, f: UploadFile) -> dict:
    ext = Path(f.filename or "").suffix.lower()
    if ext not in IMAGE_EXT:
        raise HTTPException(status_code=400, detail=f"Sólo imágenes: {f.filename}")
    d = FILES_DIR / tablero_id
    d.mkdir(parents=True, exist_ok=True)
    base = f"{uuid.uuid4().hex[:8]}_{Path(_safe_name(f.filename or 'imagen' + ext)).stem}"
    out = d / f"{base}{ext}"
    size = 0
    with open(out, "wb") as fh:
        while chunk := await f.read(1024 * 1024):
            size += len(chunk)
            if size > MAX_FILE:
                fh.close(); out.unlink()
                raise HTTPException(status_code=413, detail=f"{f.filename} pesa más de 40 MB")
            fh.write(chunk)
    thumb, w, h = None, None, None
    try:
        with Image.open(out) as im:
            im = ImageOps.exif_transpose(im)
            w, h = im.size
            im.thumbnail((THUMB, THUMB * 2))
            tp = d / f"{base}_m.webp"
            im.convert("RGB").save(tp, "WEBP", quality=82)
            thumb = _url(tp)
    except Exception:
        out.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail=f"No se pudo leer la imagen: {f.filename}")
    return {"url": _url(out), "thumb": thumb, "width": w, "height": h}


@router.post("/api/tableros/{tablero_id}/items")
async def add_items(tablero_id: str, request: Request, files: List[UploadFile] = File(...),
                    s: AsyncSession = Depends(get_session)):
    """Sumar imágenes: cualquiera que vea el tablero. Hasta 60 por vez."""
    who = _who(request)
    t = await _tablero(s, tablero_id, who)
    if len(files) > 60:
        raise HTTPException(status_code=400, detail="Hasta 60 imágenes por vez")
    top = (await s.execute(select(func.max(TableroItem.position)).where(TableroItem.tablero_id == t.id))).scalar_one() or 0
    for n, f in enumerate(files, start=1):
        saved = await _store(t.id, f)
        i = TableroItem(tablero_id=t.id, added_by=who["email"], position=top + n, **saved)
        i.id = f"ti_{uuid.uuid4().hex[:12]}"
        s.add(i)
    t.updated_at = func.now()
    await s.commit()
    await s.refresh(t)
    return await _full(s, t, who)


class ItemIn(BaseModel):
    what: Optional[str] = None
    source: Optional[str] = None
    link: Optional[str] = None
    license: Optional[str] = None
    why: Optional[str] = None


async def _owned_item(s: AsyncSession, item_id: str, who: dict):
    i = await s.get(TableroItem, item_id)
    if not i:
        raise HTTPException(status_code=404, detail="No existe esa imagen")
    t = await _tablero(s, i.tablero_id, who)
    return i, t


@router.patch("/api/tablero-items/{item_id}")
async def update_item(item_id: str, body: ItemIn, request: Request, s: AsyncSession = Depends(get_session)):
    """La ficha de una imagen: la edita cualquiera que vea el tablero."""
    who = _who(request)
    i, _ = await _owned_item(s, item_id, who)
    limits = {"what": 300, "source": 200, "link": 600, "license": 200, "why": 600}
    for k, n in limits.items():
        v = getattr(body, k)
        if v is not None:
            v = v.strip()[:n] or None
            if k == "link" and v and not v.startswith(("http://", "https://")):
                raise HTTPException(status_code=400, detail="El link tiene que empezar con http:// o https://")
            setattr(i, k, v)
    await s.commit()
    await s.refresh(i)
    return _item(i)


@router.delete("/api/tablero-items/{item_id}")
async def delete_item(item_id: str, request: Request, s: AsyncSession = Depends(get_session)):
    """Sacar una imagen: quien la sumó, el dueño del tablero o el admin."""
    who = _who(request)
    i, t = await _owned_item(s, item_id, who)
    if not (_can_edit(t, who) or i.added_by == who["email"]):
        raise HTTPException(status_code=403, detail="Sólo quien la sumó o el dueño del tablero")
    for u in {i.url, i.thumb}:
        if u and u.startswith("/static/tableros/"):
            (FILES_DIR / u[len("/static/tableros/"):]).unlink(missing_ok=True)
    await s.delete(i)
    await s.commit()
    return {"ok": True}
