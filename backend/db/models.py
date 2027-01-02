"""Tablas de la base. Cada cambio acá necesita su migración: `alembic revision --autogenerate`."""
import uuid
from datetime import date, datetime
from typing import Optional

from sqlalchemy import Boolean, Date, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from db import Base


def _id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:12]}"


class VideoProject(Base):
    """Un video del editor, dentro de una marca. `timeline` es el mismo formato que el
    `timeline.json` de las carpetas (openspec/specs/video-editor/reference.md)."""

    __tablename__ = "video_projects"

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: _id("vp"))
    brand_id: Mapped[str] = mapped_column(String(80), index=True)
    title: Mapped[str] = mapped_column(String(200), default="Video sin título")
    timeline: Mapped[dict] = mapped_column(JSONB, default=dict)
    # Sube en cada guardado: si alguien guarda sobre una versión vieja, se rechaza (409).
    version: Mapped[int] = mapped_column(Integer, default=1)
    # Cómo nació: library (biblioteca de la marca) · tool · template · folder · blank
    source: Mapped[str] = mapped_column(String(20), default="blank")
    source_ref: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class Delivery(Base):
    """Una entrega a la marca: un carrusel, un video, imágenes (openspec/changes/studio-v2 P.3).

    `items` son las láminas en orden: [{id, url, kind: image|video, label}]. `source` es la fuente
    editable (ej. el HTML del carrusel) para que Claude corrija sobre la misma pieza. Cada vez que
    se reemplazan las láminas sube `round`: los comentarios quedan atados a la ronda que vieron.
    """

    __tablename__ = "deliveries"

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: _id("dl"))
    brand_id: Mapped[str] = mapped_column(String(80), index=True)
    title: Mapped[str] = mapped_column(String(200))
    kind: Mapped[str] = mapped_column(String(20), default="carrusel")      # carrusel · video · imagenes
    # en_revision → cambios (alguien pidió cambios) → en_revision (nueva ronda) → aprobada
    status: Mapped[str] = mapped_column(String(20), default="en_revision")
    # interna: sólo la ve el equipo (Claude sube acá) · cliente: se la mandamos (studio-v2 §11)
    visibility: Mapped[str] = mapped_column(String(10), default="interna", server_default="interna")
    sent_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    # Agrupación (studio-v2 §16): el mes sale de la fecha; la campaña y la etapa son opcionales.
    campaign_id: Mapped[Optional[str]] = mapped_column(String(40), nullable=True, index=True)
    stage: Mapped[Optional[str]] = mapped_column(String(60), nullable=True)      # ej. "01 Fotos", "02 Video"
    # items: [{id, url, kind, label, rejected?}] — rejected = el cliente dijo «esta no»
    items: Mapped[list] = mapped_column(JSONB, default=list)
    source: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)
    # Versiones anteriores: [{round, items, note, sentAt, at}] — para que el cliente compare con la nueva.
    history: Mapped[Optional[list]] = mapped_column(JSONB, nullable=True)
    note: Mapped[Optional[str]] = mapped_column(String(2000), nullable=True)
    template: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    # Con qué formato de la marca se hizo (brand_formats). Sólo lo ve el equipo.
    format_id: Mapped[Optional[str]] = mapped_column(String(40), ForeignKey("brand_formats.id", ondelete="SET NULL", name="fk_deliveries_format"), nullable=True, index=True)
    round: Mapped[int] = mapped_column(Integer, default=1)
    # El circuito de publicar (changes/brand-integrations §3): el ángulo de la estrategia al que responde,
    # y lo que pasa después de aprobada — lista → en_postiz → publicada, o pausada / descartada.
    angle: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    publish_state: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    scheduled_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    published_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    # Dónde sale: ["instagram", "tiktok", …]. Con Postiz, cada red es un canal de la marca.
    channels: Mapped[Optional[list]] = mapped_column(JSONB, nullable=True)
    # Ficha de la pieza (sólo el equipo): pedido, referencias, modelo y prompts, costo, editable, voz, qué
    # dijo el cliente — para que otra persona la retome sin preguntar. Markdown corto, ~8 líneas.
    ficha: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    # Cómo le fue después de publicada: métricas, mensajes, lo que dijo el cliente. A mano hasta Meta/Postiz.
    results: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_by: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    approved_by: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    approved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class DeliveryComment(Base):
    """Un comentario sobre una lámina, opcionalmente anclado a un punto (x, y de 0 a 1)."""

    __tablename__ = "delivery_comments"

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: _id("dc"))
    delivery_id: Mapped[str] = mapped_column(String(40), ForeignKey("deliveries.id", ondelete="CASCADE"), index=True)
    item_id: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)   # sin lámina = sobre toda la entrega
    x: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    y: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    text: Mapped[str] = mapped_column(String(4000))
    author: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    # Interno = del equipo; el cliente no lo ve.
    internal: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    round: Mapped[int] = mapped_column(Integer, default=1)
    resolved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Imágenes de referencia que adjuntó quien comentó («así, como esta»): [{url, name}].
    refs: Mapped[Optional[list]] = mapped_column(JSONB, nullable=True)
    # Tipo de corrección (texto, color, encuadre, tono, dato, imagen, otro): lo que se repite 3 veces se
    # vuelve regla de la marca (changes/brand-integrations §4). Aplicado = resolved_at.
    kind: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    # Nota de voz: el comentario es su transcripción y el audio queda para escucharlo.
    audio_url: Mapped[Optional[str]] = mapped_column(String(400), nullable=True)


class AdTest(Base):
    """Una prueba de pauta de una marca (changes/brand-integrations §6): cuánto se pone, cuántos días y con cuántas
    llamadas sigue. Studio no crea ni prende anuncios: lo hace una persona en Meta. Acá se cargan y se leen."""

    __tablename__ = "ad_tests"

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: _id("pt"))
    brand_id: Mapped[str] = mapped_column(String(80), index=True)
    name: Mapped[str] = mapped_column(String(120))
    channel: Mapped[str] = mapped_column(String(20), default="meta", server_default="meta")   # meta · chatgpt · linkedin · otro
    daily_usd: Mapped[float] = mapped_column(Float)
    days: Mapped[int] = mapped_column(Integer, default=28)
    goal_calls: Mapped[int] = mapped_column(Integer, default=3)
    starts_on: Mapped[Optional[date]] = mapped_column(Date, nullable=True)      # NULL = todavía no empezó
    # Señales de Meta sobre el conjunto (Andrómeda): qué tan distintas son las piezas y si todavía aprende.
    diversity: Mapped[Optional[str]] = mapped_column(String(10), nullable=True)   # alta · media · baja
    learning: Mapped[Optional[str]] = mapped_column(String(12), nullable=True)    # aprendiendo · lista · limitada
    # Qué se decidió al terminar. Con esto, la prueba queda cerrada.
    decision: Mapped[Optional[str]] = mapped_column(String(600), nullable=True)
    # Número de la cuenta publicitaria de la marca en Meta: la que paga. Sólo para el link; acá no hay medios de pago.
    account_id: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    created_by: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Ad(Base):
    """Un anuncio de una prueba, con la entrega de la que salió y sus números acumulados. NULL = sin dato (no es cero)."""

    __tablename__ = "ads"
    __table_args__ = (UniqueConstraint("brand_id", "code", name="uq_ads_brand_code"),)

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: _id("ad"))
    test_id: Mapped[str] = mapped_column(String(40), ForeignKey("ad_tests.id", ondelete="CASCADE"), index=True)
    brand_id: Mapped[str] = mapped_column(String(80))
    delivery_id: Mapped[Optional[str]] = mapped_column(String(40), ForeignKey("deliveries.id", ondelete="SET NULL"), nullable=True, index=True)
    # Pieza y versión, ej. CLICK-15: va en el nombre del anuncio y en el mensaje de WhatsApp.
    code: Mapped[str] = mapped_column(String(40))
    meta_ad_id: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    state: Mapped[str] = mapped_column(String(12), default="por_cargar", server_default="por_cargar")   # por_cargar · activo · pausado
    # De Meta
    spend: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    reach: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    frequency: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    conversations: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    fatigued: Mapped[Optional[bool]] = mapped_column(Boolean, nullable=True)
    # De quien contesta: Meta no lo sabe
    qualified: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    calls: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    measured_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    measured_by: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class User(Base):
    """Quién puede entrar y con qué rol (openspec/changes/studio-v2 §3). La identidad es el mail que
    firma Cloudflare Access; acá no hay contraseñas.
    admin: todo + gestiona accesos · equipo: todas las marcas · cliente: sólo sus marcas (memberships)."""

    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: _id("us"))
    email: Mapped[str] = mapped_column(String(200), unique=True, index=True)
    name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    role: Mapped[str] = mapped_column(String(10), default="cliente")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    disabled_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    # Tope de gasto del mes en dólares (changes/tope-por-persona). NULL = sin tope. Un admin nunca se bloquea.
    spend_cap_usd: Mapped[Optional[float]] = mapped_column(Float, nullable=True)


class Spend(Base):
    """Cada operación paga (imagen, video, voz) que alguien dispara desde Studio, con su costo estimado
    (los precios de `frontend/src/lib/pricing.ts`). Sirve para el gasto por persona y su tope del mes."""

    __tablename__ = "spend"

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: _id("sp"))
    email: Mapped[str] = mapped_column(String(200), index=True)
    brand_id: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    kind: Mapped[str] = mapped_column(String(10))
    model: Mapped[str] = mapped_column(String(80))
    usd: Mapped[float] = mapped_column(Float)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class Membership(Base):
    """Qué marcas ve un cliente, si puede aprobar (si no, sólo comenta) y si suma gente de su marca
    (el contacto principal: invita y saca a su equipo desde /cliente/personas)."""

    __tablename__ = "memberships"

    user_id: Mapped[str] = mapped_column(String(40), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    brand_id: Mapped[str] = mapped_column(String(80), primary_key=True)
    can_approve: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    can_invite: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")


class InboxItem(Base):
    """Material que manda el cliente (studio-v2 §12 y §15): lo que tenga, como lo tenga.
    No entra directo a la marca: el equipo lo revisa y lo incorpora (a la marca o a una campaña)."""

    __tablename__ = "inbox_items"

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: _id("ib"))
    brand_id: Mapped[str] = mapped_column(String(80), index=True)
    campaign_id: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    files: Mapped[list] = mapped_column(JSONB, default=list)      # [{url, name, kind: image|video|pdf|other}]
    link: Mapped[Optional[str]] = mapped_column(String(1000), nullable=True)
    note: Mapped[Optional[str]] = mapped_column(String(4000), nullable=True)
    author: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    # nuevo → incorporado | descartado
    status: Mapped[str] = mapped_column(String(12), default="nuevo", server_default="nuevo")
    result: Mapped[Optional[str]] = mapped_column(String(300), nullable=True)   # qué se hizo, para el cliente
    # Lo que propone el agente (services/inbox_agent.py): {status, target, why, perFile, discard} — el equipo confirma.
    proposal: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


# ── Cerebro y estrategia del mes (openspec/changes/panel-y-cerebro) ─────────────────────────────

class BrandPart(Base):
    """Una parte del cerebro de la marca: «Qué es», «Cómo habla»… Hay una base y cada marca suma, renombra, ordena u oculta.
    `sections`: [{title, kind: texto|lista|colores, text, items, colors: [{hex, name}], note}]"""

    __tablename__ = "brand_parts"
    __table_args__ = (UniqueConstraint("brand_id", "key", name="uq_brand_parts_key"),)

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: _id("bp"))
    brand_id: Mapped[str] = mapped_column(String(80), index=True)
    key: Mapped[str] = mapped_column(String(60))
    title: Mapped[str] = mapped_column(String(80))
    hint: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    lead: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    sections: Mapped[list] = mapped_column(JSONB, default=list)
    position: Mapped[int] = mapped_column(Integer, default=0)
    hidden: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    # Sube en cada guardado: guardar sobre una versión vieja se rechaza (409).
    version: Mapped[int] = mapped_column(Integer, default=1)
    updated_by: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Sin fecha = por aprobar. Cambiar el texto la saca.
    approved_by: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    approved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class BrandPartVersion(Base):
    """Cómo estaba una parte en cada guardado, para ver quién cambió qué y volver."""

    __tablename__ = "brand_part_versions"
    __table_args__ = (UniqueConstraint("part_id", "version", name="uq_brand_part_version"),)

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: _id("bv"))
    part_id: Mapped[str] = mapped_column(String(40), ForeignKey("brand_parts.id", ondelete="CASCADE"), index=True)
    version: Mapped[int] = mapped_column(Integer)
    content: Mapped[dict] = mapped_column(JSONB)       # {title, hint, lead, sections}
    author: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class BrandContext(Base):
    """Contexto que alguien le pasó a la marca y lo que Studio propuso hacer con eso.
    `changes`: [{part, section, op: sumar|reemplazar, text, old, state: pendiente|ya|guardado|no}]"""

    __tablename__ = "brand_contexts"

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: _id("bc"))
    brand_id: Mapped[str] = mapped_column(String(80), index=True)
    text: Mapped[str] = mapped_column(Text)
    link: Mapped[Optional[str]] = mapped_column(String(1000), nullable=True)
    changes: Mapped[list] = mapped_column(JSONB, default=list)
    author: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class BrandMonth(Base):
    """El mes de una marca: en qué se concentra, el tema de cada semana y cómo cerró."""

    __tablename__ = "brand_months"
    __table_args__ = (UniqueConstraint("brand_id", "month", name="uq_brand_months"),)

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: _id("bm"))
    brand_id: Mapped[str] = mapped_column(String(80), index=True)
    month: Mapped[str] = mapped_column(String(7))      # 2027-01
    focus: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    themes: Mapped[dict] = mapped_column(JSONB, default=dict)      # {lunes de la semana (YYYY-MM-DD): tema}
    closing: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    updated_by: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class BrandIdea(Base):
    """Una idea del plan: texto, sin archivo. Cuando hay pieza se engancha a su entrega y el estado sale de ahí."""

    __tablename__ = "brand_ideas"

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: _id("bi"))
    brand_id: Mapped[str] = mapped_column(String(80), index=True)
    day: Mapped[date] = mapped_column(Date, index=True)
    title: Mapped[str] = mapped_column(String(200))
    kind: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)      # video, carrusel, imagen…
    goal: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)      # ventas, cultura…
    pillar: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)   # strategy.angles[].name
    owner: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    next_step: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    delivery_id: Mapped[Optional[str]] = mapped_column(String(40), ForeignKey("deliveries.id", ondelete="SET NULL"), nullable=True)
    # Cómo se imagina, mientras no hay pieza: {id, url, kind, label}, en data/deliveries/ideas/<id>/. Con pieza se ve la portada de la pieza.
    image: Mapped[Optional[dict]] = mapped_column(JSONB(none_as_null=True), nullable=True)
    archived_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class BrandFormat(Base):
    """Un formato: una forma de pieza que funcionó, con su ejemplo (changes/panel-y-cerebro 4.1). Es memoria, no herramienta:
    la pieza la hace Claude leyéndolo por el conector, y las entregas hechas con él lo apuntan (`Delivery.format_id`).
    `examples`: [{id, url, kind: image|video, label}], en data/deliveries/formatos/<id>/."""

    __tablename__ = "brand_formats"

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: _id("bf"))
    brand_id: Mapped[str] = mapped_column(String(80), index=True)
    name: Mapped[str] = mapped_column(String(80))
    purpose: Mapped[Optional[str]] = mapped_column(String(400), nullable=True)      # para qué sirve
    needs: Mapped[list] = mapped_column(JSONB, default=list)                        # qué hace falta: [texto]
    recipe: Mapped[Optional[str]] = mapped_column(Text, nullable=True)              # cómo se hace
    link: Mapped[Optional[str]] = mapped_column(String(1000), nullable=True)        # de dónde salió la idea
    examples: Mapped[list] = mapped_column(JSONB, default=list)
    # Las otras marcas lo ven y lo pueden copiar. La copia es de cada una: cambiarla no toca ésta.
    shared: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    version: Mapped[int] = mapped_column(Integer, default=1)      # guardar sobre una versión vieja se rechaza (409)
    archived_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    updated_by: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class BrandReference(Base):
    """Algo que guardamos de Instagram, Pinterest o donde sea, con qué le miramos (changes/panel-y-cerebro 4.1.e). Es de la
    marca y la ve todo el equipo; los tableros, en cambio, son de una persona. `item`: {id, url, kind: image|video, label},
    en data/deliveries/referencias/<id>/. `format_id`: el formato nuestro al que se parece."""

    __tablename__ = "brand_references"

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: _id("rf"))
    brand_id: Mapped[str] = mapped_column(String(80), index=True)
    what: Mapped[str] = mapped_column(String(160))                                  # qué le miramos
    why: Mapped[Optional[str]] = mapped_column(String(600), nullable=True)          # para qué nos sirve
    source: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)       # de quién es o de dónde salió
    link: Mapped[Optional[str]] = mapped_column(String(1000), nullable=True)
    item: Mapped[dict] = mapped_column(JSONB)
    folder: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)        # la carpeta; vacío = «Sin ordenar». En las imágenes sueltas es su `board`
    format_id: Mapped[Optional[str]] = mapped_column(String(40), ForeignKey("brand_formats.id", ondelete="SET NULL"), nullable=True, index=True)
    version: Mapped[int] = mapped_column(Integer, default=1)      # guardar sobre una versión vieja se rechaza (409)
    archived_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    updated_by: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class BrandPost(Base):
    """Algo que la marca ya publicó en Instagram y no pasó por Entregas (changes/panel-y-cerebro 4.1.i). Sólo está para
    que la grilla de Perfil se vea entera. `item` como en las entregas, en data/deliveries/perfil/<id>/."""

    __tablename__ = "brand_posts"

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: _id("bp"))
    brand_id: Mapped[str] = mapped_column(String(80), index=True)
    posted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    text: Mapped[Optional[str]] = mapped_column(Text, nullable=True)                 # lo que decía el posteo
    link: Mapped[Optional[str]] = mapped_column(String(1000), nullable=True)
    item: Mapped[dict] = mapped_column(JSONB)
    # La pieza de Entregas que es este posteo: así la grilla no la muestra dos veces.
    delivery_id: Mapped[Optional[str]] = mapped_column(String(40), ForeignKey("deliveries.id", ondelete="SET NULL"), nullable=True, index=True)
    created_by: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


# ── Conectar Claude (openspec/changes/studio-en-claude) ─────────────────────────────────────────
# Studio hace de servidor OAuth chico para que claude.ai y Claude Code usen el MCP con el login de cada
# persona. Los secretos (códigos y tokens) se guardan sólo como sha256: si alguien lee la base, no le sirven.

class OAuthClient(Base):
    """Una app que se registró sola (registro dinámico): claude.ai, Claude Code, etc."""

    __tablename__ = "oauth_clients"

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: _id("oc"))
    name: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    redirect_uris: Mapped[list] = mapped_column(JSONB, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class OAuthCode(Base):
    """El código de un solo uso que vuelve a Claude después de «Autorizar» (dura 10 minutos)."""

    __tablename__ = "oauth_codes"

    code_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    client_id: Mapped[str] = mapped_column(String(40), ForeignKey("oauth_clients.id", ondelete="CASCADE"))
    email: Mapped[str] = mapped_column(String(200))
    redirect_uri: Mapped[str] = mapped_column(String(1000))
    challenge: Mapped[str] = mapped_column(String(200))          # PKCE S256
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class OAuthToken(Base):
    """Un acceso de Claude en nombre de una persona: token de 1 hora + refresh de 30 días.
    Se corta desde Ajustes (`revoked_at`); `last_used_at` dice cuándo lo usó por última vez."""

    __tablename__ = "oauth_tokens"

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: _id("ot"))
    client_id: Mapped[str] = mapped_column(String(40), ForeignKey("oauth_clients.id", ondelete="CASCADE"), index=True)
    email: Mapped[str] = mapped_column(String(200), index=True)
    access_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    refresh_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    access_expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    refresh_expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    last_used_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class Mesa(Base):
    """Una mesa de una campaña (openspec/changes/storyboard-y-mesas, paso 3): el lugar donde se genera y se
    prueba, **por tema** (un elemento —casting, props, locación— o una escena), no por persona. La ve todo
    el equipo; el cliente, nunca. `campaign_id` apunta a `campaigns.json` (sin FK: todavía no es tabla)."""

    __tablename__ = "mesas"

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: _id("ms"))
    brand_id: Mapped[str] = mapped_column(String(80), index=True)
    campaign_id: Mapped[str] = mapped_column(String(40), index=True)
    name: Mapped[str] = mapped_column(String(120))
    kind: Mapped[str] = mapped_column(String(20), default="escena")          # elemento · escena
    created_by: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class MesaTanda(Base):
    """Una tanda de una mesa: un pedido y las imágenes que salieron. El pedido es el registro de la mesa
    (quién, cómo —a mano, Claude o subida— y con qué motor); no hay chat aparte."""

    __tablename__ = "mesa_tandas"

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: _id("mt"))
    mesa_id: Mapped[str] = mapped_column(String(40), ForeignKey("mesas.id", ondelete="CASCADE"), index=True)
    prompt: Mapped[str] = mapped_column(Text, default="")
    author: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    via: Mapped[str] = mapped_column(String(20), default="mano")             # mano · claude · subida
    engine: Mapped[Optional[str]] = mapped_column(String(60), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class MesaItem(Base):
    """Una imagen (o video) de una tanda. `sent` recuerda a qué cuadro de qué storyboard se mandó."""

    __tablename__ = "mesa_items"

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: _id("mi"))
    tanda_id: Mapped[str] = mapped_column(String(40), ForeignKey("mesa_tandas.id", ondelete="CASCADE"), index=True)
    mesa_id: Mapped[str] = mapped_column(String(40), ForeignKey("mesas.id", ondelete="CASCADE"), index=True)
    url: Mapped[str] = mapped_column(String(400))
    kind: Mapped[str] = mapped_column(String(10), default="image")           # image · video
    star: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    sent: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)       # {deliveryId, frame, at}
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Tablero(Base):
    """Un tablero de referencias de una marca (openspec/changes/tableros): un tema, sin campaña y sin el tope
    del moodboard. Es de una persona (`owner`); lo ve ella, el admin y a quien se comparta: `shared` lleva
    emails o "equipo" (todo el equipo). `brands` son otras marcas donde también se ve, sin copiarse.
    El cliente nunca los ve."""

    __tablename__ = "tableros"

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: _id("tb"))
    brand_id: Mapped[str] = mapped_column(String(80), index=True)
    name: Mapped[str] = mapped_column(String(120))
    purpose: Mapped[Optional[str]] = mapped_column(String(300), nullable=True)   # una línea: qué busca
    owner: Mapped[str] = mapped_column(String(200), index=True)
    shared: Mapped[list] = mapped_column(JSONB, default=list)
    brands: Mapped[list] = mapped_column(JSONB, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class TableroItem(Base):
    """Una imagen de un tablero, con su ficha: qué es, de dónde viene, su licencia y por qué se guardó.
    Sólo la imagen es obligatoria; sin licencia se muestra «derechos sin confirmar»."""

    __tablename__ = "tablero_items"

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: _id("ti"))
    tablero_id: Mapped[str] = mapped_column(String(40), ForeignKey("tableros.id", ondelete="CASCADE"), index=True)
    url: Mapped[str] = mapped_column(String(400))
    thumb: Mapped[Optional[str]] = mapped_column(String(400), nullable=True)
    width: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    height: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    what: Mapped[Optional[str]] = mapped_column(String(300), nullable=True)
    source: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)     # autor, archivo, sitio
    link: Mapped[Optional[str]] = mapped_column(String(600), nullable=True)
    license: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    why: Mapped[Optional[str]] = mapped_column(String(600), nullable=True)
    added_by: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    position: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
