"""
Referencias: lo que guardamos de afuera, con qué le miramos (openspec/changes/panel-y-cerebro 4.1.e)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Una referencia es un video o una imagen de otro: se guarda para estudiarla, nunca para publicarla. Sólo equipo.
Los archivos van al lado de las entregas (data/deliveries/referencias/<id>/), con las mismas portadas y copias livianas.
"""
import shutil
import uuid
from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from db import get_session
from db.models import BrandFormat, BrandReference
from routers.deliveries import FILES_DIR, _iso, _require_brand, _show, _store_items, _who
from services.roles import is_client

router = APIRouter(tags=["referencias"])


def _team(request: Request) -> None:
    if is_client(request):
        raise HTTPException(status_code=403, detail="No tenés acceso a esto.")


def _out(r: BrandReference, formats: dict) -> dict:
    return {"id": r.id, "brandId": r.brand_id, "what": r.what, "why": r.why, "source": r.source, "link": r.link,
            "item": _show(r.item), "formatId": r.format_id, "formatName": formats.get(r.format_id), "version": r.version,
            "archived": r.archived_at is not None, "updatedBy": r.updated_by, "createdAt": _iso(r.created_at)}


async def _formats(s: AsyncSession, brand_id: str) -> dict:
    """Los formatos en uso de la marca: {id: nombre}. Uno archivado no se ofrece ni se nombra."""
    rows = await s.execute(select(BrandFormat.id, BrandFormat.name).where(BrandFormat.brand_id == brand_id, BrandFormat.archived_at.is_(None)))
    return {i: n for i, n in rows}


class ReferenceSave(BaseModel):
    version: int
    what: Optional[str] = Field(default=None, max_length=160)
    why: Optional[str] = Field(default=None, max_length=600)
    source: Optional[str] = Field(default=None, max_length=120)
    link: Optional[str] = Field(default=None, max_length=1000)
    formatId: Optional[str] = None
    archived: Optional[bool] = None


def _fill(r: BrandReference, c: dict, formats: dict) -> None:
    """Sólo lo que vino; vacío lo borra, menos «qué le miramos»."""
    if "what" in c:
        if not (c["what"] or "").strip():
            raise HTTPException(status_code=400, detail="Falta decir qué le miramos.")
        r.what = c["what"].strip()
    if "link" in c:
        link = (c["link"] or "").strip()
        if link and not link.startswith("https://"):
            raise HTTPException(status_code=400, detail="El link tiene que empezar con https://.")
        r.link = link or None
    for k in ("why", "source"):
        if k in c:
            setattr(r, k, (c[k] or "").strip() or None)
    if "formatId" in c and (c["formatId"] or None) != r.format_id:
        if c["formatId"] and c["formatId"] not in formats:
            raise HTTPException(status_code=400, detail="Ese formato no es de esta marca.")
        r.format_id = c["formatId"] or None


@router.get("/api/brands/{brand_id}/referencias")
async def list_references(brand_id: str, request: Request, s: AsyncSession = Depends(get_session)):
    """Todas las de la marca, la más nueva primero (también las archivadas, marcadas)."""
    _team(request)
    _require_brand(brand_id)
    formats = await _formats(s, brand_id)
    rows = (await s.execute(select(BrandReference).where(BrandReference.brand_id == brand_id)
                            .order_by(BrandReference.created_at.desc()))).scalars()
    return [_out(r, formats) for r in rows]


@router.post("/api/brands/{brand_id}/referencias")
async def add_reference(brand_id: str, request: Request, files: List[UploadFile] = File(...), what: str = Form(..., max_length=160),
                        why: str = Form("", max_length=600), source: str = Form("", max_length=120), link: str = Form("", max_length=1000),
                        formatId: str = Form(""), s: AsyncSession = Depends(get_session)):
    _team(request)
    _require_brand(brand_id)
    if len(files) != 1:
        raise HTTPException(status_code=400, detail="Un archivo por referencia.")
    formats = await _formats(s, brand_id)
    r = BrandReference(id=f"rf_{uuid.uuid4().hex[:12]}", brand_id=brand_id, version=1, created_by=_who(request), updated_by=_who(request))
    _fill(r, {"what": what, "why": why, "source": source, "link": link, "formatId": formatId}, formats)
    folder = f"referencias/{r.id}"
    try:
        r.item = (await _store_items(folder, 1, files, []))[0]
        s.add(r)
        await s.commit()
    except Exception:
        shutil.rmtree(FILES_DIR / folder, ignore_errors=True)      # sin fila, el archivo no le sirve a nadie
        raise
    await s.refresh(r)
    return _out(r, formats)


@router.patch("/api/brands/{brand_id}/referencias/{ref_id}")
async def save_reference(brand_id: str, ref_id: str, req: ReferenceSave, request: Request, s: AsyncSession = Depends(get_session)):
    """Corrige la ficha, o la archiva (`archived`): archivar no borra."""
    _team(request)
    _require_brand(brand_id)
    r = (await s.execute(select(BrandReference).where(BrandReference.id == ref_id, BrandReference.brand_id == brand_id)
                         .with_for_update())).scalar_one_or_none()
    if not r:
        raise HTTPException(status_code=404, detail="No existe esa referencia.")
    if r.version != req.version:
        raise HTTPException(status_code=409, detail=f"{r.updated_by or 'Alguien'} cambió esta referencia mientras la editabas. Copiá lo tuyo y volvé a abrirla.")
    formats = await _formats(s, brand_id)
    _fill(r, req.model_dump(exclude_unset=True), formats)
    if req.archived is not None:
        r.archived_at = datetime.now(timezone.utc) if req.archived else None
    r.version += 1
    r.updated_by, r.updated_at = _who(request), datetime.now(timezone.utc)
    await s.commit()
    await s.refresh(r)
    return _out(r, formats)
