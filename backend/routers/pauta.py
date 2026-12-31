"""
Pauta: las pruebas de anuncios de una marca y cómo le va a cada pieza (openspec/changes/brand-integrations §6)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Una prueba tiene presupuesto, días y una meta de llamadas. Cada anuncio sale de una entrega aprobada y lleva un
código que también va en el nombre del anuncio y en el mensaje de WhatsApp: así se sabe qué pieza trajo a quién.

Los números entran a mano o desde Claude, que los lee con el conector de Meta (MCP `cargar_anuncio`). Studio no
habla con Meta: crear, prender y pausar anuncios lo hace una persona en el Administrador.

Sólo equipo: a un cliente lo frena `services/roles.py` (estas rutas no están en su lista).
"""
import re
from datetime import date, datetime, timedelta, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from db import get_session
from db.models import Ad, AdTest, Delivery
from routers.deliveries import _iso, _require_brand, _summary, _who
from services import brands
from services.roles import is_client

router = APIRouter(tags=["pauta"])

CHANNELS = {"meta", "chatgpt", "linkedin", "otro"}
STATES = {"por_cargar", "activo", "pausado"}
DIVERSITY = {"alta", "media", "baja"}
LEARNING = {"aprendiendo", "lista", "limitada"}
HANDS_OFF_DAYS = 7      # la primera semana se mira y no se toca
STALE_DAYS = 3          # números más viejos que esto, con la prueba andando: pedir que se actualicen
ARG = timezone(timedelta(hours=-3))
METRICS = ("spend", "reach", "frequency", "conversations", "fatigued", "qualified", "calls")


def _team(request: Request) -> None:
    if is_client(request):
        raise HTTPException(status_code=403, detail="No tenés acceso a esto.")


def _today() -> date:
    return datetime.now(ARG).date()


def _sum(ads: List[Ad], key: str):
    """Suma lo que tiene dato. Si ningún anuncio lo tiene, None: «sin dato» no es cero."""
    vals = [getattr(a, key) for a in ads if getattr(a, key) is not None]
    return round(sum(vals), 2) if vals else None


def _missing(ads: List[Ad], key: str) -> bool:
    """¿Hay algún anuncio que ya gastó y no tiene ese dato? Entonces el total es parcial y no se saca un costo."""
    return any(a.spend and getattr(a, key) is None for a in ads)


def _cost(spend: Optional[float], n: Optional[int]) -> Optional[float]:
    return round(spend / n, 2) if spend is not None and n else None


def verdict(t: AdTest, calls: Optional[int], today: date, partial: bool = False) -> dict:
    """En qué está la prueba, según su propio plan. Es una lectura: decide una persona."""
    if t.decision:
        return {"stage": "cerrada", "day": None, "decideOn": None}
    if not t.starts_on:
        return {"stage": "sin_empezar", "day": None, "decideOn": None}
    day = (today - t.starts_on).days + 1
    decide = t.starts_on + timedelta(days=t.days)
    out = {"day": max(day, 0), "decideOn": decide.isoformat(),
           "handsOffUntil": (t.starts_on + timedelta(days=HANDS_OFF_DAYS)).isoformat()}
    if day < 1:
        stage = "sin_empezar"
    elif day <= min(HANDS_OFF_DAYS, t.days):
        stage = "mirar"
    elif day <= t.days:
        stage = "en_curso"
    elif calls is not None and calls >= t.goal_calls:
        stage = "seguir"
    elif calls is None or partial:
        stage = "faltan_llamadas"
    else:
        stage = "cambiar" if calls else "frenar"
    return {**out, "stage": stage}


def _ad(a: Ad, d: Optional[Delivery] = None) -> dict:
    cover = _summary(d, 0, {})["cover"] if d else None
    return {
        "id": a.id, "testId": a.test_id, "code": a.code, "metaAdId": a.meta_ad_id, "state": a.state,
        "deliveryId": a.delivery_id, "title": d.title if d else None, "kind": d.kind if d else None, "cover": cover,
        "metaName": f"{a.code} · {a.delivery_id}" if a.delivery_id else a.code,
        **{k: getattr(a, k) for k in METRICS},
        "costPerConversation": _cost(a.spend, a.conversations), "costPerCall": _cost(a.spend, a.calls),
        "measuredAt": _iso(a.measured_at), "measuredBy": a.measured_by,
    }


def _todo(t: AdTest, ads: List[Ad], v: dict, today: date) -> List[dict]:
    """Lo que hay que hacer ahora. Vacío = no se muestra nada."""
    if v["stage"] == "cerrada":
        return []
    out = []
    if not ads:
        return [{"kind": "piezas", "text": "Elegí las piezas aprobadas que van a la pauta."}]
    running = v["stage"] != "sin_empezar"
    if len(ads) == 1:
        out.append({"kind": "concepto", "text": "Hay una sola pieza. Con otra bien distinta, Meta tiene de dónde elegir."})
    if t.diversity == "baja":
        out.append({"kind": "variedad", "text": "Meta ve las piezas casi iguales. Conviene sumar otra idea, no otro corte."})
    tired = [a.code for a in ads if a.fatigued and a.state == "activo"]
    if tired:
        out.append({"kind": "desgaste", "text": f"{', '.join(tired)} ya se cansó: prepará un reemplazo."
                    if len(tired) == 1 else f"{', '.join(tired)} ya se cansaron: prepará reemplazos."})
    if running:
        waiting = [a.code for a in ads if a.state == "por_cargar"]
        if waiting:
            out.append({"kind": "cargar", "text": f"Falta cargar en Meta: {', '.join(waiting)}."})
        live = [a for a in ads if a.state == "activo"]
        old = [a for a in live if not a.measured_at or (today - a.measured_at.astimezone(ARG).date()).days > STALE_DAYS]
        if old and v["day"] > 1:
            out.append({"kind": "numeros", "text": "Pedile a Claude «actualizá la pauta»: " +
                        ("hay números de hace más de tres días." if any(a.measured_at for a in old) else "todavía no hay números.")})
        blind = [a.code for a in ads if a.conversations and (a.qualified is None or a.calls is None)]
        if blind:
            out.append({"kind": "llamadas", "text": f"{', '.join(blind)}: anotá cuántas consultas califican y cuántas llamadas hubo."})
    return out


def _test(t: AdTest, ads: List[Ad], deliveries: dict, today: date) -> dict:
    spend, conv, qual, calls = (_sum(ads, k) for k in ("spend", "conversations", "qualified", "calls"))
    v = verdict(t, calls, today, _missing(ads, "calls"))
    cost = {k: None if _missing(ads, k) else _cost(spend, n) for k, n in (("conversations", conv), ("qualified", qual), ("calls", calls))}
    measured = [a.measured_at for a in ads if a.measured_at]
    # Primero lo que trajo llamadas, después consultas que califican, después conversaciones. Nunca por clics ni alcance.
    ads = sorted(ads, key=lambda a: (-(a.calls or 0), -(a.qualified or 0), -(a.conversations or 0), a.code))
    return {
        "id": t.id, "brandId": t.brand_id, "name": t.name, "channel": t.channel, "dailyUsd": t.daily_usd, "days": t.days,
        "budgetUsd": round(t.daily_usd * t.days, 2), "goalCalls": t.goal_calls,
        "startsOn": t.starts_on.isoformat() if t.starts_on else None,
        "diversity": t.diversity, "learning": t.learning, "decision": t.decision, "accountId": t.account_id,
        "verdict": v, "todo": _todo(t, ads, v, today),
        "totals": {"spend": spend, "conversations": conv, "qualified": qual, "calls": calls,
                   "costPerConversation": cost["conversations"], "costPerQualified": cost["qualified"], "costPerCall": cost["calls"],
                   "partial": [k for k in ("conversations", "qualified", "calls") if _missing(ads, k)]},
        "measuredAt": _iso(max(measured)) if measured else None,
        "ads": [_ad(a, deliveries.get(a.delivery_id)) for a in ads],
    }


async def _load(s: AsyncSession, tests: List[AdTest]) -> List[dict]:
    if not tests:
        return []
    ads = (await s.execute(select(Ad).where(Ad.test_id.in_([t.id for t in tests])))).scalars().all()
    ids = [a.delivery_id for a in ads if a.delivery_id]
    ds = {d.id: d for d in (await s.execute(select(Delivery).where(Delivery.id.in_(ids)))).scalars()} if ids else {}
    today = _today()
    return [_test(t, [a for a in ads if a.test_id == t.id], ds, today) for t in tests]


async def ads_of_delivery(s: AsyncSession, delivery_id: str) -> List[dict]:
    """Los anuncios que salieron de una entrega, con el nombre de su prueba (para la pantalla de Entregas)."""
    rows = (await s.execute(select(Ad, AdTest.name).join(AdTest, AdTest.id == Ad.test_id)
                            .where(Ad.delivery_id == delivery_id).order_by(Ad.created_at))).all()
    return [{**_ad(a), "testName": name} for a, name in rows]


# ── Leer ────────────────────────────────────────────────────────────────────

@router.get("/api/brands/{brand_id}/pauta")
async def brand_ads(brand_id: str, request: Request, s: AsyncSession = Depends(get_session)):
    """Las pruebas de la marca (la abierta primero) y las entregas aprobadas que se pueden pautar."""
    _team(request)
    _require_brand(brand_id)
    tests = (await s.execute(select(AdTest).where(AdTest.brand_id == brand_id).order_by(AdTest.created_at.desc()))).scalars().all()
    tests = sorted(tests, key=lambda t: t.decision is not None)
    ready = (await s.execute(select(Delivery).where(Delivery.brand_id == brand_id, Delivery.status == "aprobada")
                             .order_by(Delivery.approved_at.desc()))).scalars().all()
    return {"tests": await _load(s, tests),
            "approved": [{"id": d.id, "title": d.title, "kind": d.kind, "cover": _summary(d, 0, {})["cover"]} for d in ready]}


@router.get("/api/pauta")
async def all_ads(request: Request, s: AsyncSession = Depends(get_session)):
    """La pauta de todas las marcas: sus pruebas abiertas (primero las que piden una decisión) y qué marcas no tienen."""
    _team(request)
    names = {b["id"]: b.get("name") or b["id"] for b in brands.load_brands() if b["id"] != "__sandbox__"}
    tests = (await s.execute(select(AdTest).where(AdTest.brand_id.in_(list(names)), AdTest.decision.is_(None))
                             .order_by(AdTest.created_at))).scalars().all()
    order = {k: i for i, k in enumerate(("frenar", "cambiar", "faltan_llamadas", "seguir", "en_curso", "mirar", "sin_empezar"))}
    rows = [{**t, "brandName": names[t["brandId"]]} for t in await _load(s, tests)]
    rows.sort(key=lambda t: (order[t["verdict"]["stage"]], t["brandName"].lower()))
    busy = {t["brandId"] for t in rows}
    return {"tests": rows, "idle": sorted(({"id": i, "name": n} for i, n in names.items() if i not in busy), key=lambda b: b["name"].lower())}


# ── Pruebas ─────────────────────────────────────────────────────────────────

class TestIn(BaseModel):
    """Lo que no se manda no se toca; `startsOn`, `diversity`, `learning` y `decision` en null se borran."""
    name: Optional[str] = Field(None, min_length=1, max_length=120)
    channel: Optional[str] = None
    dailyUsd: Optional[float] = Field(None, gt=0, le=10000)
    days: Optional[int] = Field(None, ge=1, le=180)
    goalCalls: Optional[int] = Field(None, ge=1, le=1000)
    startsOn: Optional[date] = None
    diversity: Optional[str] = None
    learning: Optional[str] = None
    decision: Optional[str] = Field(None, max_length=600)
    accountId: Optional[str] = Field(None, max_length=40)


def _one_of(value: Optional[str], allowed: set, field: str) -> Optional[str]:
    if value and value not in allowed:
        raise HTTPException(status_code=422, detail=f"{field}: {', '.join(sorted(allowed))}")
    return value or None


def _apply_test(t: AdTest, req: TestIn) -> None:
    sent = req.model_fields_set
    _one_of(req.channel, CHANNELS, "canal")
    for field, attr in (("name", "name"), ("channel", "channel"), ("dailyUsd", "daily_usd"), ("days", "days"), ("goalCalls", "goal_calls")):
        if field in sent and getattr(req, field) is not None:
            setattr(t, attr, getattr(req, field))
    if "startsOn" in sent:
        t.starts_on = req.startsOn
    if "diversity" in sent:
        t.diversity = _one_of(req.diversity, DIVERSITY, "variedad")
    if "learning" in sent:
        t.learning = _one_of(req.learning, LEARNING, "aprendizaje")
    if "accountId" in sent:
        raw = re.sub(r"^act_|[\s-]", "", (req.accountId or "").strip())
        if raw and not (raw.isascii() and raw.isdigit()):
            raise HTTPException(status_code=422, detail="El número de cuenta de Meta son sólo números, ej. 123456789012345")
        t.account_id = raw or None
    if "decision" in sent:
        t.decision = (req.decision or "").strip() or None


async def _get_test(s: AsyncSession, test_id: str) -> AdTest:
    t = await s.get(AdTest, test_id)
    if not t:
        raise HTTPException(status_code=404, detail="No existe esa prueba")
    return t


@router.post("/api/brands/{brand_id}/pauta")
async def create_test(brand_id: str, req: TestIn, request: Request, s: AsyncSession = Depends(get_session)):
    _team(request)
    _require_brand(brand_id)
    if not (req.name or "").strip() or req.dailyUsd is None:
        raise HTTPException(status_code=422, detail="Hace falta el nombre y cuánto se pone por día")
    t = AdTest(brand_id=brand_id, name=req.name.strip(), channel="meta", daily_usd=req.dailyUsd, days=28, goal_calls=3, created_by=_who(request))
    if "accountId" not in req.model_fields_set:   # la cuenta que paga es de la marca: se hereda de la prueba anterior
        t.account_id = (await s.execute(select(AdTest.account_id).where(AdTest.brand_id == brand_id, AdTest.account_id.isnot(None))
                                        .order_by(AdTest.created_at.desc()).limit(1))).scalar_one_or_none()
    _apply_test(t, req)
    s.add(t)
    await s.commit()
    return (await _load(s, [t]))[0]


@router.patch("/api/pauta/{test_id}")
async def update_test(test_id: str, req: TestIn, request: Request, s: AsyncSession = Depends(get_session)):
    _team(request)
    t = await _get_test(s, test_id)
    _apply_test(t, req)
    await s.commit()
    return (await _load(s, [t]))[0]


@router.delete("/api/pauta/{test_id}")
async def delete_test(test_id: str, request: Request, s: AsyncSession = Depends(get_session)):
    """Borra la prueba y sus números. No toca nada en Meta ni en Entregas."""
    _team(request)
    await s.delete(await _get_test(s, test_id))
    await s.commit()
    return {"ok": True}


# ── Anuncios ────────────────────────────────────────────────────────────────

class AdIn(BaseModel):
    """Lo que no se manda no se toca; en null, se borra el dato."""
    code: Optional[str] = Field(None, max_length=40)
    deliveryId: Optional[str] = None
    metaAdId: Optional[str] = Field(None, max_length=40)
    state: Optional[str] = None
    spend: Optional[float] = Field(None, ge=0)
    reach: Optional[int] = Field(None, ge=0)
    frequency: Optional[float] = Field(None, ge=0)
    conversations: Optional[int] = Field(None, ge=0)
    fatigued: Optional[bool] = None
    qualified: Optional[int] = Field(None, ge=0)
    calls: Optional[int] = Field(None, ge=0)


def _code(raw: Optional[str]) -> str:
    code = re.sub(r"[^A-Z0-9]+", "-", (raw or "").upper()).strip("-")
    if not code:
        raise HTTPException(status_code=422, detail="Hace falta el código del anuncio, ej. CLICK-15")
    return code


async def _apply_ad(s: AsyncSession, a: Ad, req: AdIn, who: str) -> None:
    sent = req.model_fields_set
    if req.deliveryId:
        d = await s.get(Delivery, req.deliveryId)
        if not d or d.brand_id != a.brand_id:
            raise HTTPException(status_code=404, detail="No existe esa entrega en la marca")
        if d.status != "aprobada":
            raise HTTPException(status_code=409, detail=f"«{d.title}» todavía no está aprobada")
    if "deliveryId" in sent:
        a.delivery_id = req.deliveryId or None
    if "metaAdId" in sent:
        a.meta_ad_id = (req.metaAdId or "").strip() or None
    if req.state:
        a.state = _one_of(req.state, STATES, "estado")
    for k in METRICS:
        if k in sent:
            setattr(a, k, getattr(req, k))
    # La fecha de los números es la de los de Meta: anotar una llamada no los hace más nuevos.
    if sent & {"spend", "reach", "frequency", "conversations"}:
        a.measured_at, a.measured_by = datetime.now(timezone.utc), who


async def _by_code(s: AsyncSession, brand_id: str, code: str) -> Optional[Ad]:
    return (await s.execute(select(Ad).where(Ad.brand_id == brand_id, Ad.code == code))).scalar_one_or_none()


@router.post("/api/pauta/{test_id}/anuncios")
async def save_ad(test_id: str, req: AdIn, request: Request, s: AsyncSession = Depends(get_session)):
    """Suma un anuncio a la prueba o, si su código ya está en ella, lo actualiza (cargar dos veces no duplica)."""
    _team(request)
    t = await _get_test(s, test_id)
    code = _code(req.code)
    a = await _by_code(s, t.brand_id, code)
    if a and a.test_id != t.id:
        raise HTTPException(status_code=409, detail=f"El código {code} ya se usó en otra prueba")
    new = a is None
    if new:
        a = Ad(test_id=t.id, brand_id=t.brand_id, code=code, state="por_cargar")
    await _apply_ad(s, a, req, _who(request))
    if new:
        s.add(a)
    await s.commit()
    return (await _load(s, [t]))[0]


@router.patch("/api/pauta/anuncios/{ad_id}")
async def update_ad(ad_id: str, req: AdIn, request: Request, s: AsyncSession = Depends(get_session)):
    _team(request)
    a = await s.get(Ad, ad_id)
    if not a:
        raise HTTPException(status_code=404, detail="No existe ese anuncio")
    if "code" in req.model_fields_set:
        code = _code(req.code)
        other = await _by_code(s, a.brand_id, code)
        if other and other.id != a.id:
            raise HTTPException(status_code=409, detail=f"El código {code} ya está en uso")
        a.code = code
    await _apply_ad(s, a, req, _who(request))
    await s.commit()
    return (await _load(s, [await _get_test(s, a.test_id)]))[0]


@router.delete("/api/pauta/anuncios/{ad_id}")
async def delete_ad(ad_id: str, request: Request, s: AsyncSession = Depends(get_session)):
    """Lo saca de Studio con sus números. En Meta sigue como estaba."""
    _team(request)
    a = await s.get(Ad, ad_id)
    if not a:
        raise HTTPException(status_code=404, detail="No existe ese anuncio")
    t = await _get_test(s, a.test_id)
    await s.delete(a)
    await s.commit()
    return (await _load(s, [t]))[0]
