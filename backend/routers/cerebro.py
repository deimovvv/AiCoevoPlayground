"""
Cerebro de la marca, contexto y estrategia del mes (openspec/changes/panel-y-cerebro).

Sólo equipo: a un cliente lo frena `services/roles.py` (estas rutas no están en su lista) y `_team`.
"""
import re
import shutil
import uuid
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from db import get_session
from db.models import BrandContext, BrandIdea, BrandMonth, BrandPart, BrandPartVersion, Delivery
from routers.deliveries import FILES_DIR, IMAGE_EXT, _iso, _require_brand, _show, _store_items, _summary, _who
from services import brands, cerebro, llm_router
from services.brand_agent import _read_web
from services.roles import is_client

router = APIRouter(tags=["cerebro"])
MAX_AUDIO = 20 * 1024 * 1024


def _team(request: Request) -> None:
    if is_client(request):
        raise HTTPException(status_code=403, detail="No tenés acceso a esto.")


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _brand(brand_id: str) -> dict:
    _require_brand(brand_id)
    return brands.find_brand(brands.load_brands(), brand_id)


# ── Partes ──────────────────────────────────────────────────────────────────────

class ColorIn(BaseModel):
    hex: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")
    name: str = Field(max_length=60)


class SectionIn(BaseModel):
    title: str = Field(min_length=1, max_length=80)
    kind: str = Field(default="texto", pattern="^(texto|lista|colores)$")
    text: Optional[str] = Field(default=None, max_length=8000)
    items: Optional[List[str]] = None
    colors: Optional[List[ColorIn]] = None
    note: Optional[str] = Field(default=None, max_length=80)      # «Borrador», «Falta elegir»…


class PartIn(BaseModel):
    title: str = Field(min_length=1, max_length=80)
    hint: Optional[str] = Field(default=None, max_length=120)
    lead: Optional[str] = Field(default=None, max_length=2000)
    sections: List[SectionIn] = Field(default=[], max_length=30)


class PartSave(PartIn):
    version: int      # la que estaba mirando quien edita (0 si el cerebro todavía no se guardó)


def _content(p: PartIn) -> dict:
    sections = []
    for s in p.sections:
        d = {"title": s.title.strip(), "kind": s.kind}
        if s.kind == "lista":
            d["items"] = [i.strip() for i in s.items or [] if i.strip()]
        elif s.kind == "colores":
            d["colors"] = [c.model_dump() for c in s.colors or []]
        else:
            d["text"] = (s.text or "").strip()
        if (s.note or "").strip():
            d["note"] = s.note.strip()
        sections.append(d)
    return {"title": p.title.strip(), "hint": (p.hint or "").strip() or None, "lead": (p.lead or "").strip() or None, "sections": sections}


def _snapshot(p: BrandPart) -> dict:
    return {"title": p.title, "hint": p.hint, "lead": p.lead, "sections": p.sections}


def _part_out(p: BrandPart) -> dict:
    return {"key": p.key, **_snapshot(p), "hidden": p.hidden, "version": p.version, "approved": p.approved_at is not None,
            "approvedBy": p.approved_by, "updatedBy": p.updated_by, "updatedAt": _iso(p.updated_at)}


async def _rows(s: AsyncSession, brand_id: str) -> List[BrandPart]:
    return list((await s.execute(select(BrandPart).where(BrandPart.brand_id == brand_id)
                                 .order_by(BrandPart.position, BrandPart.title))).scalars())


def _add(s: AsyncSession, brand_id: str, key: str, content: dict, position: int, who: str) -> BrandPart:
    p = BrandPart(id=f"bp_{uuid.uuid4().hex[:12]}", brand_id=brand_id, key=key, position=position, hidden=False, version=1,
                  updated_by=who, updated_at=_now(), **content)
    s.add(p)
    return p


async def _ensure(s: AsyncSession, brand: dict, who: str) -> List[BrandPart]:
    """La primera edición guarda el cerebro propuesto entero. El candado evita que dos personas lo creen a la vez."""
    await s.execute(select(func.pg_advisory_xact_lock(func.hashtext(f"cerebro:{brand['id']}"))))
    rows = await _rows(s, brand["id"])
    if rows:
        return rows
    for i, c in enumerate(cerebro.proposed(brand)):
        p = _add(s, brand["id"], c.pop("key"), c, i, who)
        s.add(BrandPartVersion(part_id=p.id, version=1, content=_snapshot(p), author=who))
        rows.append(p)
        await s.flush()
    return rows


def _find(rows: List[BrandPart], key: str) -> BrandPart:
    p = next((r for r in rows if r.key == key), None)
    if not p:
        raise HTTPException(status_code=404, detail="No existe esa parte.")
    return p


def _write(s: AsyncSession, p: BrandPart, content: dict, who: str) -> None:
    """Guarda un cambio: sube la versión, deja registro y vuelve a «por aprobar»."""
    if content == _snapshot(p):
        return
    for k, v in content.items():
        setattr(p, k, v)
    p.version += 1
    p.updated_by, p.updated_at, p.approved_by, p.approved_at = who, _now(), None, None
    s.add(BrandPartVersion(part_id=p.id, version=p.version, content=content, author=who))


def _out(brand: dict, rows: List[BrandPart]) -> dict:
    parts = [_part_out(p) for p in rows] if rows else \
        [{**c, "hidden": False, "version": 0, "approved": False, "approvedBy": None, "updatedBy": None, "updatedAt": None}
         for c in cerebro.proposed(brand)]
    return {"saved": bool(rows), "parts": parts, "learned": [r["text"] for r in brand.get("learnedRules") or [] if r.get("text")]}


@router.get("/api/brands/{brand_id}/cerebro")
async def get_cerebro(brand_id: str, request: Request, s: AsyncSession = Depends(get_session)):
    _team(request)
    return _out(_brand(brand_id), await _rows(s, brand_id))


@router.put("/api/brands/{brand_id}/cerebro/partes/{key}")
async def save_part(brand_id: str, key: str, req: PartSave, request: Request, s: AsyncSession = Depends(get_session)):
    _team(request)
    b, who = _brand(brand_id), _who(request)
    rows = await _ensure(s, b, who)
    p = _find(rows, key)
    if p.version != max(req.version, 1):
        raise HTTPException(status_code=409, detail=f"{p.updated_by or 'Alguien'} cambió esta parte mientras la editabas. Copiá lo tuyo y volvé a abrirla.")
    _write(s, p, _content(req), who)
    await s.commit()
    return _out(b, rows)


@router.post("/api/brands/{brand_id}/cerebro/partes")
async def add_part(brand_id: str, req: PartIn, request: Request, s: AsyncSession = Depends(get_session)):
    """Una parte propia de esta marca (ej. «Talles y calce»)."""
    _team(request)
    b, who = _brand(brand_id), _who(request)
    rows = await _ensure(s, b, who)
    base, key, n = cerebro.slug(req.title), cerebro.slug(req.title), 2
    while key == cerebro.LEARNED or any(r.key == key for r in rows):
        key, n = f"{base}-{n}", n + 1
    p = _add(s, brand_id, key, _content(req), max((r.position for r in rows), default=-1) + 1, who)
    await s.flush()
    s.add(BrandPartVersion(part_id=p.id, version=1, content=_snapshot(p), author=who))
    await s.commit()
    return {**_out(b, rows + [p]), "added": key}


class OrderIn(BaseModel):
    keys: List[str]
    hidden: List[str] = []


@router.put("/api/brands/{brand_id}/cerebro/orden")
async def set_order(brand_id: str, req: OrderIn, request: Request, s: AsyncSession = Depends(get_session)):
    """Ordena las partes y oculta las que esta marca no usa. Ocultar no borra."""
    _team(request)
    b = _brand(brand_id)
    rows = await _ensure(s, b, _who(request))
    if sorted(req.keys) != sorted(r.key for r in rows):
        raise HTTPException(status_code=409, detail="Las partes cambiaron. Volvé a abrir Marca.")
    for r in rows:
        r.position, r.hidden = req.keys.index(r.key), r.key in req.hidden
    await s.commit()
    return _out(b, sorted(rows, key=lambda r: r.position))


class ApproveIn(BaseModel):
    approved: bool
    version: int


@router.post("/api/brands/{brand_id}/cerebro/partes/{key}/aprobar")
async def approve_part(brand_id: str, key: str, req: ApproveIn, request: Request, s: AsyncSession = Depends(get_session)):
    _team(request)
    b, who = _brand(brand_id), _who(request)
    rows = await _ensure(s, b, who)
    p = _find(rows, key)
    if p.version != max(req.version, 1):
        raise HTTPException(status_code=409, detail="Esta parte cambió. Leela de nuevo antes de aprobarla.")
    p.approved_by, p.approved_at = (who, _now()) if req.approved else (None, None)
    await s.commit()
    return _out(b, rows)


@router.get("/api/brands/{brand_id}/cerebro/partes/{key}/historial")
async def history(brand_id: str, key: str, request: Request, s: AsyncSession = Depends(get_session)):
    _team(request)
    _require_brand(brand_id)
    rows = await _rows(s, brand_id)
    if not rows:
        return []
    p = _find(rows, key)
    vs = (await s.execute(select(BrandPartVersion).where(BrandPartVersion.part_id == p.id)
                          .order_by(BrandPartVersion.version.desc()))).scalars()
    return [{"version": v.version, "author": v.author, "at": _iso(v.created_at), "content": v.content} for v in vs]


class RestoreIn(BaseModel):
    version: int


@router.post("/api/brands/{brand_id}/cerebro/partes/{key}/volver")
async def restore(brand_id: str, key: str, req: RestoreIn, request: Request, s: AsyncSession = Depends(get_session)):
    """Vuelve a una versión anterior, como versión nueva: no se pierde nada."""
    _team(request)
    b, who = _brand(brand_id), _who(request)
    rows = await _ensure(s, b, who)
    p = _find(rows, key)
    v = (await s.execute(select(BrandPartVersion).where(BrandPartVersion.part_id == p.id, BrandPartVersion.version == req.version))).scalar_one_or_none()
    if not v:
        raise HTTPException(status_code=404, detail="No existe esa versión.")
    _write(s, p, dict(v.content), who)
    await s.commit()
    return _out(b, rows)


# ── Contexto ────────────────────────────────────────────────────────────────────

class ContextIn(BaseModel):
    text: str = Field(default="", max_length=40000)
    link: Optional[str] = Field(default=None, max_length=1000)


def _context_out(c: BrandContext) -> dict:
    return {"id": c.id, "text": c.text, "link": c.link, "changes": c.changes, "author": c.author, "createdAt": _iso(c.created_at)}


@router.get("/api/brands/{brand_id}/contexto")
async def list_context(brand_id: str, request: Request, s: AsyncSession = Depends(get_session)):
    _team(request)
    _require_brand(brand_id)
    rows = (await s.execute(select(BrandContext).where(BrandContext.brand_id == brand_id)
                            .order_by(BrandContext.created_at.desc()).limit(30))).scalars()
    return [_context_out(c) for c in rows]


@router.post("/api/brands/{brand_id}/contexto")
async def give_context(brand_id: str, req: ContextIn, request: Request, s: AsyncSession = Depends(get_session)):
    _team(request)
    b = _brand(brand_id)
    text, link = req.text.strip(), (req.link or "").strip()
    if link and not re.match(r"^https://\S+$", link):
        raise HTTPException(status_code=400, detail="El link tiene que empezar con https://.")
    if not text and not link:
        raise HTTPException(status_code=400, detail="Escribí algo o dejá un link.")
    material = text
    if link:
        try:
            web = (await _read_web(link) or "").strip()
        except Exception:
            web = ""
        if not web:
            raise HTTPException(status_code=400, detail="No pude leer ese link. Copiá el texto y pegalo acá.")
        material = f"{text}\n\nDe {link}:\n{web}".strip()
    parts = _out(b, await _rows(s, brand_id))["parts"]
    try:
        changes = await cerebro.propose_changes(b.get("name") or brand_id, parts, material)
    except Exception:
        raise HTTPException(status_code=502, detail="No pude leerlo ahora. Tu texto sigue acá: probá de nuevo en un rato.")
    c = BrandContext(brand_id=brand_id, text=text, link=link or None, changes=changes, author=_who(request))
    s.add(c)
    await s.commit()
    await s.refresh(c)
    return _context_out(c)


@router.post("/api/brands/{brand_id}/contexto/audio")
async def context_audio(brand_id: str, request: Request, audio: UploadFile = File(...)):
    """Pasa una nota de voz a texto. No guarda el audio: la persona lee el texto antes de mandarlo."""
    _team(request)
    _require_brand(brand_id)
    data = await audio.read(MAX_AUDIO + 1)
    if not data or len(data) > MAX_AUDIO:
        raise HTTPException(status_code=400, detail="El audio está vacío o pesa más de 20 MB.")
    try:
        text = await llm_router.call_audio("Transcribí este audio en español, tal cual, con puntuación. Devolvé sólo la transcripción.",
                                           data, (audio.content_type or "audio/webm").split(";")[0], max_tokens=8000, timeout=120)
    except Exception:
        raise HTTPException(status_code=502, detail="No pude transcribirlo. Probá de nuevo o escribilo.")
    return {"text": text.strip()}


class DecideIn(BaseModel):
    index: int = Field(ge=0)
    ok: bool


@router.post("/api/brands/{brand_id}/contexto/{context_id}/decidir")
async def decide(brand_id: str, context_id: str, req: DecideIn, request: Request, s: AsyncSession = Depends(get_session)):
    """Una persona guarda o descarta un cambio propuesto. Nada entra a la marca sin esto."""
    _team(request)
    b, who = _brand(brand_id), _who(request)
    c = (await s.execute(select(BrandContext).where(BrandContext.id == context_id, BrandContext.brand_id == brand_id)
                         .with_for_update())).scalar_one_or_none()
    if not c or req.index >= len(c.changes):
        raise HTTPException(status_code=404, detail="No existe ese cambio.")
    changes = [dict(x) for x in c.changes]
    ch = changes[req.index]
    if ch["state"] != "pendiente":
        raise HTTPException(status_code=409, detail="Ese cambio ya se resolvió.")
    if req.ok:
        p = _find(await _ensure(s, b, who), ch["part"])
        try:
            sections, lead = cerebro.apply_change(p.sections, p.lead, ch)
        except ValueError as e:
            raise HTTPException(status_code=409, detail=str(e))
        _write(s, p, {**_snapshot(p), "sections": sections, "lead": lead}, who)
    ch["state"] = "guardado" if req.ok else "no"
    c.changes = changes
    await s.commit()
    return _context_out(c)


# ── Estrategia del mes ──────────────────────────────────────────────────────────

MONTH = r"^\d{4}-(0[1-9]|1[0-2])$"


def _bounds(month: str):
    if not re.match(MONTH, month):
        raise HTTPException(status_code=400, detail="El mes va como 2027-01.")
    y, m = int(month[:4]), int(month[5:])
    return date(y, m, 1), date(y + (m == 12), m % 12 + 1, 1)


def _idea_out(i: BrandIdea, d: Optional[Delivery]) -> dict:
    return {"id": i.id, "day": i.day.isoformat(), "title": i.title, "kind": i.kind, "goal": i.goal, "pillar": i.pillar, "owner": i.owner,
            "nextStep": i.next_step, "notes": i.notes, "image": _show(i.image) if i.image else None, "delivery": _summary(d, 0) if d else None}


async def _strategy(s: AsyncSession, brand: dict, month: str) -> dict:
    start, end = _bounds(month)
    bid = brand["id"]
    m = (await s.execute(select(BrandMonth).where(BrandMonth.brand_id == bid, BrandMonth.month == month))).scalar_one_or_none()
    rows = (await s.execute(select(BrandIdea, Delivery).outerjoin(Delivery, BrandIdea.delivery_id == Delivery.id)
                            .where(BrandIdea.brand_id == bid, BrandIdea.archived_at.is_(None), BrandIdea.day >= start, BrandIdea.day < end)
                            .order_by(BrandIdea.day, BrandIdea.created_at))).all()
    st = brand.get("strategy") or {}
    return {"month": month, "focus": m.focus if m else None, "themes": m.themes if m else {}, "closing": m.closing if m else None,
            "pillars": [{"name": a["name"], "purpose": a.get("purpose"), "examples": a.get("examples") or []} for a in st.get("angles") or []],
            "ahead": [{"when": c["when"], "what": c["what"]} for c in st.get("calendar") or [] if c.get("when", "") > month],
            "ideas": [_idea_out(i, d) for i, d in rows]}


@router.get("/api/brands/{brand_id}/estrategia/{month}")
async def get_strategy(brand_id: str, month: str, request: Request, s: AsyncSession = Depends(get_session)):
    _team(request)
    return await _strategy(s, _brand(brand_id), month)


class MonthIn(BaseModel):
    focus: Optional[str] = Field(default=None, max_length=2000)
    themes: Optional[Dict[str, str]] = None
    closing: Optional[str] = Field(default=None, max_length=4000)


@router.patch("/api/brands/{brand_id}/estrategia/{month}")
async def save_month(brand_id: str, month: str, req: MonthIn, request: Request, s: AsyncSession = Depends(get_session)):
    _team(request)
    b = _brand(brand_id)
    _bounds(month)
    await s.execute(select(func.pg_advisory_xact_lock(func.hashtext(f"mes:{brand_id}:{month}"))))
    m = (await s.execute(select(BrandMonth).where(BrandMonth.brand_id == brand_id, BrandMonth.month == month))).scalar_one_or_none()
    if not m:
        m = BrandMonth(brand_id=brand_id, month=month, themes={})
        s.add(m)
    given = req.model_fields_set
    if "focus" in given:
        m.focus = (req.focus or "").strip() or None
    if "closing" in given:
        m.closing = (req.closing or "").strip() or None
    if req.themes is not None:      # se mezclan: dos personas pueden editar semanas distintas
        merged = {**m.themes, **{k: v.strip()[:120] for k, v in req.themes.items() if re.match(r"^\d{4}-\d{2}-\d{2}$", k)}}
        m.themes = {k: v for k, v in merged.items() if v}
    m.updated_by = _who(request)
    await s.commit()
    return await _strategy(s, b, month)


class PillarIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    purpose: Optional[str] = Field(default=None, max_length=1000)
    examples: List[str] = []


class PillarsIn(BaseModel):
    pillars: List[PillarIn] = Field(max_length=12)


@router.put("/api/brands/{brand_id}/estrategia/{month}/pilares")
async def save_pillars(brand_id: str, month: str, req: PillarsIn, request: Request, s: AsyncSession = Depends(get_session)):
    """Los pilares son los ángulos que ya leen las skills (`strategy.angles`). Lo demás de la estrategia no se toca."""
    _team(request)
    _bounds(month)
    names = [p.name.strip() for p in req.pillars]
    if len(set(names)) != len(names) or "" in names:
        raise HTTPException(status_code=400, detail="Cada pilar necesita un nombre distinto.")
    all_b = brands.load_brands()
    b = brands.find_brand(all_b, brand_id)
    if not b:
        raise HTTPException(status_code=404, detail="No existe esa marca")
    b["strategy"] = {**(b.get("strategy") or {}), "updatedAt": _now().isoformat(),
                     "angles": [{k: v for k, v in {"name": p.name.strip(), "purpose": (p.purpose or "").strip(),
                                                   "examples": [e.strip() for e in p.examples if e.strip()]}.items() if v} for p in req.pillars]}
    brands.save_brands(all_b)
    return await _strategy(s, b, month)


class IdeaIn(BaseModel):
    title: Optional[str] = Field(default=None, max_length=200)
    day: Optional[date] = None
    kind: Optional[str] = Field(default=None, max_length=40)
    goal: Optional[str] = Field(default=None, max_length=40)
    pillar: Optional[str] = Field(default=None, max_length=120)
    owner: Optional[str] = Field(default=None, max_length=120)
    nextStep: Optional[str] = Field(default=None, max_length=200)
    notes: Optional[str] = Field(default=None, max_length=8000)
    deliveryId: Optional[str] = None


async def _fill(s: AsyncSession, i: BrandIdea, req: IdeaIn) -> None:
    given = req.model_fields_set
    if "title" in given:
        if not (req.title or "").strip():
            raise HTTPException(status_code=400, detail="La idea necesita un título.")
        i.title = req.title.strip()
    if "day" in given:
        if not req.day:
            raise HTTPException(status_code=400, detail="La idea necesita un día.")
        i.day = req.day
    for src, dst in (("kind", "kind"), ("goal", "goal"), ("pillar", "pillar"), ("owner", "owner"), ("nextStep", "next_step"), ("notes", "notes")):
        if src in given:
            setattr(i, dst, (getattr(req, src) or "").strip() or None)
    if "deliveryId" in given:
        if req.deliveryId:
            d = await s.get(Delivery, req.deliveryId)
            if not d or d.brand_id != i.brand_id:
                raise HTTPException(status_code=400, detail="Esa entrega no es de esta marca.")
        i.delivery_id = req.deliveryId or None


@router.post("/api/brands/{brand_id}/ideas")
async def add_idea(brand_id: str, req: IdeaIn, request: Request, s: AsyncSession = Depends(get_session)):
    _team(request)
    _require_brand(brand_id)
    if not (req.title or "").strip() or not req.day:
        raise HTTPException(status_code=400, detail="La idea necesita un título y un día.")
    i = BrandIdea(id=f"bi_{uuid.uuid4().hex[:12]}", brand_id=brand_id, created_by=_who(request))
    await _fill(s, i, req)
    s.add(i)
    await s.commit()
    return _idea_out(i, await s.get(Delivery, i.delivery_id) if i.delivery_id else None)


async def _idea(s: AsyncSession, brand_id: str, idea_id: str) -> BrandIdea:
    i = await s.get(BrandIdea, idea_id)
    if not i or i.brand_id != brand_id:
        raise HTTPException(status_code=404, detail="No existe esa idea.")
    return i


@router.patch("/api/brands/{brand_id}/ideas/{idea_id}")
async def update_idea(brand_id: str, idea_id: str, req: IdeaIn, request: Request, s: AsyncSession = Depends(get_session)):
    _team(request)
    i = await _idea(s, brand_id, idea_id)
    await _fill(s, i, req)
    await s.commit()
    return _idea_out(i, await s.get(Delivery, i.delivery_id) if i.delivery_id else None)


@router.put("/api/brands/{brand_id}/ideas/{idea_id}/imagen")
async def set_idea_image(brand_id: str, idea_id: str, request: Request, file: UploadFile = File(...), s: AsyncSession = Depends(get_session)):
    """Cómo se imagina la idea: un cuadro del storyboard, una referencia, una foto. Una sola; la nueva reemplaza a la anterior."""
    _team(request)
    i = await _idea(s, brand_id, idea_id)
    if Path(file.filename or "").suffix.lower() not in IMAGE_EXT:
        raise HTTPException(status_code=400, detail="Tiene que ser una imagen. El video va en Entregas.")
    path, old = f"ideas/{i.id}/{uuid.uuid4().hex[:6]}", i.image
    try:
        i.image = (await _store_items(path, 1, [file], []))[0]
        await s.commit()
    except Exception:
        shutil.rmtree(FILES_DIR / path, ignore_errors=True)
        raise
    _drop_image(old)
    return _idea_out(i, await s.get(Delivery, i.delivery_id) if i.delivery_id else None)


@router.delete("/api/brands/{brand_id}/ideas/{idea_id}/imagen")
async def drop_idea_image(brand_id: str, idea_id: str, request: Request, s: AsyncSession = Depends(get_session)):
    _team(request)
    i = await _idea(s, brand_id, idea_id)
    old, i.image = i.image, None
    await s.commit()
    _drop_image(old)
    return _idea_out(i, await s.get(Delivery, i.delivery_id) if i.delivery_id else None)


def _drop_image(item: Optional[dict]) -> None:
    if item:
        f = FILES_DIR / item["url"].split("/static/deliveries/", 1)[1]
        shutil.rmtree(f.parent.parent, ignore_errors=True)      # ideas/<idea>/<carga>/r1/archivo


@router.post("/api/brands/{brand_id}/ideas/{idea_id}/archivar")
async def archive_idea(brand_id: str, idea_id: str, request: Request, archived: bool = True, s: AsyncSession = Depends(get_session)):
    _team(request)
    i = await _idea(s, brand_id, idea_id)
    i.archived_at = _now() if archived else None
    await s.commit()
    return {"ok": True}
