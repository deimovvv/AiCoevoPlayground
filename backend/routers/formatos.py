"""
Formatos: la memoria visual de una marca (openspec/changes/panel-y-cerebro 4.1)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Cada formato es una forma de pieza que funcionó: su ejemplo, para qué sirve, qué hace falta y cómo se hace. Studio los
guarda y los muestra; la pieza la hace Claude, que los lee por el conector (`ver_formatos`).

Sólo equipo. Los ejemplos se guardan al lado de las entregas (data/deliveries/formatos/<id>/): así usan las mismas
portadas y copias livianas. Lo que sale de una entrega o de otra marca se copia: borrar el original no lo rompe.
"""
import os
import shutil
import uuid
from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from db import get_session
from db.models import BrandFormat, Delivery
from routers.deliveries import FILES_DIR, _iso, _require_brand, _show, _store_items, _summary, _who
from services import brands
from services.roles import is_client

router = APIRouter(tags=["formatos"])
MAX_EXAMPLES = 12
STATIC = "/static/deliveries/"


def _team(request: Request) -> None:
    if is_client(request):
        raise HTTPException(status_code=403, detail="No tenés acceso a esto.")


def _folder(fmt_id: str) -> str:
    return f"formatos/{fmt_id}"


def _copy_examples(items: list, fmt_id: str) -> list:
    """Los mismos archivos, con vida propia en la carpeta del formato (enlace duro: no ocupa el doble)."""
    out = []
    for it in items:
        src = FILES_DIR / it["url"].split(STATIC, 1)[-1]
        if not src.is_file():
            continue
        dst = FILES_DIR / _folder(fmt_id) / "r1" / f"{uuid.uuid4().hex[:6]}_{src.name}"
        dst.parent.mkdir(parents=True, exist_ok=True)
        # El video que el navegador no reproduce viaja con su copia para ver.
        for a, b in ((src, dst), (src.with_name(src.stem + ".preview.mp4"), dst.with_name(dst.stem + ".preview.mp4"))):
            if a.is_file():
                try:
                    os.link(a, b)
                except OSError:
                    shutil.copy2(a, b)
        out.append({"id": uuid.uuid4().hex[:8], "url": STATIC + dst.relative_to(FILES_DIR).as_posix(),
                    "kind": it.get("kind") or "image", "label": it.get("label")})
    return out


def _out(f: BrandFormat, pieces: list, brand_name: Optional[str] = None) -> dict:
    return {"id": f.id, "brandId": f.brand_id, "brandName": brand_name, "name": f.name, "purpose": f.purpose, "needs": f.needs or [],
            "recipe": f.recipe, "link": f.link, "examples": [_show(e) for e in f.examples or []], "shared": f.shared,
            "version": f.version, "archived": f.archived_at is not None, "updatedBy": f.updated_by, "updatedAt": _iso(f.updated_at),
            "pieces": [{**_summary(d, 0, {}), "results": d.results} for d in pieces]}


async def _one(s: AsyncSession, f: BrandFormat) -> dict:
    rows = (await s.execute(select(Delivery).where(Delivery.format_id == f.id).order_by(Delivery.created_at.desc()))).scalars()
    return _out(f, list(rows))


async def _find(s: AsyncSession, brand_id: str, fmt_id: str, lock: bool = False) -> BrandFormat:
    _require_brand(brand_id)
    q = select(BrandFormat).where(BrandFormat.id == fmt_id, BrandFormat.brand_id == brand_id)
    f = (await s.execute(q.with_for_update() if lock else q)).scalar_one_or_none()
    if not f:
        raise HTTPException(status_code=404, detail="No existe ese formato.")
    return f


def _touch(f: BrandFormat, request: Request) -> None:
    f.version += 1
    f.updated_by, f.updated_at = _who(request), datetime.now(timezone.utc)


@router.get("/api/brands/{brand_id}/formatos")
async def list_formats(brand_id: str, request: Request, s: AsyncSession = Depends(get_session)):
    """`own`: los de la marca (también los archivados, marcados). `others`: los que otra marca dejó a la vista de todas."""
    _team(request)
    _require_brand(brand_id)
    rows = list((await s.execute(select(BrandFormat).where(
        (BrandFormat.brand_id == brand_id) | (BrandFormat.shared.is_(True) & BrandFormat.archived_at.is_(None)))
        .order_by(BrandFormat.created_at))).scalars())
    own = [f for f in rows if f.brand_id == brand_id]
    made: dict = {}
    if own:
        for d in (await s.execute(select(Delivery).where(Delivery.format_id.in_([f.id for f in own]))
                                  .order_by(Delivery.created_at.desc()))).scalars():
            made.setdefault(d.format_id, []).append(d)
    names = {b["id"]: b.get("name") for b in brands.load_brands()}
    return {"own": [_out(f, made.get(f.id, [])) for f in own],
            "others": [_out(f, [], names.get(f.brand_id) or f.brand_id) for f in rows if f.brand_id != brand_id]}


class FormatIn(BaseModel):
    name: Optional[str] = Field(default=None, max_length=80)
    purpose: Optional[str] = Field(default=None, max_length=400)
    needs: Optional[List[str]] = Field(default=None, max_length=20)
    recipe: Optional[str] = Field(default=None, max_length=8000)
    link: Optional[str] = Field(default=None, max_length=1000)
    shared: Optional[bool] = None


class FormatNew(FormatIn):
    deliveryId: Optional[str] = None      # sale de esta pieza: trae sus láminas y queda como hecha con él


class FormatSave(FormatIn):
    version: int
    examples: Optional[List[str]] = None  # ids que quedan, en orden


def _fill(f: BrandFormat, req: FormatIn) -> None:
    given = req.model_fields_set
    if "name" in given:
        if not (req.name or "").strip():
            raise HTTPException(status_code=400, detail="El formato necesita un nombre.")
        f.name = req.name.strip()
    if "link" in given:
        link = (req.link or "").strip()
        if link and not link.startswith("https://"):
            raise HTTPException(status_code=400, detail="El link tiene que empezar con https://.")
        f.link = link or None
    if "purpose" in given:
        f.purpose = (req.purpose or "").strip() or None
    if "recipe" in given:
        f.recipe = (req.recipe or "").strip() or None
    if "needs" in given:
        f.needs = [n.strip()[:200] for n in req.needs or [] if n.strip()]
    if req.shared is not None:
        f.shared = req.shared


@router.post("/api/brands/{brand_id}/formatos")
async def add_format(brand_id: str, req: FormatNew, request: Request, s: AsyncSession = Depends(get_session)):
    _team(request)
    _require_brand(brand_id)
    if not (req.name or "").strip():
        raise HTTPException(status_code=400, detail="El formato necesita un nombre.")
    f = BrandFormat(id=f"bf_{uuid.uuid4().hex[:12]}", brand_id=brand_id, needs=[], examples=[], shared=False, version=1,
                    created_by=_who(request), updated_by=_who(request))
    _fill(f, req)
    d = None
    if req.deliveryId:
        d = await s.get(Delivery, req.deliveryId)
        if not d or d.brand_id != brand_id:
            raise HTTPException(status_code=400, detail="Esa entrega no es de esta marca.")
        f.examples = _copy_examples([i for i in d.items or [] if not i.get("rejected")][:MAX_EXAMPLES], f.id)
    s.add(f)
    await s.flush()
    if d:
        d.format_id = f.id
    await s.commit()
    await s.refresh(f)
    return await _one(s, f)


@router.patch("/api/brands/{brand_id}/formatos/{fmt_id}")
async def save_format(brand_id: str, fmt_id: str, req: FormatSave, request: Request, s: AsyncSession = Depends(get_session)):
    _team(request)
    f = await _find(s, brand_id, fmt_id, lock=True)
    if f.version != req.version:
        raise HTTPException(status_code=409, detail=f"{f.updated_by or 'Alguien'} cambió este formato mientras lo editabas. Copiá lo tuyo y volvé a abrirlo.")
    _fill(f, req)
    if req.examples is not None:
        by_id = {e["id"]: e for e in f.examples or []}
        f.examples = [by_id[i] for i in dict.fromkeys(req.examples) if i in by_id]      # el archivo queda en disco
    _touch(f, request)
    await s.commit()
    await s.refresh(f)
    return await _one(s, f)


@router.post("/api/brands/{brand_id}/formatos/{fmt_id}/ejemplos")
async def add_examples(brand_id: str, fmt_id: str, request: Request, files: List[UploadFile] = File(...),
                       s: AsyncSession = Depends(get_session)):
    _team(request)
    f = await _find(s, brand_id, fmt_id)
    if len(f.examples or []) + len(files) > MAX_EXAMPLES:
        raise HTTPException(status_code=400, detail=f"Hasta {MAX_EXAMPLES} ejemplos por formato.")
    items = await _store_items(_folder(f.id), 1, files, [])
    f = await _find(s, brand_id, fmt_id, lock=True)      # subir tarda: se suma a lo que haya ahora
    await s.refresh(f)
    f.examples = [*(f.examples or []), *items]
    _touch(f, request)
    await s.commit()
    await s.refresh(f)
    return await _one(s, f)


@router.post("/api/brands/{brand_id}/formatos/{fmt_id}/archivar")
async def archive_format(brand_id: str, fmt_id: str, request: Request, archived: bool = True, s: AsyncSession = Depends(get_session)):
    """Archivar no borra: se puede volver a usar."""
    _team(request)
    f = await _find(s, brand_id, fmt_id, lock=True)
    f.archived_at = datetime.now(timezone.utc) if archived else None
    _touch(f, request)
    await s.commit()
    await s.refresh(f)
    return await _one(s, f)


@router.post("/api/brands/{brand_id}/formatos/copiar/{fmt_id}")
async def copy_format(brand_id: str, fmt_id: str, request: Request, s: AsyncSession = Depends(get_session)):
    """Trae a esta marca un formato que otra dejó a la vista. Desde ahí es suyo."""
    _team(request)
    _require_brand(brand_id)
    src = await s.get(BrandFormat, fmt_id)
    if not src or not src.shared or src.archived_at:
        raise HTTPException(status_code=404, detail="Ese formato ya no está a la vista de todas las marcas.")
    f = BrandFormat(id=f"bf_{uuid.uuid4().hex[:12]}", brand_id=brand_id, name=src.name, purpose=src.purpose, needs=list(src.needs or []),
                    recipe=src.recipe, link=src.link, shared=False, version=1, created_by=_who(request), updated_by=_who(request))
    f.examples = _copy_examples(src.examples or [], f.id)
    s.add(f)
    await s.commit()
    await s.refresh(f)
    return await _one(s, f)


class PieceIn(BaseModel):
    formatId: Optional[str] = None


@router.put("/api/deliveries/{delivery_id}/formato")
async def set_piece_format(delivery_id: str, req: PieceIn, request: Request, s: AsyncSession = Depends(get_session)):
    """Con qué formato se hizo una entrega. Vacío lo saca."""
    _team(request)
    d = await s.get(Delivery, delivery_id)
    if not d:
        raise HTTPException(status_code=404, detail="No existe esa entrega")
    if req.formatId:
        await _find(s, d.brand_id, req.formatId)
    d.format_id = req.formatId or None
    await s.commit()
    return {"formatId": d.format_id}
