"""
UGC Video Generation API
━━━━━━━━━━━━━━━━━━━━━━━━
Thin routing layer — all logic lives in services/.
"""

import base64
import os
import io
import json
import re
import uuid
import datetime as _dt
import asyncio
import tempfile
from pathlib import Path
from typing import Optional, Dict, List
import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, UploadFile, File, Form, Body, Query
from fastapi.middleware.cors import CORSMiddleware
from services.access_guard import AccessGuard
from services.roles import RoleGuard, can_see_brand, is_client
from services.spend import SpendGuard
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

# ── Load .env ────────────────────────────────────────────────
load_dotenv()

# ── Services ─────────────────────────────────────────────────
from services import tts, heygen, copy_gen, brands
from services import campaigns as campaigns_service
from services import stt
from services import text_overlay
from services import audio_mix
from services import export_qa
from services import editor_project
from routers import video_projects as video_projects_router
from routers import deliveries as deliveries_router
from routers import pauta as pauta_router
from routers import users as users_router
from routers import inbox as inbox_router
from routers import proyectos as proyectos_router
from routers import semaforo as semaforo_router
from routers import inicio as inicio_router
from routers import importar as importar_router
from routers import reportes as reportes_router
from routers import oauth as oauth_router
from routers import mcp_remote as mcp_remote_router
from routers import subidas as subidas_router
from fastapi import Request
from urllib.parse import quote
from services import llm_router
from services import fal_lipsync
from services import kling_video
from services import image_gen
from services import video_concat
from services import chat as chat_service
from services import prompt_builder
from services import heygen_avatar4
from services import fal_synclipsync
from services import image_analysis
from services import agent as agent_service
from services import gpt_image_gen
from services import segmentation
from services import video_download
from services import apify_tiktok
from services import instagram_scraper
import nodes as node_system  # Fase 1: catálogo de primitivas + motor de grafos (backend/nodes/)
from services import manual_lab
from services import generations as generations_service
from services import campaign_planner
from services import asset_matcher
from services import seedance_video
from services import flux_video
from services import veo_video
from services import fal_rembg
from services import beeble_switchx
from services import omnihuman        # talking-character audio-driven (labios), v1.5
from services import kling_avatar     # talking-character audio-driven, económico
from services import music_gen        # Lyria 2 — música instrumental de fondo
from services import feedback_loop    # devoluciones del cliente → reglas de dirección de arte
from services.image_utils import normalize_image_bytes, is_image_upload

# ── Paths ────────────────────────────────────────────────────
(Path(__file__).parent / "tmp").mkdir(exist_ok=True)

# ── App ──────────────────────────────────────────────────────
app = FastAPI(title="UGC Video Generation API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
# Tope de gasto por persona (services/spend.py): adentro de RoleGuard, que le deja el usuario.
app.add_middleware(SpendGuard)
# Roles (services/roles.py): va adentro de AccessGuard (se agrega antes = queda más adentro).
app.add_middleware(RoleGuard)
# Producción: sin el login de Cloudflare Access no pasa nada (services/access_guard.py).
app.add_middleware(AccessGuard)

# Serve uploaded avatar images as static files
app.mount("/static/avatars", StaticFiles(directory=str(brands.get_avatars_dir())), name="avatars")
app.mount("/static/ig-imports", StaticFiles(directory=str(instagram_scraper.get_ig_imports_dir())), name="ig-imports")

# Serve uploaded product images as static files
app.mount("/static/products", StaticFiles(directory=str(brands.get_products_dir())), name="products")
# Láminas y fuentes de las entregas (routers/deliveries.py).
from routers.deliveries import FILES_DIR as DELIVERIES_DIR
app.mount("/static/deliveries", StaticFiles(directory=str(DELIVERIES_DIR)), name="deliveries")
from routers.inbox import FILES_DIR as INBOX_DIR
app.mount("/static/inbox", StaticFiles(directory=str(INBOX_DIR)), name="inbox")


# ══════════════════════════════════════════════════════════════
#  Models
# ══════════════════════════════════════════════════════════════

class TTSRequest(BaseModel):
    text: str
    voice_id: Optional[str] = None
    model_id: str = "eleven_v3"
    output_format: str = "mp3_44100_128"
    # Voice settings (ElevenLabs voice_settings)
    stability: Optional[float] = 0.5              # "Natural" ≈ 0.5 (balance expresividad/estabilidad)
    similarity_boost: Optional[float] = 0.8       # fidelidad al clon
    style: Optional[float] = 0.0                  # exageración de estilo (0 = natural)
    use_speaker_boost: Optional[bool] = True
    speed: Optional[float] = 1.0                  # velocidad de reproducción (0.7–1.2)


class LipSyncRequest(BaseModel):
    talking_photo_id: str
    audio_url: Optional[str] = None
    title: str = "UGC Lip Sync"


class CreateBrandRequest(BaseModel):
    name: str
    brandContext: str = ""


class WorkLink(BaseModel):
    """Un archivo de trabajo de la marca (studio-v2 M.10): exploraciones, piezas, manual… casi siempre
    un artifact de Claude Design. `client` = lo ve el cliente en su Marca."""
    id: Optional[str] = None
    title: str
    kind: str = "otro"          # piezas | exploracion | manual | design-system | referencias | otro
    url: str
    client: bool = False


WORK_LINK_KINDS = {"piezas", "exploracion", "manual", "design-system", "referencias", "otro"}


def _from_pinterest(item: dict) -> bool:
    source = (item.get("source") or "").lower()
    return "pinterest." in source or "pin.it/" in source


def _brand_for(request: Request, brand: dict) -> dict:
    """Lo que ve quien pide la marca: un cliente no ve el design system, los archivos de trabajo que
    no se le marcaron como visibles ni lo traído de Pinterest (son fotos de otros, para el equipo)."""
    if not is_client(request):
        return brand
    out = {k: v for k, v in brand.items() if k != "designSystemUrl"}
    out["workLinks"] = [l for l in brand.get("workLinks") or [] if l.get("client")]
    for k in ("moodboards", "lookAndFeel", "backgrounds"):
        out[k] = [x for x in brand.get(k) or [] if not _from_pinterest(x)]
    return out


class BrandFonts(BaseModel):
    headline: Optional[str] = None
    body: Optional[str] = None
    accent: Optional[str] = None

class BrandDNA(BaseModel):
    colors: Optional[list[dict]] = None          # [{name, hex, usage}]
    tone: Optional[list[str]] = None             # ["friendly", "confident", "premium"]
    audience: Optional[str] = None               # "Mujeres 25-40, urbanas, ..."
    keywords: Optional[list[str]] = None         # brand keywords
    personality: Optional[str] = None            # 2-3 sentence brand personality
    competitors: Optional[list[str]] = None      # known competitors
    unique_value: Optional[str] = None           # unique value proposition
    forbidden_words: Optional[list[str]] = None  # words the brand never uses (auto + manual)


class DesignSystem(BaseModel):
    photoStyle: Optional[str] = None             # Overall visual/photography style
    composition: Optional[str] = None            # Framing, layout, product placement
    colorTreatment: Optional[str] = None         # Saturation, filters, color grading
    lighting: Optional[str] = None               # Lighting direction
    visualDos: Optional[list[str]] = None        # What to ALWAYS show
    visualDonts: Optional[list[str]] = None      # What to NEVER show
    references: Optional[str] = None             # Reference brands/moodboard description
    # Campaign Guidelines — operational visual rules
    casting: Optional[str] = None                # Model casting style ("young woman, natural makeup, ...")
    preferred_locations: Optional[list[str]] = None  # ["urban street", "minimal interior", "studio"]
    product_presentation: Optional[str] = None   # How the product is shown (hero / lifestyle / detail)
    motion_rules: Optional[str] = None           # Pacing, camera, transitions for video


class BrandBusiness(BaseModel):
    """Commercial structure of the brand — how it operates and what it sells."""
    model: Optional[str] = None                  # ecommerce | saas | academy | service | subscription | marketplace | d2c | agency
    description: Optional[str] = None            # 2-3 frases: qué vende, a quién, cómo se monetiza
    value_prop: Optional[str] = None             # Propuesta de valor central en 1 frase
    target_market: Optional[str] = None          # B2C/B2B + demo + psicográfico
    revenue_streams: Optional[list[str]] = None  # ["Subscription", "Direct sales", "Courses"]


class BrandSource(BaseModel):
    """A single piece of brand context. The brand can have many sources combined."""
    id: str
    type: str                                    # "url" | "pdf" | "text" | "instagram" | "tiktok" | "reviews" | "audio_transcript"
    label: Optional[str] = None                  # Human-readable label
    url: Optional[str] = None                    # For url-type sources
    content: Optional[str] = None                # Extracted text content
    addedAt: Optional[str] = None


class BrandCompetitor(BaseModel):
    name: str
    url: Optional[str] = None                    # Their site / IG
    notes: Optional[str] = None                  # What they do well / how the brand differentiates


class StrategyAngle(BaseModel):
    name: str
    purpose: Optional[str] = None            # para qué sirve este ángulo
    examples: Optional[List[str]] = None     # piezas tipo


class StrategyMoment(BaseModel):
    when: str                                # "2027-02" o "febrero–marzo"
    what: str
    angle: Optional[str] = None              # nombre del ángulo que usa


class BrandStrategy(BaseModel):
    """Estrategia de la marca (change brand-strategy): la leen las skills con ver_marca."""
    claim: Optional[str] = None
    hashtag: Optional[str] = None
    destination: Optional[str] = None        # a dónde lleva la campaña (URL o lugar)
    enemy: Optional[str] = None
    angles: Optional[List[StrategyAngle]] = None
    calendar: Optional[List[StrategyMoment]] = None
    neverAutomate: Optional[List[str]] = None
    source: Optional[str] = None             # de dónde salió (spec, reunión…)


class LearnedRule(BaseModel):
    """Una regla aprendida de la marca (brand-integrations 4.3): lo que se corrigió tres veces."""
    text: str
    kind: Optional[str] = None               # texto, color, encuadre, tono, dato, imagen, otro
    createdAt: Optional[str] = None


class UpdateBrandRequest(BaseModel):
    name: Optional[str] = None
    brandContext: Optional[str] = None
    fonts: Optional[BrandFonts] = None
    dna: Optional[BrandDNA] = None
    designSystem: Optional[DesignSystem] = None
    business: Optional[BrandBusiness] = None
    brandSources: Optional[list[BrandSource]] = None
    competitors: Optional[list[BrandCompetitor]] = None
    customerReviews: Optional[list[str]] = None    # Plain-text reviews / testimonials
    # Link al Design System de Claude Design de la marca (studio-v2 M.5): lo arma Coevo; "" lo saca.
    designSystemUrl: Optional[str] = None
    # Archivos de trabajo de la marca (studio-v2 M.10): la lista entera, reemplaza a la anterior.
    workLinks: Optional[List[WorkLink]] = None
    # Estrategia (change brand-strategy): reemplaza la anterior entera.
    strategy: Optional[BrandStrategy] = None
    # Reglas aprendidas (brand-integrations 4.3): la lista entera, reemplaza a la anterior.
    learnedRules: Optional[List[LearnedRule]] = None
    # Qué le compra la marca a Coevo (2026-10-31): "proyectos" (encargos de la casa creativa: piezas y
    # campañas, sin calendario) o "plan" (el venture Coevo Studio: sistema mensual con calendario y publicación).
    workType: Optional[str] = None
    # Qué es la marca para Coevo (selector e Inicio): cliente · nuestra · prospecto. Sin dato = cliente.
    relation: Optional[str] = None


class GenerateCopyRequest(BaseModel):
    productName: str = ""
    tone: str = "engaging"
    platform: str = "tiktok"
    language: str = "es"
    additionalNotes: str = ""
    count: int = 1
    narrativeMode: bool = False


class RegenerateSceneRequest(BaseModel):
    scenes: List[dict]          # full script (all scenes) for context
    targetIndex: int            # which scene to rewrite
    language: str = "es"
    videoObjective: str = ""
    productName: str = ""


class AddHeygenAvatarRequest(BaseModel):
    talkingPhotoId: str
    name: str
    previewUrl: str


class ChatImage(BaseModel):
    data: str                     # base64 string OR full data: URL — backend accepts both
    mime: Optional[str] = None


class ChatMessage(BaseModel):
    role: str
    content: str
    images: Optional[List[ChatImage]] = None   # optional vision attachments per message


class ChatRequest(BaseModel):
    brandId: str
    messages: List[ChatMessage]


class SaveGenerationRequest(BaseModel):
    brandId: Optional[str] = None  # null for brand-agnostic generations (Manual Lab)
    # Campaña de la que cuelga esta corrida. Sin esto las piezas de campaña vivían
    # SOLO dentro de `campaign.pieces` y la biblioteca (Contenido) nunca las veía:
    # dos almacenes que no se cruzaban. Ver docs/campaigns.md ("tag campaignId").
    campaignId: Optional[str] = None
    toolId: str
    title: str
    type: str  # "video" | "image" | "copy"
    status: str = "completed"
    thumbnailUrl: Optional[str] = None
    outputUrl: Optional[str] = None
    scenes: Optional[List[dict]] = None
    metadata: Optional[dict] = None
    pipelineState: Optional[dict] = None  # Full pipeline: {steps, config, curationSelections}
    # Costo REAL de los modelos que consumió la corrida — lo arma `costLedger` en el
    # front y viaja acá. Shape: {usd, images, videoClips, videoSeconds, ttsChars,
    # byModel, verified}. Ver docs/negocio/pricing-credits.md.
    cost: Optional[dict] = None
    # Estado de TRABAJO (draft | in_progress | review | sent | changes | approved).
    # Distinto de `status`, que dice si la corrida terminó.
    workStatus: Optional[str] = None


# ══════════════════════════════════════════════════════════════
#  Health
# ══════════════════════════════════════════════════════════════

@app.get("/api/health")
def health():
    """Chequeo de vida (el túnel y el monitoreo). La raíz "/" es del frontend en producción."""
    return {"ok": True, "service": "coevo-studio-api"}


@app.get("/health")
def health():
    return {
        "status": "ok",
        "elevenlabs_configured": tts.is_configured(),
        "heygen_configured": heygen.is_configured(),
        "fal_configured": fal_lipsync.is_configured(),
        "openai_configured": copy_gen.is_configured(),
    }


@app.post("/api/maintenance/convert-heic")
def convert_heic_legacy():
    """
    One-shot migration — convierte HEIC/HEIF ya guardadas en disco a JPEG.
    Para los archivos viejos que se subieron antes del fix de normalización
    en upload. Recorre todos los directorios de assets, convierte los .heic/.heif
    y actualiza brands.json para que apunten al nuevo filename.

    POST porque mutate, idempotente (los que ya no son HEIC se ignoran).
    Devuelve un resumen de qué se tocó.
    """
    from services.image_utils import normalize_image_bytes as _norm
    all_brands = brands.load_brands()

    # Mapa de "campo en el brand" → directorio de archivos. Cada entrada apunta
    # a una lista de items con .filename y .imageUrl que hay que reescribir si
    # convertimos el archivo. logo (singular) se trata aparte porque no es lista.
    asset_lists = [
        ("avatars", brands.get_avatars_dir(), "/static/avatars/"),
        ("products", brands.get_products_dir(), "/static/products/"),
        ("clothing", brands.get_clothing_dir(), "/static/clothing/"),
        ("backgrounds", brands.get_backgrounds_dir(), "/static/backgrounds/"),
        ("poses", brands.get_poses_dir(), "/static/poses/"),
        ("moodboards", brands.get_moodboards_dir(), "/static/moodboards/"),
        ("lookAndFeel", brands.get_lookfeel_dir(), "/static/lookfeel/"),
        ("logos", brands.get_logos_dir(), "/static/logos/"),
    ]

    converted: list[str] = []
    skipped: list[str] = []
    errors: list[str] = []

    def _convert_one(filename: str, directory) -> str | None:
        """Convierte el archivo si es HEIC/HEIF. Devuelve el nuevo filename
        (puede ser igual si no hubo conversión) o None si hubo error."""
        if not filename:
            return filename
        suf = Path(filename).suffix.lower()
        if suf not in (".heic", ".heif"):
            return filename
        src = directory / filename
        if not src.exists():
            return None
        try:
            with open(src, "rb") as f:
                data = f.read()
            new_data, new_ext = _norm(data, filename, None)
            if new_ext.lower() == suf:
                # La conversión falló silenciosamente — pillow-heif missing capaz.
                return None
            new_filename = Path(filename).with_suffix(new_ext).name
            new_path = directory / new_filename
            with open(new_path, "wb") as f:
                f.write(new_data)
            # Borramos el original solo si el nuevo se escribió bien.
            try:
                src.unlink()
            except Exception:
                pass
            return new_filename
        except Exception as e:
            errors.append(f"{src}: {e}")
            return None

    for brand in all_brands:
        bid = brand.get("id", "?")
        # listas
        for field, directory, prefix in asset_lists:
            for item in brand.get(field, []):
                old_fn = item.get("filename")
                if not old_fn:
                    continue
                new_fn = _convert_one(old_fn, directory)
                if new_fn is None:
                    skipped.append(f"{bid}/{field}/{old_fn}")
                elif new_fn != old_fn:
                    item["filename"] = new_fn
                    item["imageUrl"] = f"{prefix}{new_fn}"
                    converted.append(f"{bid}/{field}/{old_fn} → {new_fn}")
                # Multi-image (products.images, clothing.images)
                for sub in item.get("images", []) or []:
                    sub_fn = sub.get("filename")
                    if not sub_fn:
                        continue
                    new_sub = _convert_one(sub_fn, directory)
                    if new_sub is None:
                        skipped.append(f"{bid}/{field}/{sub_fn} (extra)")
                    elif new_sub != sub_fn:
                        sub["filename"] = new_sub
                        sub["imageUrl"] = f"{prefix}{new_sub}"
                        converted.append(f"{bid}/{field}/{sub_fn} → {new_sub} (extra)")
        # logo singular (legacy)
        legacy_logo = brand.get("logo") or {}
        if isinstance(legacy_logo, dict) and legacy_logo.get("filename"):
            new_fn = _convert_one(legacy_logo["filename"], brands.get_logos_dir())
            if new_fn and new_fn != legacy_logo["filename"]:
                legacy_logo["filename"] = new_fn
                legacy_logo["imageUrl"] = f"/static/logos/{new_fn}"
                converted.append(f"{bid}/logo/{new_fn}")

    brands.save_brands(all_brands)
    return {
        "converted": converted,
        "skipped": skipped,
        "errors": errors,
        "converted_count": len(converted),
    }


# ══════════════════════════════════════════════════════════════
#  Tools System
# ══════════════════════════════════════════════════════════════

TOOLS_DIR = Path(__file__).parent / "tools"
DATA_DIR = Path(__file__).parent / "data"
TOOLS_JOBS: Dict[str, dict] = {}
# La persistencia vive en services/generations.py. El índice que se lee acá es
# LIVIANO: no trae pipelineState (era el 87% de un archivo de 462 MB). Ese campo
# vive en un archivo por generación y se hidrata solo en el endpoint de detalle.
# Para cualquier cambio usar generations_service.mutate(): lee y escribe bajo el
# mismo lock, así dos guardados simultáneos no se pisan.
_load_generations = generations_service.load_generations
_save_generations = generations_service.save_generations


def _load_registry() -> List[dict]:
    reg_path = TOOLS_DIR / "registry.json"
    if not reg_path.exists():
        return []
    with open(reg_path, "r", encoding="utf-8") as f:
        return json.load(f)


def _load_tool_config(tool_id: str) -> Optional[dict]:
    config_path = TOOLS_DIR / tool_id / "config.json"
    if not config_path.exists():
        return None
    with open(config_path, "r", encoding="utf-8") as f:
        return json.load(f)


@app.get("/api/tools")
def list_tools():
    registry = _load_registry()
    tools = []
    for entry in registry:
        # "hidden" tools are degraded: kept in the registry + their files/prompts intact,
        # just not shown in Generate. Flip the flag in registry.json to bring one back.
        if entry.get("hidden"):
            continue
        config = _load_tool_config(entry["id"])
        tools.append({**entry, **(config or {})})
    return {"tools": tools}


# ══════════════════════════════════════════════════════════════
#  Sistema de nodos (Fase 1) — catálogo + runner de grafos
#  Ver docs/producto/architecture-nodes.md. Aditivo: no toca las tools existentes.
# ══════════════════════════════════════════════════════════════

# Cachés de grafo en memoria por `cache_key` → habilita el skip-por-hash de ComfyUI
# entre requests (re-run solo del nodo que cambió). Sin cache_key = corrida fresca.
_GRAPH_CACHES: Dict[str, dict] = {}


@app.get("/api/nodes")
def list_node_primitives():
    """Catálogo de primitivas de nodo (data pura, sin `execute`). Lo consumirá el editor."""
    return {"nodes": node_system.list_nodes()}


def _sanitize_for_json(value):
    """Los outputs pueden traer bytes (audio TTS) → no serializables. Los marcamos."""
    if isinstance(value, (bytes, bytearray)):
        return {"__bytes__": len(value)}
    if isinstance(value, dict):
        return {k: _sanitize_for_json(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_sanitize_for_json(v) for v in value]
    return value


@app.post("/api/graph/run")
async def run_graph_endpoint(payload: dict = Body(...)):
    """Corre un grafo de nodos en el backend (topo sort → ejecutar → caché por hash).

    Body: { graph: {...}, brand_id?: str, cache_key?: str }
    Pasá el mismo `cache_key` entre runs para que los nodos sin cambios devuelvan cacheado.
    """
    graph = payload.get("graph")
    if not graph:
        raise HTTPException(status_code=400, detail="Falta 'graph' en el body.")

    # Validación estructural (typed ports) antes de gastar en jobs.
    errors = node_system.validate_graph(graph)
    if errors:
        raise HTTPException(status_code=400, detail={"message": "Grafo inválido", "errors": errors})

    brand = {}
    if payload.get("brand_id"):
        brand = brands.find_brand(brands.load_brands(), payload["brand_id"]) or {}

    cache_key = payload.get("cache_key")
    cache = _GRAPH_CACHES.setdefault(cache_key, {}) if cache_key else {}
    graph_inputs = payload.get("inputs") or {}

    try:
        result = await node_system.run_graph(graph, node_system.NodeContext(brand=brand), cache, graph_inputs)
    except node_system.GraphError as e:
        raise HTTPException(status_code=400, detail=f"Grafo inválido: {e}")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error corriendo el grafo: {e}")

    # No devolvemos `results` completo (puede ser pesado / bytes) — solo output + trace.
    return {
        "output_node": result["output_node"],
        "output": _sanitize_for_json(result["output"]),
        "order": result["order"],
        "trace": result["trace"],
    }


@app.get("/api/tools/{tool_id}/graph")
def get_tool_graph(tool_id: str):
    """Devuelve el grafo de una tool si existe (backend/tools/{id}/graph.json) + su validación.

    Fase 2: solo screen_mockup tiene grafo por ahora. El día que una tool corra 100% por el
    motor, este grafo ES la tool (data, no handlers)."""
    graph_path = TOOLS_DIR / tool_id / "graph.json"
    if not graph_path.exists():
        raise HTTPException(status_code=404, detail=f"La tool '{tool_id}' no tiene grafo (todavía).")
    graph = json.loads(graph_path.read_text())
    return {"graph": graph, "errors": node_system.validate_graph(graph)}


@app.get("/api/tools/{tool_id}")
def get_tool(tool_id: str):
    reg_entry = next((t for t in _load_registry() if t["id"] == tool_id), None)
    if not reg_entry:
        raise HTTPException(status_code=404, detail=f"Tool '{tool_id}' not found")
    config = _load_tool_config(tool_id) or {}
    return {**reg_entry, **config}


@app.post("/api/tools/{tool_id}/run")
async def run_tool(tool_id: str):
    config = _load_tool_config(tool_id)
    if not config:
        raise HTTPException(status_code=404, detail=f"Tool '{tool_id}' not found")

    script_path = TOOLS_DIR / tool_id / config.get("script", "run.py")
    if not script_path.exists():
        raise HTTPException(status_code=404, detail=f"Script not found for tool '{tool_id}'")

    job_id = str(uuid.uuid4())[:12]
    TOOLS_JOBS[job_id] = {"id": job_id, "tool_id": tool_id, "status": "running", "result": None, "error": None}

    async def _execute():
        try:
            proc = await asyncio.create_subprocess_exec(
                "python", str(script_path),
                stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE,
                cwd=str(TOOLS_DIR / tool_id),
            )
            stdout, stderr = await proc.communicate()
            if proc.returncode == 0:
                TOOLS_JOBS[job_id]["status"] = "completed"
                try:
                    TOOLS_JOBS[job_id]["result"] = json.loads(stdout.decode())
                except json.JSONDecodeError:
                    TOOLS_JOBS[job_id]["result"] = stdout.decode()
            else:
                TOOLS_JOBS[job_id]["status"] = "failed"
                TOOLS_JOBS[job_id]["error"] = stderr.decode()[:500]
        except Exception as e:
            TOOLS_JOBS[job_id]["status"] = "failed"
            TOOLS_JOBS[job_id]["error"] = str(e)[:500]

    asyncio.create_task(_execute())
    return {"job_id": job_id, "status": "running"}


@app.get("/api/tools/jobs/{job_id}")
def get_job_status(job_id: str):
    job = TOOLS_JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job


# ══════════════════════════════════════════════════════════════
#  Brand CRUD
# ══════════════════════════════════════════════════════════════

# ══════════════════════════════════════════════════════════════
#  Campaigns API — contenedor por marca (ver docs/campaigns.md)
# ══════════════════════════════════════════════════════════════

class CampaignCreateRequest(BaseModel):
    brandId: str
    name: str = "Proyecto sin nombre"
    brief: str = ""
    productIds: list[str] = []
    moodboardId: Optional[str] = None
    poseId: Optional[str] = None
    avatarId: Optional[str] = None
    clothingIds: list[str] = []
    backgroundId: Optional[str] = None
    lookFeelId: Optional[str] = None
    # Preset de iluminación del SISTEMA (ver /api/system/lighting). No es un asset
    # de la marca: el id referencia data/system/lighting.json.
    lightingId: Optional[str] = None
    moodBoard: Optional[str] = None   # nombre del tablero de Pinterest usado como moodboard
    shotPlan: str = "ai"
    customShots: list[str] = []
    variationsPerShot: int = 1
    aspectRatios: list[str] = ["9:16"]
    resolution: str = "2K"
    source: str = "agency"      # "agency" | "portal"
    requestedBy: Optional[str] = None


@app.get("/api/campaigns")
def list_campaigns(brandId: Optional[str] = None):
    """Lista campañas. Si viene brandId, filtra por marca (el caso normal)."""
    items = campaigns_service.load_campaigns()
    if brandId:
        items = [c for c in items if c.get("brandId") == brandId]
    # Más nuevas primero.
    items = sorted(items, key=lambda c: c.get("createdAt", ""), reverse=True)
    return {"campaigns": items}


@app.post("/api/campaigns")
def create_campaign(req: CampaignCreateRequest):
    if not req.brandId:
        raise HTTPException(status_code=400, detail="brandId requerido")
    items = campaigns_service.load_campaigns()
    campaign = campaigns_service.new_campaign(req.model_dump())
    items.append(campaign)
    campaigns_service.save_campaigns(items)
    return campaign


@app.get("/api/campaigns/{campaign_id}")
def get_campaign(campaign_id: str):
    items = campaigns_service.load_campaigns()
    campaign = campaigns_service.find_campaign(items, campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaña no encontrada")
    return campaign


@app.patch("/api/campaigns/{campaign_id}")
def update_campaign(campaign_id: str, patch: dict = Body(...)):
    items = campaigns_service.load_campaigns()
    campaign = campaigns_service.find_campaign(items, campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaña no encontrada")
    try:
        campaigns_service.apply_update(campaign, patch)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    campaigns_service.save_campaigns(items)
    return campaign


# ── Material subido a un pedido ───────────────────────────────
#  Un pedido no es solo lo que generan NUESTRAS tools. A veces el video sale de otro lado
#  (más barato, o porque el cliente lo mandó) y tiene que poder vivir en el mismo lugar.
#  Sin esto, la app obliga a que todo pase por sus generadores — y limita en vez de servir.

_campaign_uploads_dir = DATA_DIR / "campaign_uploads"
_campaign_uploads_dir.mkdir(parents=True, exist_ok=True)
app.mount("/static/campaign-uploads", StaticFiles(directory=str(_campaign_uploads_dir)), name="campaign-uploads")

_VIDEO_EXT = {".mp4", ".mov", ".webm", ".m4v"}
_IMAGE_EXT = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".heic", ".heif"}


# Tipos de input que una campaña puede tener propios. Espejan los assets del
# Brand Kit, pero viven DENTRO de la campaña.
_INPUT_TYPES = {"clothing", "avatar", "product", "background",
                "pose", "moodboard", "lookfeel", "reference",
                "plano"}   # referencias de cámara/encuadre de la campaña (studio-v2 §15)


@app.post("/api/campaigns/{campaign_id}/inputs")
async def upload_campaign_inputs(
    campaign_id: str,
    files: list[UploadFile] = File(...),
    type: str = Form("reference"),
):
    """Sube INPUTS propios de la campaña (prendas, modelos, refs) sin tocar el Brand Kit.

    Distinto de /uploads, que sube PIEZAS (entregables). Esto es material de
    entrada: la prenda con la que se genera, no el resultado.

    Por qué no van al Brand Kit: no todo lo que entra a una campaña merece
    quedar como asset permanente de la marca — una prenda suelta que mandó el
    cliente, una referencia de una sola vez. Guardarlo todo ensucia el Brand Kit.

    Por qué SÍ quedan registrados en la campaña: si la campaña solo guardara IDs
    del Brand Kit, borrar esa prenda dejaría la campaña vieja apuntando a nada.
    Con el archivo copiado acá, se puede volver al dashboard, abrir la campaña y
    ver con qué se generó, aunque el asset original ya no exista.
    """
    if type not in _INPUT_TYPES:
        raise HTTPException(status_code=400, detail=f"Tipo inválido: {type}")

    items = campaigns_service.load_campaigns()
    campaign = campaigns_service.find_campaign(items, campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaña no encontrada")

    added = []
    for f in files:
        if not f or not f.filename:
            continue
        ext = os.path.splitext(f.filename)[1].lower()
        if ext not in _IMAGE_EXT:
            raise HTTPException(status_code=400, detail=f"Los inputs deben ser imágenes: {f.filename}")
        data = await f.read()
        if len(data) > 50 * 1024 * 1024:
            raise HTTPException(status_code=400, detail=f"{f.filename} pesa más de 50MB")

        name = f"in_{campaign_id}_{uuid.uuid4().hex[:8]}{ext}"
        with open(_campaign_uploads_dir / name, "wb") as out:
            out.write(data)

        added.append({
            "id": f"cin_{uuid.uuid4().hex[:8]}",
            "url": f"/static/campaign-uploads/{name}",
            "type": type,
            # Nombre legible = el del archivo sin extensión. Sirve para el prompt.
            "name": os.path.splitext(f.filename)[0][:80],
            "filename": f.filename,
            "uploadedAt": _dt.datetime.now(_dt.timezone.utc).isoformat(),
        })

    if not added:
        raise HTTPException(status_code=400, detail="No llegó ningún archivo")

    campaign["inputs"] = (campaign.get("inputs") or []) + added
    campaigns_service.apply_update(campaign, {"inputs": campaign["inputs"]})
    campaigns_service.save_campaigns(items)
    return {"inputs": added}


@app.delete("/api/campaigns/{campaign_id}/inputs/{input_id}")
def delete_campaign_input(campaign_id: str, input_id: str):
    """Saca un input de la campaña y borra su archivo.

    Solo aplica a inputs propios de la campaña — los assets del Brand Kit se
    des-seleccionan, no se borran desde acá.
    """
    items = campaigns_service.load_campaigns()
    campaign = campaigns_service.find_campaign(items, campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaña no encontrada")

    inputs = campaign.get("inputs") or []
    item = next((i for i in inputs if i.get("id") == input_id), None)
    if not item:
        raise HTTPException(status_code=404, detail="Input no encontrado")

    fname = (item.get("url") or "").rsplit("/", 1)[-1]
    if fname:
        fpath = _campaign_uploads_dir / fname
        if fpath.exists() and fpath.is_file():
            fpath.unlink()

    campaign["inputs"] = [i for i in inputs if i.get("id") != input_id]
    campaigns_service.apply_update(campaign, {"inputs": campaign["inputs"]})
    campaigns_service.save_campaigns(items)
    return {"ok": True}


@app.post("/api/campaigns/{campaign_id}/uploads")
async def upload_campaign_pieces(campaign_id: str, files: list[UploadFile] = File(...)):
    """Sube material propio a un pedido. Se guarda como pieza más, marcada `upload`.

    Las piezas subidas llevan `cost: 0` a propósito: no las pagamos nosotros, y mezclarlas
    con las generadas rompería el costo por pieza.
    """
    items = campaigns_service.load_campaigns()
    campaign = campaigns_service.find_campaign(items, campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaña no encontrada")

    added = []
    for f in files:
        if not f or not f.filename:
            continue
        ext = os.path.splitext(f.filename)[1].lower()
        if ext in _VIDEO_EXT:
            kind = "video"
        elif ext in _IMAGE_EXT:
            kind = "image"
        else:
            raise HTTPException(status_code=400, detail=f"Formato no soportado: {ext or f.filename}")

        data = await f.read()
        if len(data) > 200 * 1024 * 1024:
            raise HTTPException(status_code=400, detail=f"{f.filename} pesa más de 200MB")

        name = f"{campaign_id}_{uuid.uuid4().hex[:8]}{ext}"
        with open(_campaign_uploads_dir / name, "wb") as out:
            out.write(data)

        added.append({
            "id": f"up_{uuid.uuid4().hex[:8]}",
            "url": f"/static/campaign-uploads/{name}",
            "type": kind,
            "aspectRatio": "",
            "prompt": f.filename,
            "status": "done",
            # De dónde salió: "upload" no lo generamos nosotros y no cuesta.
            "source": "upload",
        })

    if not added:
        raise HTTPException(status_code=400, detail="No llegó ningún archivo")

    campaign["pieces"] = (campaign.get("pieces") or []) + added
    campaigns_service.apply_update(campaign, {"pieces": campaign["pieces"]})
    campaigns_service.save_campaigns(items)
    return {"added": added, "campaign": campaign}


class PlanRequest(BaseModel):
    brandId: str
    brief: str = ""
    # Lo que el usuario ya tocó a mano. Se le pasa al modelo como contexto.
    hints: Optional[dict] = None


@app.post("/api/campaigns/brief-from-file")
async def brief_from_file(file: UploadFile = File(...)):
    """Extrae el texto de un brief adjunto (PDF o texto plano).

    El brief de campaña casi siempre llega como PDF del cliente. Antes había que
    leerlo y transcribirlo a mano al campo de texto; ahora se adjunta y el
    intérprete trabaja sobre eso.
    """
    if not file.filename:
        raise HTTPException(status_code=400, detail="Archivo sin nombre")

    name = file.filename.lower()
    content = await file.read()
    if len(content) > 20 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="El archivo supera los 20MB")

    if name.endswith(".pdf"):
        from PyPDF2 import PdfReader
        try:
            reader = PdfReader(io.BytesIO(content))
            text = "\n\n".join(t.strip() for t in (pg.extract_text() for pg in reader.pages) if t)
        except Exception as e:
            raise HTTPException(status_code=422, detail=f"No se pudo leer el PDF: {str(e)[:160]}")
    elif name.endswith((".txt", ".md")):
        text = content.decode("utf-8", errors="replace")
    else:
        raise HTTPException(status_code=400, detail="Formato no soportado — subí un PDF, .txt o .md")

    # Los PDFs traen caracteres de control y espaciado roto.
    text = "".join(c for c in text if c.isprintable() or c in "\n\t ").strip()
    text = re.sub(r"\n{3,}", "\n\n", text)
    if not text:
        raise HTTPException(status_code=422, detail="El archivo no tiene texto legible")

    return {"filename": file.filename, "text": text[:40_000], "chars": len(text)}


class DirectionRequest(BaseModel):
    moodboardUrl: Optional[str] = None
    moodboardUrls: List[str] = []   # un tablero entero como moodboard (se leen hasta 8)
    lightingUrl: Optional[str] = None
    brief: str = ""
    # La campaña tiene fondo propio: el análisis no debe proponer entorno.
    fixedBackground: bool = False


@app.post("/api/campaigns/direction")
async def campaign_direction_endpoint(req: DirectionRequest):
    """Dirección creativa: lee moodboard + referencia de luz (+ brief) ANTES de generar.

    Devuelve paleta, estilo, entorno, pose, mood y luz. No genera imágenes. Nunca
    responde 500 por un fallo del análisis: devuelve {ok: false, reason} para que la
    pantalla lo avise y degrade. Ver openspec/specs/campaigns.
    """
    from services import campaign_direction
    return await campaign_direction.build_direction(req.moodboardUrl, req.lightingUrl, req.brief, req.fixedBackground,
                                                   moodboard_urls=req.moodboardUrls)


@app.post("/api/campaigns/plan")
async def plan_campaign_endpoint(req: PlanRequest):
    """Lee un brief y devuelve el pedido armado: assets, formatos y tomas.

    No necesita que la campaña exista — se usa desde el formulario, mientras se
    escribe. Solo PROPONE: no crea nada, no genera nada, no gasta nada.
    """
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, req.brandId)
    if not brand:
        raise HTTPException(status_code=404, detail="Marca no encontrada")

    if not campaign_planner.is_configured():
        raise HTTPException(status_code=503, detail="Falta GEMINI_API_KEY para poder interpretar el pedido")

    return await campaign_planner.plan_campaign(brand, req.brief, req.hints)


@app.delete("/api/campaigns/{campaign_id}")
def delete_campaign(campaign_id: str):
    items = campaigns_service.load_campaigns()
    if not campaigns_service.find_campaign(items, campaign_id):
        raise HTTPException(status_code=404, detail="Campaña no encontrada")
    items = [c for c in items if c.get("id") != campaign_id]
    campaigns_service.save_campaigns(items)
    return {"ok": True}


@app.get("/api/brands")
def list_brands(request: Request):
    # Un cliente sólo ve sus marcas (services/roles.py).
    return {"brands": [_brand_for(request, b) for b in brands.load_brands() if can_see_brand(request, b["id"])]}


@app.post("/api/brands")
def create_brand(req: CreateBrandRequest):
    all_brands = brands.load_brands()
    brand_id = brands.slugify(req.name)
    if brands.find_brand(all_brands, brand_id):
        raise HTTPException(status_code=409, detail=f"Brand '{brand_id}' already exists")

    brand = {
        "id": brand_id, "name": req.name, "brandContext": req.brandContext,
        "avatars": [], "voicePresets": [],
    }
    all_brands.append(brand)
    brands.save_brands(all_brands)
    return brand


@app.get("/api/brands/{brand_id}")
def get_brand(brand_id: str, request: Request):
    if not can_see_brand(request, brand_id):
        raise HTTPException(status_code=404, detail="Brand not found")
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    return _brand_for(request, brand)


@app.patch("/api/brands/{brand_id}")
def update_brand(brand_id: str, req: UpdateBrandRequest):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    if req.name is not None:
        brand["name"] = req.name
    if req.brandContext is not None:
        brand["brandContext"] = req.brandContext
    if req.fonts is not None:
        brand["fonts"] = req.fonts.model_dump(exclude_none=True)
    if req.dna is not None:
        brand["dna"] = req.dna.model_dump(exclude_none=True)
    if req.designSystem is not None:
        brand["designSystem"] = req.designSystem.model_dump(exclude_none=True)
    if req.business is not None:
        brand["business"] = req.business.model_dump(exclude_none=True)
    if req.brandSources is not None:
        brand["brandSources"] = [s.model_dump(exclude_none=True) for s in req.brandSources]
    if req.competitors is not None:
        brand["competitors"] = [c.model_dump(exclude_none=True) for c in req.competitors]
    if req.customerReviews is not None:
        brand["customerReviews"] = req.customerReviews
    if req.designSystemUrl is not None:
        url = req.designSystemUrl.strip()
        if url and not url.startswith("https://claude.ai/"):
            raise HTTPException(status_code=400, detail="El design system tiene que ser un link de claude.ai")
        if url:
            brand["designSystemUrl"] = url
        else:
            brand.pop("designSystemUrl", None)
    if req.workLinks is not None:
        links = []
        for l in req.workLinks:
            url, title = l.url.strip(), l.title.strip()
            if not url.startswith("https://"):
                raise HTTPException(status_code=400, detail=f"«{title or url}»: el link tiene que empezar con https://")
            if not title:
                raise HTTPException(status_code=400, detail="Cada archivo necesita un nombre")
            links.append({"id": l.id or f"wl_{uuid.uuid4().hex[:10]}", "title": title,
                          "kind": l.kind if l.kind in WORK_LINK_KINDS else "otro", "url": url, "client": bool(l.client)})
        brand["workLinks"] = links
    if req.strategy is not None:
        st = req.strategy.model_dump(exclude_none=True)
        if st:
            brand["strategy"] = {**st, "updatedAt": _dt.datetime.now(_dt.timezone.utc).isoformat()}
        else:
            brand.pop("strategy", None)   # {} la saca
    if req.workType is not None:
        if req.workType not in ("proyectos", "plan"):
            raise HTTPException(status_code=400, detail="workType: proyectos o plan")
        brand["workType"] = req.workType
    if req.relation is not None:
        if req.relation not in ("cliente", "nuestra", "prospecto"):
            raise HTTPException(status_code=400, detail="relation: cliente, nuestra o prospecto")
        brand["relation"] = req.relation
    if req.learnedRules is not None:
        now = _dt.datetime.now(_dt.timezone.utc).isoformat()
        brand["learnedRules"] = [{**r.model_dump(exclude_none=True), "text": r.text.strip(), "createdAt": r.createdAt or now}
                                 for r in req.learnedRules if r.text.strip()]
    brands.save_brands(all_brands)
    return brand


@app.post("/api/brands/{brand_id}/guidance/url")
async def add_guidance_from_url(brand_id: str, req: dict):
    """Scrape a URL and append extracted text to brand guidance."""
    from bs4 import BeautifulSoup

    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")

    url = req.get("url", "").strip()
    if not url:
        raise HTTPException(status_code=400, detail="URL is required")

    try:
        async with httpx.AsyncClient(timeout=30, follow_redirects=True) as client:
            res = await client.get(url, headers={"User-Agent": "Mozilla/5.0"})
        if res.status_code != 200:
            raise Exception(f"HTTP {res.status_code}")
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Failed to fetch URL: {str(e)[:200]}")

    soup = BeautifulSoup(res.text, "html.parser")
    # Remove non-content elements
    for tag in soup(["script", "style", "nav", "footer", "header", "aside", "noscript", "form", "iframe", "svg"]):
        tag.decompose()

    # Drop common UI/cart/checkout chrome by class/id keywords
    UI_KEYWORDS = [
        "cart", "carrito", "checkout", "menu", "navigation", "breadcrumb", "cookie",
        "newsletter", "popup", "modal", "social-icons", "share-buttons", "footer",
        "header", "sidebar", "drawer", "minicart",
    ]
    for el in list(soup.find_all(True)):
        attrs_text = " ".join([
            (el.get("class") and " ".join(el.get("class"))) or "",
            el.get("id") or "",
            el.get("role") or "",
            el.get("aria-label") or "",
        ]).lower()
        if any(kw in attrs_text for kw in UI_KEYWORDS):
            el.decompose()

    # Prefer the main content area if there is one
    main = soup.find("main") or soup.find(role="main") or soup.find("article") or soup
    raw_text = main.get_text(separator="\n", strip=True)

    # Filter out obvious noise lines (cart text, currency placeholders, "loading...", short fragments)
    NOISE_PATTERNS = [
        "carrito de compras", "agregado al carrito", "cookies", "código postal",
        "calcular envío", "no tenemos más stock", "$0,00", "ver carrito",
        "iniciar sesión", "crear cuenta", "navegando por este sitio",
    ]
    cleaned_lines = []
    seen = set()
    for line in raw_text.split("\n"):
        s = line.strip()
        if not s or len(s) < 3:
            continue
        sl = s.lower()
        # skip lines that match common noise
        if any(p in sl for p in NOISE_PATTERNS):
            continue
        # skip pure currency/numbers/single-char lines
        if all(c in "0123456789.,$ " for c in s):
            continue
        # dedupe lines (cart text often repeats)
        if s in seen:
            continue
        seen.add(s)
        cleaned_lines.append(s)

    text = "\n".join(cleaned_lines)[:15000].strip()

    if not text:
        raise HTTPException(status_code=422, detail="No content text found at URL after cleanup")

    # Dedupe at the URL level — if the URL was already added, replace its block instead of duplicating.
    current = brand.get("brandContext", "") or ""
    source_marker = f"[Source: {url}]"
    if source_marker in current:
        # Replace the previous block from this same URL
        import re as _re
        pattern = _re.compile(rf"\n*---\n*\[Source: {_re.escape(url)}\][\s\S]*?(?=\n*---\n*\[Source:|$)")
        current = pattern.sub("", current).strip()

    separator = "\n\n---\n\n" if current else ""
    brand["brandContext"] = current + separator + f"[Source: {url}]\n{text}"
    brands.save_brands(all_brands)
    return {"added_chars": len(text), "brand": brand}


@app.post("/api/brands/{brand_id}/guidance/pdf")
async def add_guidance_from_pdf(brand_id: str, file: UploadFile = File(...)):
    """Upload a PDF and append extracted text to brand guidance."""
    from PyPDF2 import PdfReader

    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")

    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="File must be a PDF")

    content = await file.read()
    if len(content) > 20 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="PDF too large (max 20MB)")

    try:
        reader = PdfReader(io.BytesIO(content))
        pages_text = []
        for page in reader.pages:
            t = page.extract_text()
            if t:
                pages_text.append(t.strip())
        text = "\n\n".join(pages_text)
    except Exception as e:
        raise HTTPException(status_code=422, detail=f"Failed to parse PDF: {str(e)[:200]}")

    if not text.strip():
        raise HTTPException(status_code=422, detail="No text content found in PDF")

    # Sanitize: PDFs often produce control chars, weird whitespace, broken ligatures.
    # Remove non-printable chars except common whitespace.
    import re as _re
    text = _re.sub(r"[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]", "", text)
    # Collapse runs of 3+ newlines to 2
    text = _re.sub(r"\n{3,}", "\n\n", text)
    # Collapse runs of spaces
    text = _re.sub(r" {2,}", " ", text)

    # Limit to ~25000 chars (was 15000 — many brand books are longer)
    text = text[:25000].strip()

    current = brand.get("brandContext", "")
    separator = "\n\n---\n\n" if current else ""
    brand["brandContext"] = current + separator + f"[Source: {file.filename}]\n{text}"
    brands.save_brands(all_brands)
    return {"added_chars": len(text), "pages": len(reader.pages), "brand": brand}


@app.post("/api/brands/{brand_id}/generate-dna")
async def generate_brand_dna(brand_id: str):
    """Analyze brand context with Gemini and extract structured Brand DNA."""
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")

    # Combine all available sources for richer extraction
    parts: list[str] = []
    base_context = brand.get("brandContext", "").strip()
    if base_context:
        parts.append("=== BRAND SYSTEM ===\n" + base_context)
    for src in brand.get("brandSources", []):
        body = src.get("content") or src.get("url") or ""
        if body:
            parts.append(f"=== SOURCE: {src.get('label') or src.get('type')} ===\n{body}")
    reviews = brand.get("customerReviews", [])
    if reviews:
        parts.append("=== CUSTOMER REVIEWS (real customer voice — extract real-world tone from here) ===\n" + "\n---\n".join(reviews))
    business = brand.get("business", {})
    if business.get("model") or business.get("description"):
        biz_lines = []
        if business.get("model"): biz_lines.append(f"Model: {business['model']}")
        if business.get("description"): biz_lines.append(f"Description: {business['description']}")
        if business.get("value_prop"): biz_lines.append(f"Value prop: {business['value_prop']}")
        if business.get("target_market"): biz_lines.append(f"Target: {business['target_market']}")
        parts.append("=== BUSINESS ===\n" + "\n".join(biz_lines))

    if not parts:
        raise HTTPException(status_code=400, detail="Brand has no context yet. Add Brand System, a source, or business info first.")

    full_context = ("\n\n".join(parts))[:50000]  # 50k cap (was 10k)

    # Include product/avatar info if available
    extras = []
    for p in brand.get("products", []):
        if p.get("name"):
            extras.append(f"Product: {p['name']} — {p.get('description', '')}")
    for a in brand.get("avatars", []):
        if a.get("name"):
            extras.append(f"Avatar/Model: {a['name']} — {a.get('description', '')}")
    extra_context = "\n".join(extras) if extras else ""

    system_prompt = """Sos un estratega de marca senior. Analizá TODA la información de la marca abajo (puede tener múltiples fuentes: web, IG, brand book, reviews, business) y extraé un Brand DNA estructurado.

BRAND CONTEXT:
""" + full_context + """

""" + (f"ASSETS:\n{extra_context}\n\n" if extra_context else "") + """━━━ REGLA CRÍTICA DE IDIOMA ━━━
1. DETECTÁ el idioma natural de la marca (ej: español rioplatense, español neutro, inglés, portugués) leyendo el Brand Context.
2. Respondé TODOS los campos de TEXTO en EL MISMO idioma de la marca.
3. NUNCA mezcles idiomas. Si la marca es argentina y vos respondés "Practical, no-nonsense friend" eso está MAL — debe ser "Un amigo práctico que va al grano".
4. Excepciones que SIEMPRE quedan en su forma estándar:
   - "tone" adjetivos: en idioma de la marca (ej: ["natural", "cercano", "directo"])
   - "business.model": SIEMPRE en inglés (es enum técnico — ecommerce/saas/academy/service/subscription/marketplace/d2c/agency)
   - "suggested_fonts": SIEMPRE nombres reales de Google Fonts (ej: "Playfair Display", "Inter")

Respondé con SOLO un objeto JSON:
{
  "colors": [
    {"name": "nombre del color en idioma de la marca", "hex": "#hexcode", "usage": "uso en idioma de la marca"},
    {"name": "...", "hex": "#hex", "usage": "..."}
  ],
  "tone": ["adjetivo1", "adjetivo2", "adjetivo3"],
  "audience": "Descripción del target — demografía, psicografía, 2-3 oraciones EN EL IDIOMA DE LA MARCA",
  "keywords": ["palabra1", "palabra2", "..."],
  "personality": "2-3 oraciones describiendo la personalidad de la marca como si fuera una persona, EN EL IDIOMA DE LA MARCA",
  "competitors": ["Competidor 1", "Competidor 2"],
  "unique_value": "1-2 oraciones — qué hace única a esta marca, EN EL IDIOMA DE LA MARCA",
  "forbidden_words": ["palabra1 que la marca NUNCA usa", "palabra2"],
  "business": {
    "model": "ecommerce | saas | academy | service | subscription | marketplace | d2c | agency",
    "description": "2-3 oraciones EN EL IDIOMA DE LA MARCA: qué vende, a quién, cómo se monetiza. Concreto, sin jerga corporativa.",
    "value_prop": "1 oración EN EL IDIOMA DE LA MARCA: por qué alguien compra.",
    "target_market": "B2C/B2B + demo + psicográfico. 1-2 oraciones EN EL IDIOMA DE LA MARCA.",
    "revenue_streams": ["Stream 1 EN IDIOMA DE LA MARCA", "Stream 2"]
  },
  "suggested_fonts": {
    "headline": "Nombre real de Google Font",
    "body": "Nombre real de Google Font"
  }
}

Reglas adicionales:
- Extraé hex codes desde cualquier color mencionado. Los hex codes son CRÍTICOS.
- Si no hay colores explícitos, INFERILOS desde la industria y el tono.
- Tone: 3-5 adjetivos sobre cómo comunica la marca.
- Audiencia: específica, nunca genérica.
- forbidden_words: extraé palabras prohibidas EXPLÍCITAS del brand book (ej: "revolucionario", "powered by AI"). Si no hay, devolvé [].
- Competidores: nombres concretos. Si no se mencionan, inferí desde la industria — pero CON NOMBRES REALES, no descripciones genéricas como "Local basic apparel stores".
- Si hay reviews de clientes, infería el tono desde AHÍ — esa es la voz real.
- business.model: SIEMPRE elegí el más cercano de la lista (en inglés porque es enum técnico).
- business: si no está explícito, INFERILO del contexto (productos, web copy, target).

EJEMPLO de respuesta correcta para una marca argentina (Taller Santa Clara):
{
  "tone": ["natural", "directo", "canchero", "orgánico"],
  "audience": "Argentinos 18-35 que buscan ropa funcional para todos los días sin gastar en branding. Priorizan el precio y la calidad consistente sobre las modas.",
  "personality": "Un amigo del barrio que te dice las cosas como son. Sin vueltas, sin esfuerzo, con humor seco. Te muestra lo que hay y te deja decidir.",
  "unique_value": "Remeras lisas de calidad consistente al precio más bajo del mercado. Una decisión inteligente, no una compra de marca.",
  "competitors": ["Bazar Americano", "Mistral", "Yagmour", "AY Not Dead"],
  ...
}"""

    content = ""
    try:
        print(f"[brand-dna] Sending {len(full_context)} chars of context to Gemini...")
        content = await copy_gen._call_gemini(system_prompt, "Generá el Brand DNA ahora.")
        content = content.strip()
        if content.startswith("```json"):
            content = content.replace("```json", "").replace("```", "").strip()
        elif content.startswith("```"):
            content = content.replace("```", "").strip()

        dna = json.loads(content)

        # Pull out business + fonts before saving DNA proper
        extracted_business = dna.pop("business", None) if isinstance(dna.get("business"), dict) else None
        extracted_fonts = dna.pop("suggested_fonts", None) if isinstance(dna.get("suggested_fonts"), dict) else None

        # Save to brand
        brand["dna"] = dna
        if extracted_fonts:
            brand["fonts"] = extracted_fonts
        if extracted_business:
            # Merge: don't blow away manual edits if the user already set business fields
            existing = brand.get("business", {}) or {}
            merged = {**extracted_business, **{k: v for k, v in existing.items() if v}}
            brand["business"] = merged
        brands.save_brands(all_brands)

        return {"dna": dna, "fonts": brand.get("fonts"), "business": brand.get("business"), "brand": brand}
    except json.JSONDecodeError as e:
        print(f"[brand-dna] JSON parse failed: {e}")
        print(f"[brand-dna] Raw response (first 1500 chars):\n{content[:1500]}")
        raise HTTPException(status_code=502, detail=f"Gemini devolvió JSON inválido. Probá de nuevo. Detalles en consola del backend.")
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=502, detail=f"Gemini error: {str(e)[:300]}")


@app.post("/api/brands/{brand_id}/extract-design-system")
async def extract_design_system(brand_id: str):
    """Analyze brand context with Gemini and extract structured Design System for image/video tools."""
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")

    # Combine all available sources: Brand System + extra brand sources + reviews + competitors
    parts: list[str] = []
    base_context = brand.get("brandContext", "").strip()
    if base_context:
        parts.append("=== BRAND SYSTEM (main document) ===\n" + base_context)
    for src in brand.get("brandSources", []):
        label = src.get("label") or src.get("type", "source")
        body = src.get("content") or src.get("url") or ""
        if body:
            parts.append(f"=== SOURCE: {label} ({src.get('type')}) ===\n{body}")
    reviews = brand.get("customerReviews", [])
    if reviews:
        parts.append("=== CUSTOMER REVIEWS (real customer voice) ===\n" + "\n---\n".join(reviews))
    competitors = brand.get("competitors", [])
    if competitors:
        comp_lines = [f"- {c.get('name')}: {c.get('notes', '')}" for c in competitors]
        parts.append("=== COMPETITORS (for differentiation) ===\n" + "\n".join(comp_lines))
    business = brand.get("business", {})
    if business.get("model") or business.get("description"):
        biz_lines = []
        if business.get("model"): biz_lines.append(f"Model: {business['model']}")
        if business.get("description"): biz_lines.append(f"Description: {business['description']}")
        if business.get("value_prop"): biz_lines.append(f"Value prop: {business['value_prop']}")
        if business.get("target_market"): biz_lines.append(f"Target: {business['target_market']}")
        parts.append("=== BUSINESS ===\n" + "\n".join(biz_lines))

    if not parts:
        raise HTTPException(status_code=400, detail="La marca no tiene contexto todavía. Cargá Brand System, una fuente, o el modelo de negocio primero.")

    full_context = "\n\n".join(parts)
    # Increased budget to 50k chars (was 12k) — Brand System docs can be long.
    truncated_context = full_context[:50000]

    system_prompt = """Sos un director creativo experto en identidad visual de marca. Analizá TODO el contexto (puede tener múltiples fuentes: web, IG, brand book, reviews, competidores) y extraé el sistema de diseño visual — solo la parte que sirve para guiar la generación de imágenes y videos.

BRAND CONTEXT:
""" + truncated_context + """

━━━ REGLA CRÍTICA DE IDIOMA ━━━
DETECTÁ el idioma natural de la marca (español rioplatense / español neutro / inglés / portugués) y respondé TODOS los campos de TEXTO en ESE idioma. Si la marca es argentina, respondé en español rioplatense (voseo si aplica). NUNCA mezcles idiomas.

Respondé con SOLO un objeto JSON:
{
  "photoStyle": "2-4 oraciones describiendo el estilo visual general (lifestyle, editorial, documental, cartoon, etc.) — qué tipo de imágenes representan la marca",
  "composition": "1-3 oraciones sobre reglas de composición, framing, cómo se muestra el producto, integración en escena",
  "colorTreatment": "1-2 oraciones sobre tratamiento de color: saturación, filtros, color grading, contraste",
  "lighting": "1-2 oraciones sobre dirección de iluminación: natural, estudio, cálida, dramática, etc.",
  "visualDos": ["cosa1 que SIEMPRE se muestra", "cosa2", "cosa3"],
  "visualDonts": ["cosa1 que NUNCA se muestra", "cosa2", "cosa3"],
  "references": "1-2 oraciones mencionando marcas o referencias visuales admiradas, si se mencionan en el brief",
  "casting": "1-2 oraciones sobre cómo se ven los modelos típicos de la marca (edad, tipo, expresión, vestimenta)",
  "preferred_locations": ["locación tipo 1", "locación tipo 2", "locación tipo 3"],
  "product_presentation": "1-2 oraciones sobre cómo se muestra típicamente el producto (hero shot, lifestyle, detalle, packaging, etc.)",
  "motion_rules": "1-2 oraciones sobre ritmo y cámara para video (corte rápido tipo TikTok, plano sostenido editorial, dolly, handheld, etc.)"
}

Reglas:
- Extraé SOLO lo visual/fotográfico/operacional para producción. No voz, no messaging.
- Si el documento no menciona algo explícitamente, inferilo del posicionamiento e industria.
- visualDos y visualDonts: 3-5 items cada uno, concretos y accionables para un generador de imágenes.
- preferred_locations: 2-4 tipos de locación que sean coherentes con la marca.
- Mantené cada campo conciso — van a inyectarse en prompts."""

    content = ""
    try:
        print(f"[design-system] Sending {len(truncated_context)} chars of context to Gemini...")
        content = await copy_gen._call_gemini(system_prompt, "Extraé el design system ahora.")
        content = content.strip()
        if content.startswith("```json"):
            content = content.replace("```json", "").replace("```", "").strip()
        elif content.startswith("```"):
            content = content.replace("```", "").strip()

        design_system = json.loads(content)
        brand["designSystem"] = design_system
        brands.save_brands(all_brands)

        return {"designSystem": design_system, "brand": brand}
    except json.JSONDecodeError as e:
        print(f"[design-system] JSON parse failed: {e}")
        print(f"[design-system] Raw response (first 1500 chars):\n{content[:1500]}")
        raise HTTPException(status_code=502, detail=f"Gemini devolvió JSON inválido. Probá de nuevo. Detalles en consola del backend.")
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=502, detail=f"Gemini error: {str(e)[:300]}")


# ── Agente de marca (services/brand_agent.py · studio-v2 M.3) ────────────────
class BrandAgentIn(BaseModel):
    web: Optional[str] = None
    instagram: Optional[str] = None


@app.post("/api/brands/{brand_id}/agente")
async def brand_agent_start(brand_id: str, req: BrandAgentIn):
    """Arranca el agente: lee web + Instagram y propone los bloques (no pisa lo cargado)."""
    from services import brand_agent
    b = brands.find_brand(brands.load_brands(), brand_id)
    if not b:
        raise HTTPException(status_code=404, detail="Brand not found")
    if not (req.web or req.instagram):
        raise HTTPException(status_code=400, detail="Pasale al agente la web o el Instagram de la marca.")
    return brand_agent.start(brand_id, (req.web or "").strip() or None, (req.instagram or "").strip() or None)


@app.get("/api/brands/{brand_id}/agente")
def brand_agent_status(brand_id: str):
    from services import brand_agent
    return brand_agent.state(brand_id) or {"status": "idle", "steps": []}


@app.post("/api/brands/{brand_id}/agente/aprobar/{block}")
def brand_agent_approve(brand_id: str, block: str):
    """Saca el «propuesto · revisar» de un bloque: una persona lo revisó."""
    from services import brand_agent
    if not brands.find_brand(brands.load_brands(), brand_id):
        raise HTTPException(status_code=404, detail="Brand not found")
    return brand_agent.approve(brand_id, block)


@app.post("/api/brands/{brand_id}/extract-all")
async def extract_all_brand_knowledge(brand_id: str):
    """One-click extract: runs Brand DNA + Design System in sequence and returns combined results.
    This is what the user expects when they click '🪄 Extraer todo' from the unified Brand Knowledge card."""
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")

    results: dict = {"dna": None, "designSystem": None, "business": None, "fonts": None, "errors": []}

    # 1. Brand DNA
    try:
        dna_response = await generate_brand_dna(brand_id)
        if isinstance(dna_response, dict):
            results["dna"] = dna_response.get("dna")
            results["business"] = dna_response.get("business")
            results["fonts"] = dna_response.get("fonts")
    except HTTPException as e:
        results["errors"].append({"step": "brand_dna", "detail": e.detail})
    except Exception as e:
        results["errors"].append({"step": "brand_dna", "detail": str(e)[:300]})

    # 2. Design System (re-load brand because dna step may have updated it)
    try:
        ds_response = await extract_design_system(brand_id)
        if isinstance(ds_response, dict):
            results["designSystem"] = ds_response.get("designSystem")
    except HTTPException as e:
        results["errors"].append({"step": "design_system", "detail": e.detail})
    except Exception as e:
        results["errors"].append({"step": "design_system", "detail": str(e)[:300]})

    # Reload brand for the response
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    results["brand"] = brand
    return results


@app.delete("/api/brands/{brand_id}")
def delete_brand(brand_id: str):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    for avatar in brand.get("avatars", []):
        filename = avatar.get("filename", "")
        if filename:
            img_path = brands.get_avatars_dir() / filename
            if img_path.exists() and img_path.is_file():
                img_path.unlink()
    for prod in brand.get("products", []):
        filename = prod.get("filename", "")
        if filename:
            img_path = brands.get_products_dir() / filename
            if img_path.exists() and img_path.is_file():
                img_path.unlink()
    all_brands = [b for b in all_brands if b["id"] != brand_id]
    brands.save_brands(all_brands)
    return {"ok": True}


# ══════════════════════════════════════════════════════════════
#  Script Generation (Gemini)
# ══════════════════════════════════════════════════════════════

@app.post("/api/brands/{brand_id}/generate-copy")
async def generate_copy(brand_id: str, req: GenerateCopyRequest):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")

    brand_context = brand.get("brandContext", "")
    if not brand_context:
        raise HTTPException(status_code=400, detail="Brand context is empty. Add a brand description first.")

    # Build full prompt using PromptBuilder (3-layer system)
    extra_vars = {
        "video_objective": req.additionalNotes or "",
        "tone": req.tone,
        "platform": req.platform,
        "language": req.language,
    }
    built_prompt = prompt_builder.build_prompt("ugc_creator", brand, extra_vars)

    try:
        system_prompt_used = built_prompt or ""
        result = await copy_gen.generate_scripts(
            brand_context=brand_context,
            product_name=req.productName,
            tone=req.tone,
            platform=req.platform,
            language=req.language,
            video_objective=req.additionalNotes,
            prompt_override=system_prompt_used,
            narrative_mode=req.narrativeMode,
        )
        # result is [scenes, concept] or [scenes] for legacy
        scenes_raw = result[0] if result else []
        concept = result[1] if len(result) > 1 else ""

        # If no concept from Gemini (e.g. prompt_override used old format),
        # generate it as a separate quick call
        if not concept:
            concept = await copy_gen.generate_concept(
                brand_context=brand_context,
                product_name=req.productName or "",
                video_objective=req.additionalNotes or "",
                language=req.language or "es",
            )

        # Normalize field names so frontend always gets: id, title, script, image_prompt
        normalized = _normalize_script_response([scenes_raw])
        return {
            "scripts": [normalized] if normalized else [scenes_raw],
            "model": llm_router.gemini_model(),
            "brief": concept or None,
        }
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


@app.post("/api/brands/{brand_id}/regenerate-scene")
async def regenerate_scene_endpoint(brand_id: str, req: RegenerateSceneRequest):
    """Rewrite ONE scene of a UGC script, with the full script as context for coherence."""
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    if not copy_gen.is_configured():
        raise HTTPException(status_code=500, detail="GEMINI_API_KEY not configured")
    try:
        return await copy_gen.regenerate_scene(
            brand_context=brand.get("brandContext", ""),
            scenes=req.scenes,
            target_index=req.targetIndex,
            language=req.language,
            video_objective=req.videoObjective,
            product_name=req.productName,
        )
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


class ChatScriptsRequest(BaseModel):
    messages: List[dict]


@app.post("/api/brands/{brand_id}/chat-scripts")
async def chat_scripts_endpoint(brand_id: str, req: ChatScriptsRequest):
    """Conversational UGC scriptwriter for the chat (writes/iterates scripts with brand context)."""
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    if not copy_gen.is_configured():
        raise HTTPException(status_code=500, detail="GEMINI_API_KEY not configured")
    try:
        return await copy_gen.chat_scripts(brand.get("brandContext", ""), req.messages)
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


@app.post("/api/stt/transcribe")
async def stt_transcribe(audio: UploadFile = File(...), language: str = Form("es")):
    """Transcribe a recorded voice note to text (Gemini multimodal audio)."""
    if not stt.is_configured():
        raise HTTPException(status_code=500, detail="GEMINI_API_KEY not configured")
    try:
        data = await audio.read()
        text = await stt.transcribe(data, audio.content_type or "audio/webm", language)
        return {"text": text}
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


class SuggestObjectiveRequest(BaseModel):
    productName: str = ""
    language: str = "es"


@app.post("/api/brands/{brand_id}/suggest-objective")
async def suggest_objective(brand_id: str, req: SuggestObjectiveRequest):
    """Auto-generate a Video Objective based on brand context + product."""
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")

    brand_context = brand.get("brandContext", "")
    if not brand_context:
        raise HTTPException(status_code=400, detail="Brand context is empty.")

    # Enrich with brand assets
    variables = prompt_builder.build_context_variables(brand)
    for key in ["avatars", "products", "backgrounds", "voices"]:
        if variables.get(key):
            brand_context += f"\n\n{variables[key]}"

    try:
        objective = await copy_gen.suggest_objective(
            brand_context=brand_context,
            product_name=req.productName,
            language=req.language,
        )
        return {"objective": objective, "model": llm_router.gemini_model()}
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


# ══════════════════════════════════════════════════════════════
#  Avatar CRUD (per brand)
# ══════════════════════════════════════════════════════════════

@app.get("/api/brands/{brand_id}/avatars")
def list_avatars(brand_id: str):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    return {"avatars": brand.get("avatars", [])}


@app.post("/api/brands/{brand_id}/avatars")
async def upload_avatar(
    brand_id: str,
    name: str = Form(...),
    description: str = Form(""),
    image: UploadFile = File(...),
    upload_to_heygen: bool = Form(True),
):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")

    # Aceptamos por content-type O por extensión del filename — sin esto los
    # uploads HEIC desde Windows fallan porque el browser manda
    # application/octet-stream en vez de image/heic. Ver image_utils.is_image_upload.
    if not is_image_upload(image.content_type, image.filename):
        raise HTTPException(status_code=400, detail="File must be an image")

    image_data = await image.read()
    if len(image_data) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Image too large (max 10MB)")

    image_data, ext = normalize_image_bytes(image_data, image.filename, image.content_type)
    avatar_id = str(uuid.uuid4())[:8]
    filename = f"{brand_id}_{avatar_id}{ext}"
    filepath = brands.get_avatars_dir() / filename

    with open(filepath, "wb") as f:
        f.write(image_data)

    # Auto-describe with Gemini Vision if no description provided
    auto_description = description
    if not description.strip() and image_analysis.is_configured():
        try:
            ct = image.content_type or "image/jpeg"
            auto_description = await image_analysis.describe_avatar(image_data, ct, name)
            print(f"[avatar-upload] Auto-described: {auto_description[:80]}...")
        except Exception as e:
            print(f"[avatar-upload] Auto-describe failed: {e}")
            auto_description = ""

    avatar = {
        "id": avatar_id, "name": name, "description": auto_description,
        "filename": filename, "imageUrl": f"/static/avatars/{filename}",
        "talkingPhotoId": None, "heygenStatus": "pending",
    }

    if upload_to_heygen and heygen.is_configured():
        try:
            tp_id = await heygen.upload_talking_photo(image_data, filename, image.content_type or "image/jpeg")
            avatar["talkingPhotoId"] = tp_id
            avatar["heygenStatus"] = "ready"
        except Exception as e:
            avatar["heygenStatus"] = "failed"
            avatar["heygenError"] = str(e)[:200]
    elif not upload_to_heygen:
        avatar["heygenStatus"] = "skipped"

    if "avatars" not in brand:
        brand["avatars"] = []
    brand["avatars"].append(avatar)
    brands.save_brands(all_brands)
    return avatar


@app.patch("/api/brands/{brand_id}/avatars/{avatar_id}/image")
async def replace_avatar_image(
    brand_id: str,
    avatar_id: str,
    image: UploadFile = File(...),
):
    """Replace the image of an existing avatar, keeping its ID and downstream references."""
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")

    avatar = next((a for a in brand.get("avatars", []) if a.get("id") == avatar_id), None)
    if not avatar:
        raise HTTPException(status_code=404, detail="Avatar not found")

    # Aceptamos por content-type O por extensión del filename — sin esto los
    # uploads HEIC desde Windows fallan porque el browser manda
    # application/octet-stream en vez de image/heic. Ver image_utils.is_image_upload.
    if not is_image_upload(image.content_type, image.filename):
        raise HTTPException(status_code=400, detail="File must be an image")

    image_data = await image.read()
    if len(image_data) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Image too large (max 10MB)")

    image_data, ext = normalize_image_bytes(image_data, image.filename, image.content_type)
    filename = f"{brand_id}_{avatar_id}{ext}"
    filepath = brands.get_avatars_dir() / filename

    # Remove previous file if extension changed
    old_filename = avatar.get("filename")
    if old_filename and old_filename != filename:
        old_path = brands.get_avatars_dir() / old_filename
        if old_path.exists():
            try: old_path.unlink()
            except Exception: pass

    with open(filepath, "wb") as f:
        f.write(image_data)

    avatar["filename"] = filename
    avatar["imageUrl"] = f"/static/avatars/{filename}"
    brands.save_brands(all_brands)
    return avatar


class UpdateAvatarRequest(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None


@app.patch("/api/brands/{brand_id}/avatars/{avatar_id}")
def update_avatar(brand_id: str, avatar_id: str, req: UpdateAvatarRequest):
    """Rename an avatar (and optionally update its description). Keeps ID + image."""
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    avatar = next((a for a in brand.get("avatars", []) if a.get("id") == avatar_id), None)
    if not avatar:
        raise HTTPException(status_code=404, detail="Avatar not found")
    if req.name is not None:
        name = req.name.strip()
        if not name:
            raise HTTPException(status_code=400, detail="El nombre no puede estar vacío")
        avatar["name"] = name
    if req.description is not None:
        avatar["description"] = req.description.strip()
    brands.save_brands(all_brands)
    return avatar


@app.delete("/api/brands/{brand_id}/avatars/{avatar_id}")
def delete_avatar(brand_id: str, avatar_id: str):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    avatar = next((a for a in brand.get("avatars", []) if a["id"] == avatar_id), None)
    if not avatar:
        raise HTTPException(status_code=404, detail="Avatar not found")
    filename = avatar.get("filename", "")
    if filename:
        img_path = brands.get_avatars_dir() / filename
        if img_path.exists() and img_path.is_file():
            img_path.unlink()
    brand["avatars"] = [a for a in brand["avatars"] if a["id"] != avatar_id]
    brands.save_brands(all_brands)
    return {"ok": True}


# ══════════════════════════════════════════════════════════════
#  Product CRUD (per brand)
# ══════════════════════════════════════════════════════════════

@app.get("/api/brands/{brand_id}/products")
def list_products(brand_id: str):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    return {"products": brand.get("products", [])}


@app.post("/api/brands/{brand_id}/products")
async def upload_product(
    brand_id: str,
    name: str = Form(...),
    description: str = Form(""),
    image: UploadFile = File(...),
    type: str = Form(""),                 # physical | digital | course | service | subscription
    price: str = Form(""),                # "ARS 12.000" / "USD 29 / mes"
    url: str = Form(""),                  # link al producto
    category: str = Form(""),             # opcional, para catálogos grandes
):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")

    product_id = str(uuid.uuid4())[:8]
    content = await image.read()
    content, ext = normalize_image_bytes(content, image.filename, image.content_type)
    filename = f"{brand_id}_prod_{product_id}{ext}"
    filepath = brands.get_products_dir() / filename

    with open(filepath, "wb") as f:
        f.write(content)

    # Auto-describe with Gemini Vision if no description provided
    auto_description = description
    if not description.strip() and image_analysis.is_configured():
        try:
            ct = image.content_type or "image/jpeg"
            auto_description = await image_analysis.describe_product(content, ct, name)
            print(f"[product-upload] Auto-described: {auto_description[:80]}...")
        except Exception as e:
            print(f"[product-upload] Auto-describe failed: {e}")
            auto_description = ""

    product = {
        "id": product_id,
        "name": name,
        "description": auto_description,
        "filename": filename,
        "imageUrl": f"/static/products/{filename}",
        "type": type or None,
        "price": price or None,
        "url": url or None,
        "category": category or None,
    }
    # Drop None values so we don't pollute the JSON
    product = {k: v for k, v in product.items() if v is not None}

    if "products" not in brand:
        brand["products"] = []
    brand["products"].append(product)
    brands.save_brands(all_brands)
    return product


class UpdateProductRequest(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    type: Optional[str] = None
    price: Optional[str] = None
    url: Optional[str] = None
    category: Optional[str] = None


@app.patch("/api/brands/{brand_id}/products/{product_id}")
def update_product(brand_id: str, product_id: str, req: UpdateProductRequest):
    """Update product metadata (name, description, type, price, url, category) without re-uploading the image."""
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    product = next((p for p in brand.get("products", []) if p["id"] == product_id), None)
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    updates = req.model_dump(exclude_none=True)
    product.update(updates)
    brands.save_brands(all_brands)
    return product


@app.post("/api/brands/{brand_id}/products/{product_id}/images")
async def add_product_image(
    brand_id: str,
    product_id: str,
    label: str = Form(""),
    image: UploadFile = File(...),
):
    """Add an extra photo to an existing product (up to 3 total)."""
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    product = next((p for p in brand.get("products", []) if p["id"] == product_id), None)
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    existing_images = product.get("images", [])
    # Count total: main image + extras. Subido de 3 → 10 para productos complejos
    # (autos, electrodomésticos) que necesitan muchos ángulos: ext frontal, lateral,
    # 3/4, trasera, top, interior dashboard, asientos, trunk, motor, detalles. Sin
    # esos ángulos, Nano Banana inventa y la sheet sale fantasiosa.
    if len(existing_images) >= 9:
        raise HTTPException(status_code=400, detail="Maximum 10 images per product (1 main + 9 extra)")

    img_id = str(uuid.uuid4())[:8]
    content = await image.read()
    content, ext = normalize_image_bytes(content, image.filename, image.content_type)
    filename = f"{brand_id}_prod_{product_id}_{img_id}{ext}"
    filepath = brands.get_products_dir() / filename

    with open(filepath, "wb") as f:
        f.write(content)

    img_entry = {
        "filename": filename,
        "imageUrl": f"/static/products/{filename}",
        "label": label or f"Photo {len(existing_images) + 2}",
    }
    if "images" not in product:
        product["images"] = []
    product["images"].append(img_entry)
    brands.save_brands(all_brands)
    return product


@app.delete("/api/brands/{brand_id}/products/{product_id}")
def delete_product(brand_id: str, product_id: str):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    product = next((p for p in brand.get("products", []) if p["id"] == product_id), None)
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    filename = product.get("filename", "")
    if filename:
        img_path = brands.get_products_dir() / filename
        if img_path.exists() and img_path.is_file():
            img_path.unlink()
    brand["products"] = [p for p in brand["products"] if p["id"] != product_id]
    brands.save_brands(all_brands)
    return {"ok": True}


# ══════════════════════════════════════════════════════════════
#  Clothing API
# ══════════════════════════════════════════════════════════════

app.mount("/static/clothing", StaticFiles(directory=str(brands.get_clothing_dir())), name="clothing")

# Renders (FFmpeg output)
_renders_dir = DATA_DIR / "renders"
_renders_dir.mkdir(parents=True, exist_ok=True)
app.mount("/static/renders", StaticFiles(directory=str(_renders_dir)), name="renders")


@app.get("/api/brands/{brand_id}/clothing")
def list_clothing(brand_id: str):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    return {"clothing": brand.get("clothing", [])}


@app.post("/api/brands/{brand_id}/clothing")
async def upload_clothing(
    brand_id: str,
    name: str = Form(...),
    description: str = Form(""),
    tags: str = Form(""),
    image: UploadFile = File(...),
):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")

    # Aceptamos por content-type O por extensión del filename — sin esto los
    # uploads HEIC desde Windows fallan porque el browser manda
    # application/octet-stream en vez de image/heic. Ver image_utils.is_image_upload.
    if not is_image_upload(image.content_type, image.filename):
        raise HTTPException(status_code=400, detail="File must be an image")

    image_data = await image.read()
    # HEIC/HEIF → JPEG. Si el archivo ya es browser-friendly, no se toca.
    # Sin esto, los uploads desde iPhone no se renderizan en Chrome/Firefox.
    image_data, ext = normalize_image_bytes(image_data, image.filename, image.content_type)
    item_id = str(uuid.uuid4())[:8]
    filename = f"{brand_id}_cloth_{item_id}{ext}"
    filepath = brands.get_clothing_dir() / filename

    with open(filepath, "wb") as f:
        f.write(image_data)

    item = {
        "id": item_id,
        "name": name,
        "description": description,
        "tags": [t.strip() for t in tags.split(",") if t.strip()] if tags else [],
        "filename": filename,
        "imageUrl": f"/static/clothing/{filename}",
    }

    if "clothing" not in brand:
        brand["clothing"] = []
    brand["clothing"].append(item)
    brands.save_brands(all_brands)
    return item


@app.patch("/api/brands/{brand_id}/clothing/{item_id}")
def update_clothing(brand_id: str, item_id: str, req: UpdateAvatarRequest):
    """Rename a clothing item (and optionally update its description)."""
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    item = next((c for c in brand.get("clothing", []) if c.get("id") == item_id), None)
    if not item:
        raise HTTPException(status_code=404, detail="Clothing item not found")
    if req.name is not None:
        name = req.name.strip()
        if not name:
            raise HTTPException(status_code=400, detail="El nombre no puede estar vacío")
        item["name"] = name
    if req.description is not None:
        item["description"] = req.description.strip()
    brands.save_brands(all_brands)
    return item


@app.delete("/api/brands/{brand_id}/clothing/{item_id}")
def delete_clothing(brand_id: str, item_id: str):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    item = next((c for c in brand.get("clothing", []) if c["id"] == item_id), None)
    if not item:
        raise HTTPException(status_code=404, detail="Clothing item not found")
    # Borrar la imagen principal
    filename = item.get("filename", "")
    if filename:
        img_path = brands.get_clothing_dir() / filename
        if img_path.exists() and img_path.is_file():
            img_path.unlink()
    # Borrar las imágenes extras (front+back+detail multi-photo)
    for extra in (item.get("images") or []):
        extra_fn = extra.get("filename", "")
        if extra_fn:
            extra_path = brands.get_clothing_dir() / extra_fn
            if extra_path.exists() and extra_path.is_file():
                extra_path.unlink()
    brand["clothing"] = [c for c in brand["clothing"] if c["id"] != item_id]
    brands.save_brands(all_brands)
    return {"ok": True}


# ── Multi-photo per clothing item ──────────────────────────────
# Las prendas pueden tener hasta 3 fotos (1 principal + 2 extras) para que el
# modelo entienda mejor el producto: típicamente front + back + detail. Las extras
# se priorizan en Ecommerce Pack según el tipo de shot que se está generando.

@app.post("/api/brands/{brand_id}/clothing/{item_id}/images")
async def add_clothing_image(
    brand_id: str,
    item_id: str,
    label: str = Form(""),
    image: UploadFile = File(...),
):
    """Suma una foto extra a una prenda existente (hasta 2 extras además de la principal)."""
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    item = next((c for c in brand.get("clothing", []) if c["id"] == item_id), None)
    if not item:
        raise HTTPException(status_code=404, detail="Clothing item not found")

    existing_images = item.get("images", [])
    # Mismo criterio que productos: para prendas complejas (chaquetas con interior,
    # detalles, varios ángulos) 3 es poco. Subido a 10.
    if len(existing_images) >= 9:
        raise HTTPException(status_code=400, detail="Maximum 10 images per clothing item (1 main + 9 extra)")

    # Aceptamos por content-type O por extensión del filename — sin esto los
    # uploads HEIC desde Windows fallan porque el browser manda
    # application/octet-stream en vez de image/heic. Ver image_utils.is_image_upload.
    if not is_image_upload(image.content_type, image.filename):
        raise HTTPException(status_code=400, detail="File must be an image")

    img_id = str(uuid.uuid4())[:8]
    content = await image.read()
    content, ext = normalize_image_bytes(content, image.filename, image.content_type)
    filename = f"{brand_id}_cloth_{item_id}_{img_id}{ext}"
    filepath = brands.get_clothing_dir() / filename

    with open(filepath, "wb") as f:
        f.write(content)

    img_entry = {
        "filename": filename,
        "imageUrl": f"/static/clothing/{filename}",
        "label": label or f"Photo {len(existing_images) + 2}",
    }
    if "images" not in item:
        item["images"] = []
    item["images"].append(img_entry)
    brands.save_brands(all_brands)
    return item


@app.delete("/api/brands/{brand_id}/clothing/{item_id}/images/{image_idx}")
def delete_clothing_image(brand_id: str, item_id: str, image_idx: int):
    """Borra una imagen extra (por index dentro de item.images[]). La principal no se toca acá."""
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    item = next((c for c in brand.get("clothing", []) if c["id"] == item_id), None)
    if not item:
        raise HTTPException(status_code=404, detail="Clothing item not found")
    images = item.get("images") or []
    if image_idx < 0 or image_idx >= len(images):
        raise HTTPException(status_code=404, detail="Image index out of range")
    removed = images.pop(image_idx)
    # Eliminar el archivo del disco
    fn = removed.get("filename", "")
    if fn:
        path = brands.get_clothing_dir() / fn
        if path.exists() and path.is_file():
            path.unlink()
    item["images"] = images
    brands.save_brands(all_brands)
    return item


# ══════════════════════════════════════════════════════════════
#  Backgrounds API
# ══════════════════════════════════════════════════════════════

app.mount("/static/backgrounds", StaticFiles(directory=str(brands.get_backgrounds_dir())), name="backgrounds")


@app.get("/api/brands/{brand_id}/backgrounds")
def list_backgrounds(brand_id: str):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    return {"backgrounds": brand.get("backgrounds", [])}


@app.post("/api/brands/{brand_id}/backgrounds")
async def upload_background(
    brand_id: str,
    name: str = Form(...),
    description: str = Form(""),
    tags: str = Form(""),
    image: UploadFile = File(...),
):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")

    # Aceptamos por content-type O por extensión del filename — sin esto los
    # uploads HEIC desde Windows fallan porque el browser manda
    # application/octet-stream en vez de image/heic. Ver image_utils.is_image_upload.
    if not is_image_upload(image.content_type, image.filename):
        raise HTTPException(status_code=400, detail="File must be an image")

    image_data = await image.read()
    image_data, ext = normalize_image_bytes(image_data, image.filename, image.content_type)
    item_id = str(uuid.uuid4())[:8]
    filename = f"{brand_id}_bg_{item_id}{ext}"
    filepath = brands.get_backgrounds_dir() / filename

    with open(filepath, "wb") as f:
        f.write(image_data)

    item = {
        "id": item_id,
        "name": name,
        "description": description,
        "tags": [t.strip() for t in tags.split(",") if t.strip()] if tags else [],
        "filename": filename,
        "imageUrl": f"/static/backgrounds/{filename}",
    }

    if "backgrounds" not in brand:
        brand["backgrounds"] = []
    brand["backgrounds"].append(item)
    brands.save_brands(all_brands)
    return item


@app.patch("/api/brands/{brand_id}/backgrounds/{item_id}")
def update_background(brand_id: str, item_id: str, req: UpdateAvatarRequest):
    """Rename a background (and optionally update its description)."""
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    item = next((b for b in brand.get("backgrounds", []) if b.get("id") == item_id), None)
    if not item:
        raise HTTPException(status_code=404, detail="Background not found")
    if req.name is not None:
        name = req.name.strip()
        if not name:
            raise HTTPException(status_code=400, detail="El nombre no puede estar vacío")
        item["name"] = name
    if req.description is not None:
        item["description"] = req.description.strip()
    brands.save_brands(all_brands)
    return item


@app.delete("/api/brands/{brand_id}/backgrounds/{item_id}")
def delete_background(brand_id: str, item_id: str):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    item = next((b for b in brand.get("backgrounds", []) if b["id"] == item_id), None)
    if not item:
        raise HTTPException(status_code=404, detail="Background not found")
    filename = item.get("filename", "")
    if filename:
        img_path = brands.get_backgrounds_dir() / filename
        if img_path.exists() and img_path.is_file():
            img_path.unlink()
    brand["backgrounds"] = [b for b in brand["backgrounds"] if b["id"] != item_id]
    brands.save_brands(all_brands)
    return {"ok": True}


# ══════════════════════════════════════════════════════════════
#  Brand Pose Library API — poses de referencia reutilizables (Ecommerce Pack)
# ══════════════════════════════════════════════════════════════

app.mount("/static/poses", StaticFiles(directory=str(brands.get_poses_dir())), name="poses")

# Assets del SISTEMA — disponibles para todas las marcas, no pertenecen a ninguna.
# Hoy: presets de iluminación. Mismo criterio que system_voices.json.
_SYSTEM_DIR = DATA_DIR / "system"
_SYSTEM_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/static/system", StaticFiles(directory=str(_SYSTEM_DIR)), name="system")


@app.get("/api/brands/{brand_id}/poses")
def list_poses(brand_id: str):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    return {"poses": brand.get("poses", [])}


@app.post("/api/brands/{brand_id}/poses")
async def upload_pose(
    brand_id: str,
    name: str = Form(...),
    image: UploadFile = File(...),
):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    if not is_image_upload(image.content_type, image.filename):
        raise HTTPException(status_code=400, detail="File must be an image")

    image_data = await image.read()
    image_data, ext = normalize_image_bytes(image_data, image.filename, image.content_type)
    item_id = str(uuid.uuid4())[:8]
    filename = f"{brand_id}_pose_{item_id}{ext}"
    filepath = brands.get_poses_dir() / filename
    with open(filepath, "wb") as f:
        f.write(image_data)

    item = {
        "id": item_id,
        "name": name,
        "filename": filename,
        "imageUrl": f"/static/poses/{filename}",
    }
    if "poses" not in brand:
        brand["poses"] = []
    brand["poses"].append(item)
    brands.save_brands(all_brands)
    return item


@app.delete("/api/brands/{brand_id}/poses/{item_id}")
def delete_pose(brand_id: str, item_id: str):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    item = next((b for b in brand.get("poses", []) if b["id"] == item_id), None)
    if not item:
        raise HTTPException(status_code=404, detail="Pose not found")
    filename = item.get("filename", "")
    if filename:
        img_path = brands.get_poses_dir() / filename
        if img_path.exists() and img_path.is_file():
            img_path.unlink()
    brand["poses"] = [b for b in brand["poses"] if b["id"] != item_id]
    brands.save_brands(all_brands)
    return {"ok": True}


# ══════════════════════════════════════════════════════════════
#  Referencias de planos / cámara (studio-v2 §7): encuadre, lente, movimiento.
#  Mismo patrón que las poses. Las usa Claude al planificar los planos de un video.
# ══════════════════════════════════════════════════════════════

app.mount("/static/shotrefs", StaticFiles(directory=str(brands.get_shotrefs_dir())), name="shotrefs")


@app.post("/api/brands/{brand_id}/shotrefs")
async def upload_shotref(brand_id: str, name: str = Form(...), image: UploadFile = File(...)):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    if not is_image_upload(image.content_type, image.filename):
        raise HTTPException(status_code=400, detail="File must be an image")
    image_data, ext = normalize_image_bytes(await image.read(), image.filename, image.content_type)
    item_id = str(uuid.uuid4())[:8]
    filename = f"{brand_id}_shot_{item_id}{ext}"
    with open(brands.get_shotrefs_dir() / filename, "wb") as f:
        f.write(image_data)
    item = {"id": item_id, "name": name, "filename": filename, "imageUrl": f"/static/shotrefs/{filename}"}
    brand.setdefault("shotRefs", []).append(item)
    brands.save_brands(all_brands)
    return item


# Páginas del manual y referencias de carrusel (llegan desde un PDF por la Bandeja). Se ven y se borran desde Marca.
app.mount("/static/manualpages", StaticFiles(directory=str(brands.get_manual_dir())), name="manualpages")
app.mount("/static/carouselrefs", StaticFiles(directory=str(brands.get_carousel_dir())), name="carouselrefs")


@app.post("/api/brands/{brand_id}/manualpages")
async def upload_manual_page(brand_id: str, name: str = Form(...), image: UploadFile = File(...)):
    return await _upload_brand_ref(brand_id, name, image, "manualPages", brands.get_manual_dir(), "/static/manualpages", "man")


@app.post("/api/brands/{brand_id}/carouselrefs")
async def upload_carousel_ref(brand_id: str, name: str = Form(...), image: UploadFile = File(...)):
    return await _upload_brand_ref(brand_id, name, image, "carouselRefs", brands.get_carousel_dir(), "/static/carouselrefs", "car")


async def _upload_brand_ref(brand_id: str, name: str, image: UploadFile, key: str, folder, prefix: str, tag: str):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    if not is_image_upload(image.content_type, image.filename):
        raise HTTPException(status_code=400, detail="File must be an image")
    image_data, ext = normalize_image_bytes(await image.read(), image.filename, image.content_type)
    item_id = str(uuid.uuid4())[:8]
    filename = f"{brand_id}_{tag}_{item_id}{ext}"
    with open(folder / filename, "wb") as f:
        f.write(image_data)
    item = {"id": item_id, "name": name, "filename": filename, "imageUrl": f"{prefix}/{filename}"}
    brand.setdefault(key, []).append(item)
    brands.save_brands(all_brands)
    return item


@app.delete("/api/brands/{brand_id}/manualpages/{item_id}")
def delete_manual_page(brand_id: str, item_id: str):
    return _delete_brand_ref(brand_id, item_id, "manualPages", brands.get_manual_dir)


@app.delete("/api/brands/{brand_id}/carouselrefs/{item_id}")
def delete_carousel_ref(brand_id: str, item_id: str):
    return _delete_brand_ref(brand_id, item_id, "carouselRefs", brands.get_carousel_dir)


def _delete_brand_ref(brand_id: str, item_id: str, key: str, folder):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    item = next((b for b in brand.get(key, []) if b["id"] == item_id), None)
    if not item:
        raise HTTPException(status_code=404, detail="No existe")
    path = folder() / item.get("filename", "")
    if item.get("filename") and path.is_file():
        path.unlink()
    brand[key] = [b for b in brand[key] if b["id"] != item_id]
    brands.save_brands(all_brands)
    return {"ok": True}


@app.delete("/api/brands/{brand_id}/shotrefs/{item_id}")
def delete_shotref(brand_id: str, item_id: str):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    item = next((b for b in brand.get("shotRefs", []) if b["id"] == item_id), None)
    if not item:
        raise HTTPException(status_code=404, detail="No existe esa referencia")
    path = brands.get_shotrefs_dir() / item.get("filename", "")
    if item.get("filename") and path.is_file():
        path.unlink()
    brand["shotRefs"] = [b for b in brand["shotRefs"] if b["id"] != item_id]
    brands.save_brands(all_brands)
    return {"ok": True}


# ══════════════════════════════════════════════════════════════
#  Brand Moodboard API
# ══════════════════════════════════════════════════════════════

app.mount("/static/moodboards", StaticFiles(directory=str(brands.get_moodboards_dir())), name="moodboards")


@app.get("/api/brands/{brand_id}/moodboards")
def list_moodboards(brand_id: str):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    return {"moodboards": brand.get("moodboards", [])}


@app.post("/api/brands/{brand_id}/moodboards")
async def upload_moodboard(
    brand_id: str,
    name: str = Form(...),
    description: str = Form(""),
    image: UploadFile = File(...),
    board: str = Form("", max_length=80),
):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    # Aceptamos por content-type O por extensión del filename — sin esto los
    # uploads HEIC desde Windows fallan porque el browser manda
    # application/octet-stream en vez de image/heic. Ver image_utils.is_image_upload.
    if not is_image_upload(image.content_type, image.filename):
        raise HTTPException(status_code=400, detail="File must be an image")
    board = board.strip()
    # El tope es por tablero: uno traído de Pinterest no le saca lugar a los demás.
    existing = [m for m in brand.get("moodboards", []) if (m.get("board") or "") == board]
    if board and len(existing) >= 100:
        raise HTTPException(status_code=400, detail="Ese moodboard ya tiene 100 imágenes: armá otro o sacá alguna.")
    # Tope del bloque activo (studio-v2 §13): curado, no un archivo. Antes era 5 (un tablero real tiene más).
    if not board and len(existing) >= 24:
        raise HTTPException(status_code=400, detail="La marca ya tiene 24 imágenes de moodboard: sacá alguna antes de sumar otra.")

    image_data = await image.read()
    image_data, ext = normalize_image_bytes(image_data, image.filename, image.content_type)
    item_id = str(uuid.uuid4())[:8]
    filename = f"{brand_id}_mood_{item_id}{ext}"
    filepath = brands.get_moodboards_dir() / filename
    with open(filepath, "wb") as f:
        f.write(image_data)

    # Auto-describe moodboard with Gemini Vision if no description provided
    auto_desc = description
    if not auto_desc.strip() and image_analysis.is_configured():
        try:
            auto_desc = await image_analysis.describe_moodboard(
                image_data,
                mime_type=image.content_type or "image/jpeg",
                moodboard_name=name,
            )
        except Exception as e:
            print(f"[moodboard] Auto-description failed: {e}")
            auto_desc = ""

    item = {
        "id": item_id,
        "name": name,
        "description": auto_desc,
        "filename": filename,
        "imageUrl": f"/static/moodboards/{filename}",
        **({"board": board} if board else {}),
    }
    if "moodboards" not in brand:
        brand["moodboards"] = []
    brand["moodboards"].append(item)
    brands.save_brands(all_brands)
    return item


@app.delete("/api/brands/{brand_id}/moodboards/{item_id}")
def delete_moodboard(brand_id: str, item_id: str):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    item = next((m for m in brand.get("moodboards", []) if m["id"] == item_id), None)
    if not item:
        raise HTTPException(status_code=404, detail="Moodboard not found")
    filename = item.get("filename", "")
    if filename:
        img_path = brands.get_moodboards_dir() / filename
        if img_path.exists() and img_path.is_file():
            img_path.unlink()
    brand["moodboards"] = [m for m in brand["moodboards"] if m["id"] != item_id]
    if item.get("pin"):      # sacada a mano: al actualizar el tablero de Pinterest no vuelve
        brand.setdefault("pinsOut", {})[item["pin"]] = item.get("board") or ""
    brands.save_brands(all_brands)
    return {"ok": True}


@app.delete("/api/brands/{brand_id}/moodboards")
def delete_moodboard_board(brand_id: str, board: str):
    """Saca un moodboard entero, con sus imágenes. Si después se vuelve a traer de Pinterest, arranca de cero."""
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    gone = [m for m in (brand or {}).get("moodboards", []) if board and m.get("board") == board]
    if not gone:
        raise HTTPException(status_code=404, detail="No existe ese moodboard")
    brand["moodboards"] = [m for m in brand["moodboards"] if m.get("board") != board]
    brand["pinsOut"] = {p: b for p, b in (brand.get("pinsOut") or {}).items() if b != board}
    brands.save_brands(all_brands)
    for m in gone:
        if m.get("filename"):
            (brands.get_moodboards_dir() / m["filename"]).unlink(missing_ok=True)
    return {"ok": True, "deleted": len(gone)}


# ══════════════════════════════════════════════════════════════
#  Look & Feel API — per-brand lighting / color-grade reference library.
#  Distinct from moodboards: these are applied as a relight/grade transfer
#  onto an input image (mainly in Manual Lab), not a style ref for fresh gen.
# ══════════════════════════════════════════════════════════════

app.mount("/static/lookandfeel", StaticFiles(directory=str(brands.get_lookandfeel_dir())), name="lookandfeel")


@app.get("/api/brands/{brand_id}/lookandfeel")
def list_lookandfeel(brand_id: str):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    return {"lookAndFeel": brand.get("lookAndFeel", [])}


@app.post("/api/brands/{brand_id}/lookandfeel")
async def upload_lookandfeel(
    brand_id: str,
    name: str = Form(...),
    description: str = Form(""),
    image: UploadFile = File(...),
):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    # Aceptamos por content-type O por extensión del filename — sin esto los
    # uploads HEIC desde Windows fallan porque el browser manda
    # application/octet-stream en vez de image/heic. Ver image_utils.is_image_upload.
    if not is_image_upload(image.content_type, image.filename):
        raise HTTPException(status_code=400, detail="File must be an image")
    if len(brand.get("lookAndFeel", [])) >= 12:
        raise HTTPException(status_code=400, detail="Maximum 12 look & feel references per brand")

    image_data = await image.read()
    if len(image_data) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Image too large (max 10MB)")
    image_data, ext = normalize_image_bytes(image_data, image.filename, image.content_type)
    item_id = str(uuid.uuid4())[:8]
    filename = f"{brand_id}_lf_{item_id}{ext}"
    filepath = brands.get_lookandfeel_dir() / filename
    with open(filepath, "wb") as f:
        f.write(image_data)

    item = {
        "id": item_id,
        "name": name,
        "description": description.strip(),
        "filename": filename,
        "imageUrl": f"/static/lookandfeel/{filename}",
    }
    if "lookAndFeel" not in brand:
        brand["lookAndFeel"] = []
    brand["lookAndFeel"].append(item)
    brands.save_brands(all_brands)
    return item


@app.patch("/api/brands/{brand_id}/lookandfeel/{item_id}")
def update_lookandfeel(brand_id: str, item_id: str, req: UpdateAvatarRequest):
    """Rename a look & feel reference (and optionally update its description)."""
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    item = next((m for m in brand.get("lookAndFeel", []) if m.get("id") == item_id), None)
    if not item:
        raise HTTPException(status_code=404, detail="Look & feel reference not found")
    if req.name is not None:
        name = req.name.strip()
        if not name:
            raise HTTPException(status_code=400, detail="El nombre no puede estar vacío")
        item["name"] = name
    if req.description is not None:
        item["description"] = req.description.strip()
    brands.save_brands(all_brands)
    return item


@app.delete("/api/brands/{brand_id}/lookandfeel/{item_id}")
def delete_lookandfeel(brand_id: str, item_id: str):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    item = next((m for m in brand.get("lookAndFeel", []) if m["id"] == item_id), None)
    if not item:
        raise HTTPException(status_code=404, detail="Look & feel reference not found")
    filename = item.get("filename", "")
    if filename:
        img_path = brands.get_lookandfeel_dir() / filename
        if img_path.exists() and img_path.is_file():
            img_path.unlink()
    brand["lookAndFeel"] = [m for m in brand["lookAndFeel"] if m["id"] != item_id]
    brands.save_brands(all_brands)
    return {"ok": True}


@app.post("/api/brands/{brand_id}/lookandfeel/{item_id}/describe")
async def describe_lookandfeel_item(brand_id: str, item_id: str):
    """Analyze a look & feel reference into a text color-grade recipe (cached on the item).
    Powers the 'recipe' apply mode in Lab — apply the grade without passing the image."""
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    item = next((m for m in brand.get("lookAndFeel", []) if m.get("id") == item_id), None)
    if not item:
        raise HTTPException(status_code=404, detail="Look & feel reference not found")
    if item.get("description"):
        return {"description": item["description"]}  # cached
    if not image_analysis.is_configured():
        raise HTTPException(status_code=400, detail="Gemini no está configurado para analizar la referencia")
    filename = item.get("filename", "")
    path = brands.get_lookandfeel_dir() / filename
    if not filename or not path.exists():
        raise HTTPException(status_code=404, detail="Archivo de la referencia no encontrado")
    mime = "image/png" if filename.lower().endswith(".png") else "image/jpeg"
    try:
        recipe = await image_analysis.describe_lookandfeel(path.read_bytes(), mime)
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"No se pudo analizar la referencia: {str(e)[:200]}")
    item["description"] = (recipe or "").strip()
    brands.save_brands(all_brands)
    return {"description": item["description"]}


@app.post("/api/lookandfeel/describe-upload")
async def describe_lookandfeel_upload(image: UploadFile = File(...)):
    """Analyze an ad-hoc (not saved to any brand) look & feel image into a color-grade recipe.
    Powers the 'recipe' mode when you upload a one-off reference in Manual Lab."""
    # Aceptamos por content-type O por extensión del filename — sin esto los
    # uploads HEIC desde Windows fallan porque el browser manda
    # application/octet-stream en vez de image/heic. Ver image_utils.is_image_upload.
    if not is_image_upload(image.content_type, image.filename):
        raise HTTPException(status_code=400, detail="File must be an image")
    if not image_analysis.is_configured():
        raise HTTPException(status_code=400, detail="Gemini no está configurado para analizar la referencia")
    data = await image.read()
    if len(data) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Image too large (max 10MB)")
    try:
        recipe = await image_analysis.describe_lookandfeel(data, image.content_type or "image/jpeg")
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"No se pudo analizar la referencia: {str(e)[:200]}")
    return {"description": (recipe or "").strip()}


@app.post("/api/consistency/describe-upload")
async def describe_consistency_upload(image: UploadFile = File(...)):
    """Analyze a CONSISTENCY reference in Manual Lab — Gemini decides on its own WHAT to lock
    (face / product / object / animal / logo / garment) and which features define it. Powers the
    'smart consistency' flow: drop any image and the lock prompt is built to match whatever it is."""
    if not is_image_upload(image.content_type, image.filename):
        raise HTTPException(status_code=400, detail="File must be an image")
    if not image_analysis.is_configured():
        raise HTTPException(status_code=400, detail="Gemini no está configurado para analizar la referencia")
    data = await image.read()
    if len(data) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Image too large (max 10MB)")
    try:
        result = await image_analysis.describe_consistency_subject(data, image.content_type or "image/jpeg")
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"No se pudo analizar la referencia: {str(e)[:200]}")
    return result


class SceneDescribeRequest(BaseModel):
    imageUrl: str


@app.post("/api/scene/describe")
async def describe_scene(req: SceneDescribeRequest):
    """Analyze a scene image (by URL / dataUrl) and return ONLY a clean lighting/mood/materials
    description — the 'master prompt' for re-rendering. Used by the Manual Lab: al generar el
    sketch, extrae la luz de la imagen original. Función dedicada (no el curador) → salida limpia."""
    if not image_analysis.is_configured():
        raise HTTPException(status_code=400, detail="Gemini no está configurado")
    try:
        img_bytes, mime = await manual_lab._fetch_image_bytes(req.imageUrl)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"No se pudo leer la imagen: {str(e)[:200]}")
    try:
        desc = await image_analysis.describe_scene_lighting(img_bytes, mime)
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"No se pudo analizar la escena: {str(e)[:200]}")
    return {"description": (desc or "").strip()}


class ProductQARequest(BaseModel):
    imageUrl: str
    refUrls: list[str] = []
    category: str = ""


class RefineEditRequest(BaseModel):
    text: str


@app.post("/api/edit/refine-instruction")
async def refine_edit_instruction(req: RefineEditRequest):
    """Traduce/afila una instrucción de edición (español/spanglish) → inglés conciso para
    Nano Banana. Usado por el ImageEditPanel: el usuario escribe en español y esto lo pasa a
    inglés fiel (sin agregar estilo) antes de mandarlo al generador. Fail-open: si Gemini no
    está o falla, devuelve el texto original."""
    text = (req.text or "").strip()
    if not text or not image_analysis.is_configured():
        return {"refined": text}
    try:
        refined = await image_analysis.refine_edit_instruction(text)
    except Exception:
        refined = text
    return {"refined": (refined or "").strip() or text}


# ══════════════════════════════════════════════════════════════
#  Brand Logo API
# ══════════════════════════════════════════════════════════════

app.mount("/static/logos", StaticFiles(directory=str(brands.get_logos_dir())), name="logos")
app.mount("/static/voice-lab", StaticFiles(directory=str(brands.get_voice_lab_dir())), name="voice-lab")


@app.post("/api/brands/{brand_id}/logo")
async def upload_logo(brand_id: str, image: UploadFile = File(...)):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")

    # Aceptamos por content-type O por extensión del filename — sin esto los
    # uploads HEIC desde Windows fallan porque el browser manda
    # application/octet-stream en vez de image/heic. Ver image_utils.is_image_upload.
    if not is_image_upload(image.content_type, image.filename):
        raise HTTPException(status_code=400, detail="File must be an image")

    image_data = await image.read()
    image_data, ext = normalize_image_bytes(image_data, image.filename, image.content_type)
    filename = f"{brand_id}_logo{ext}"
    filepath = brands.get_logos_dir() / filename

    with open(filepath, "wb") as f:
        f.write(image_data)

    brand["logo"] = {
        "filename": filename,
        "imageUrl": f"/static/logos/{filename}",
    }
    brands.save_brands(all_brands)
    return brand["logo"]


@app.delete("/api/brands/{brand_id}/logo")
def delete_logo(brand_id: str):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    logo = brand.get("logo")
    if logo and logo.get("filename"):
        img_path = brands.get_logos_dir() / logo["filename"]
        if img_path.exists():
            img_path.unlink()
    brand.pop("logo", None)
    brands.save_brands(all_brands)
    return {"ok": True}


# ── Multi-logo API ─────────────────────────────────────────────
# Brands often need more than one logo (isotipo, logotipo, dark/light, etc.).
# `brand.logos[]` is the array form; the legacy `brand.logo` (single) is kept
# read-only for backwards compat and shown alongside in the UI.

@app.post("/api/brands/{brand_id}/logos")
async def upload_brand_logo(
    brand_id: str,
    name: str = Form(...),
    image: UploadFile = File(...),
):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    # Aceptamos por content-type O por extensión del filename — sin esto los
    # uploads HEIC desde Windows fallan porque el browser manda
    # application/octet-stream en vez de image/heic. Ver image_utils.is_image_upload.
    if not is_image_upload(image.content_type, image.filename):
        raise HTTPException(status_code=400, detail="File must be an image")
    image_data = await image.read()
    if len(image_data) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Image too large (max 10MB)")

    image_data, ext = normalize_image_bytes(image_data, image.filename, image.content_type)
    item_id = str(uuid.uuid4())[:8]
    filename = f"{brand_id}_logo_{item_id}{ext}"
    filepath = brands.get_logos_dir() / filename
    with open(filepath, "wb") as f:
        f.write(image_data)

    item = {
        "id": item_id,
        "name": name.strip() or "Logo",
        "filename": filename,
        "imageUrl": f"/static/logos/{filename}",
    }
    if "logos" not in brand:
        brand["logos"] = []
    brand["logos"].append(item)
    brands.save_brands(all_brands)
    return item


@app.patch("/api/brands/{brand_id}/logos/{logo_id}")
def update_brand_logo(brand_id: str, logo_id: str, req: UpdateAvatarRequest):
    """Rename a logo (reuses UpdateAvatarRequest — name + optional description)."""
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    item = next((l for l in brand.get("logos", []) if l.get("id") == logo_id), None)
    if not item:
        raise HTTPException(status_code=404, detail="Logo not found")
    if req.name is not None:
        name = req.name.strip()
        if not name:
            raise HTTPException(status_code=400, detail="El nombre no puede estar vacío")
        item["name"] = name
    if req.description is not None:
        item["description"] = req.description.strip()
    brands.save_brands(all_brands)
    return item


@app.delete("/api/brands/{brand_id}/logos/{logo_id}")
def delete_brand_logo(brand_id: str, logo_id: str):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    item = next((l for l in brand.get("logos", []) if l.get("id") == logo_id), None)
    if not item:
        raise HTTPException(status_code=404, detail="Logo not found")
    filename = item.get("filename", "")
    if filename:
        img_path = brands.get_logos_dir() / filename
        if img_path.exists() and img_path.is_file():
            img_path.unlink()
    brand["logos"] = [l for l in brand["logos"] if l["id"] != logo_id]
    brands.save_brands(all_brands)
    return {"ok": True}


# ══════════════════════════════════════════════════════════════
#  VOICE PRESETS
# ══════════════════════════════════════════════════════════════

class AddVoiceRequest(BaseModel):
    name: str
    voice_id: str


@app.get("/api/voices/system")
def list_system_voices():
    """Return system-level generic voices available to all brands."""
    voices_file = DATA_DIR / "system_voices.json"
    if voices_file.exists():
        import json
        return {"voices": json.loads(voices_file.read_text())}
    return {"voices": []}


@app.get("/api/system/lighting")
def list_system_lighting():
    """Presets de iluminación disponibles para TODAS las marcas.

    Mismo patrón que `/api/voices/system`: son assets del sistema, no de una marca.
    Cada preset trae su `prompt` — el fragmento que describe esa luz y que se inyecta
    al generar. Sin eso sería solo una miniatura decorativa.

    La convención visual es la esfera de referencia 3D (Unreal/Blender): esfera mate
    gris, mismo encuadre, y lo único que cambia entre presets es la luz.
    """
    f = DATA_DIR / "system" / "lighting.json"
    if f.exists():
        import json
        return {"presets": json.loads(f.read_text())}
    return {"presets": []}


@app.get("/api/system/poses")
def list_system_poses(gender: Optional[str] = None, plano: Optional[str] = None, shot: Optional[str] = None):
    """Poses curadas de Coevo, para TODAS las marcas (openspec/changes/catalog-poses-quality).

    Maniquí gris como referencia de pose: se copia la postura y el encuadre, nunca la ropa.
    Filtros: `gender` (mujer|hombre), `plano` (cuerpo-entero|medio|inferior|detalle) y
    `shot` (id de toma del Ecommerce Pack, ej. model_medium). La librería de cada marca
    (`/api/brands/{id}/poses`) suma encima. Las skills leen este mismo índice.
    """
    f = DATA_DIR / "system" / "poses.json"
    if not f.exists():
        return {"poses": []}
    import json
    poses = json.loads(f.read_text())
    if gender:
        poses = [p for p in poses if p["gender"] == gender]
    if plano:
        poses = [p for p in poses if p["plano"] == plano]
    if shot:
        poses = [p for p in poses if shot in p["shots"]]
    return {"poses": poses}


# Va después de las rutas fijas (/lighting, /poses): si no, "{kind}" se las queda y devuelve 404.
@app.get("/api/system/{kind}")
def list_system_presets(kind: str):
    """Presets del SISTEMA por eje: framing | vibe (y lighting, abajo).

    Migrados de Fashion Editorial cuando se convirtió en preset de Campañas
    (2026-09-25, ver docs/producto/tools-audit.md §3b). Cada uno trae su `prompt` — el
    fragmento que se inyecta al generar; sin eso sería una etiqueta decorativa.

    ⚠️ Las 5 cláusulas de LUZ de Fashion Editorial no se migraron: `lighting.json`
    ya cubre ese eje con presets mejores (traen imagen de referencia). Duplicarlas
    habría dado dos selectores de luz que se pisan.
    """
    if kind not in ("framing", "vibe"):
        raise HTTPException(status_code=404, detail=f"Preset '{kind}' no existe")
    f = DATA_DIR / "system" / f"{kind}.json"
    if f.exists():
        import json
        return {"presets": json.loads(f.read_text())}
    return {"presets": []}


@app.get("/api/brands/{brand_id}/voices")
def list_voices(brand_id: str):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    return {"voices": brand.get("voicePresets", [])}


@app.post("/api/brands/{brand_id}/voices")
def add_voice(brand_id: str, req: AddVoiceRequest):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    if not req.name.strip():
        raise HTTPException(status_code=400, detail="Name is required")
    if not req.voice_id.strip():
        raise HTTPException(status_code=400, detail="Voice ID is required")

    if "voicePresets" not in brand:
        brand["voicePresets"] = []

    # Prevent duplicate voice IDs
    if any(v["id"] == req.voice_id.strip() for v in brand["voicePresets"]):
        raise HTTPException(status_code=409, detail="Voice ID already exists for this brand")

    voice = {"id": req.voice_id.strip(), "name": req.name.strip()}
    brand["voicePresets"].append(voice)
    brands.save_brands(all_brands)
    return voice


@app.delete("/api/brands/{brand_id}/voices/{voice_id}")
def delete_voice(brand_id: str, voice_id: str):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    if not any(v["id"] == voice_id for v in brand.get("voicePresets", [])):
        raise HTTPException(status_code=404, detail="Voice not found")
    brand["voicePresets"] = [v for v in brand["voicePresets"] if v["id"] != voice_id]
    brands.save_brands(all_brands)
    return {"ok": True}


# ══════════════════════════════════════════════════════════════
#  Voice Design (text-to-voice) + Instant Voice Cloning
# ══════════════════════════════════════════════════════════════
#
# Two-step Voice Design flow (best per ElevenLabs):
#   1) POST /api/voices/design/previews → returns 3 preview audios
#   2) POST /api/voices/design/save     → promotes one preview to a permanent
#      voice in the user's ElevenLabs library
#
# Instant Voice Cloning (one-shot):
#   POST /api/voices/clone → uploads audio samples, returns voice_id


class VoiceDesignPreviewRequest(BaseModel):
    voice_description: str
    text: str
    auto_generate_text: Optional[bool] = False


@app.post("/api/voices/design/previews")
async def voice_design_previews(req: VoiceDesignPreviewRequest):
    """Generate preview voices from a text description (ElevenLabs Voice Design)."""
    if not tts.is_configured():
        raise HTTPException(status_code=500, detail="ELEVENLABS_API_KEY not configured")
    try:
        previews = tts.create_voice_previews(
            voice_description=req.voice_description,
            text=req.text,
            auto_generate_text=bool(req.auto_generate_text),
        )
        return {"previews": previews}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        print(f"[voice-design] ERROR: {e}")
        raise HTTPException(status_code=502, detail=f"Voice design failed: {str(e)}")


class VoiceDesignSaveRequest(BaseModel):
    brand_id: str
    generated_voice_id: str
    name: str
    voice_description: str


@app.post("/api/voices/design/save")
async def voice_design_save(req: VoiceDesignSaveRequest):
    """Save a chosen preview as a permanent ElevenLabs voice and attach it to a brand."""
    if not tts.is_configured():
        raise HTTPException(status_code=500, detail="ELEVENLABS_API_KEY not configured")

    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, req.brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")

    try:
        voice_id = tts.save_designed_voice(
            generated_voice_id=req.generated_voice_id,
            voice_name=req.name,
            voice_description=req.voice_description,
        )
    except Exception as e:
        print(f"[voice-design-save] ERROR: {e}")
        raise HTTPException(status_code=502, detail=f"Voice save failed: {str(e)}")

    if not voice_id:
        raise HTTPException(status_code=502, detail="ElevenLabs did not return a voice_id")

    brand.setdefault("voicePresets", []).append({
        "id": voice_id,
        "name": req.name.strip(),
        "source": "designed",
    })
    brands.save_brands(all_brands)
    return {"id": voice_id, "name": req.name.strip(), "source": "designed"}


@app.post("/api/voices/clone")
async def voice_clone(
    brand_id: str = Form(...),
    name: str = Form(...),
    description: str = Form(""),
    files: list[UploadFile] = File(...),
):
    """Clone a voice from 1–10 uploaded audio samples (Instant Voice Cloning)."""
    if not tts.is_configured():
        raise HTTPException(status_code=500, detail="ELEVENLABS_API_KEY not configured")
    if not files:
        raise HTTPException(status_code=400, detail="Upload at least one audio file")
    if len(files) > 10:
        raise HTTPException(status_code=400, detail="Maximum 10 audio samples")

    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")

    samples: list[tuple[str, bytes, str]] = []
    for f in files:
        if not f or not f.filename:
            continue
        data = await f.read()
        samples.append((f.filename, data, f.content_type or "audio/mpeg"))

    if not samples:
        raise HTTPException(status_code=400, detail="No valid audio files received")

    try:
        voice_id = tts.clone_voice(
            voice_name=name,
            audio_files=samples,
            description=description or None,
        )
    except Exception as e:
        print(f"[voice-clone] ERROR: {e}")
        raise HTTPException(status_code=502, detail=f"Voice cloning failed: {str(e)}")

    if not voice_id:
        raise HTTPException(status_code=502, detail="ElevenLabs did not return a voice_id")

    brand.setdefault("voicePresets", []).append({
        "id": voice_id,
        "name": name.strip(),
        "source": "cloned",
    })
    brands.save_brands(all_brands)
    return {"id": voice_id, "name": name.strip(), "source": "cloned"}


# ══════════════════════════════════════════════════════════════
#  TTS
# ══════════════════════════════════════════════════════════════

@app.post("/api/tts")
async def text_to_speech(req: TTSRequest):
    """Generate speech from text — returns streaming audio."""
    try:
        audio_bytes = tts.generate_audio(
            text=req.text,
            voice_id=req.voice_id,
            model_id=req.model_id,
            output_format=req.output_format,
            stability=req.stability,
            similarity_boost=req.similarity_boost,
            style=req.style,
            use_speaker_boost=req.use_speaker_boost,
            speed=req.speed,
        )
        return StreamingResponse(
            io.BytesIO(audio_bytes),
            media_type="audio/mpeg",
            headers={"Content-Disposition": "inline; filename=speech.mp3"},
        )
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"TTS error: {str(e)}")


# ══════════════════════════════════════════════════════════════
#  Static Ad Templates
# ══════════════════════════════════════════════════════════════

@app.get("/api/tools/static-ad/templates")
def get_static_ad_templates():
    templates_file = Path(__file__).parent / "tools" / "static_ad" / "templates.json"
    if templates_file.exists():
        return {"templates": json.loads(templates_file.read_text())}
    return {"templates": []}


@app.get("/api/tools/carousel-creator/types")
def get_carousel_types():
    types_file = Path(__file__).parent / "tools" / "carousel_creator" / "carousel_types.json"
    if types_file.exists():
        return {"types": json.loads(types_file.read_text())}
    return {"types": []}


# ══════════════════════════════════════════════════════════════
#  Image Analysis (Gemini Vision)
# ══════════════════════════════════════════════════════════════

@app.post("/api/analyze/image")
async def analyze_image(
    image: UploadFile = File(...),
    type: str = Form("product"),
    name: str = Form(""),
):
    """Analyze an image with Gemini Vision and return a description."""
    if not image_analysis.is_configured():
        raise HTTPException(status_code=500, detail="GEMINI_API_KEY not configured")
    try:
        data = await image.read()
        ct = image.content_type or "image/jpeg"
        if type == "avatar":
            desc = await image_analysis.describe_avatar(data, ct, name)
        else:
            desc = await image_analysis.describe_product(data, ct, name)
        return {"description": desc}
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


@app.post("/api/analyze/pose")
async def analyze_pose_reference(image: UploadFile = File(...)):
    """Analyze a reference image and extract ONLY pose/body position description (ignores style/lighting)."""
    if not image_analysis.is_configured():
        raise HTTPException(status_code=500, detail="GEMINI_API_KEY not configured")
    try:
        data = await image.read()
        ct = image.content_type or "image/jpeg"
        pose_description = await image_analysis.analyze_pose(data, ct)
        return {"pose_description": pose_description}
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


@app.post("/api/image/crop")
async def crop_image_top(payload: dict = Body(...)):
    """Recorte determinístico desde el TOP, preservando el aspect ratio original — para
    garantizar planos que Nano Banana ignora (ej. americano: cuerpo entero → medio muslo).
    `keep_top` = fracción de alto a conservar desde arriba (0.65 ≈ americano). Fetch → PIL →
    re-upload a Fal → {url}. Fail-open: devuelve la url original si algo falla."""
    url = payload.get("image_url")
    if not url:
        raise HTTPException(status_code=400, detail="Falta 'image_url'.")
    keep = max(0.3, min(1.0, float(payload.get("keep_top", 0.65))))
    # anchor: "top" (default, ej. americano recorta pies) | "bottom" (ej. detalle inferior:
    # conserva de la cintura para abajo, recorta cabeza/torso).
    anchor = str(payload.get("anchor", "top")).lower()
    try:
        from PIL import Image
        async with httpx.AsyncClient(timeout=60) as client:
            r = await client.get(url)
            r.raise_for_status()
            img_bytes = r.content
        im = Image.open(io.BytesIO(img_bytes)).convert("RGB")
        w, h = im.size
        new_w, new_h = int(w * keep), int(h * keep)   # k×k → preserva el aspect original
        left = (w - new_w) // 2
        top = (h - new_h) if anchor == "bottom" else 0
        cropped = im.crop((left, top, left + new_w, top + new_h))
        buf = io.BytesIO()
        cropped.save(buf, "PNG")
        fal_url = await kling_video.upload_image(buf.getvalue(), "cropped.png", "image/png")
        return {"url": fal_url}
    except Exception as e:
        print(f"[image-crop] fail-open ({e}) — devuelvo original")
        return {"url": url}


@app.post("/api/image/composite-bg")
async def composite_bg(payload: dict = Body(...)):
    """Composite determinístico: recorta el sujeto (BiRefNet) y lo pega sobre el fondo real
    (seamless), con una sombra de contacto suave bajo los pies. Garantiza fondo 100% consistente
    sin depender de que Nano lo respete. Fail-open: devuelve la imagen original si algo falla."""
    image = payload.get("image")
    background = payload.get("background")            # imagen (dataUrl/URL) — opcional
    background_color = payload.get("background_color")  # hex sólido "#ededed" — opcional, gana
    add_shadow = bool(payload.get("add_shadow", True))
    if not image or (not background and not background_color):
        raise HTTPException(status_code=400, detail="Faltan 'image' y 'background' o 'background_color'.")

    def _hex_rgb(h: str):
        h = (h or "#ededed").strip().lstrip("#")
        if len(h) == 3:
            h = "".join(c * 2 for c in h)
        try:
            return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))
        except Exception:
            return (237, 237, 237)

    try:
        from PIL import Image as PILImage, ImageOps, ImageDraw, ImageFilter

        async def _to_public_url(src: str) -> str:
            """BiRefNet necesita URL pública. data:/static/localhost → subir a Fal."""
            if src.startswith("http") and "localhost" not in src and "127.0.0.1" not in src and "/static/" not in src:
                return src
            img_bytes, mime = await _resolve_image_bytes(src)
            ext = {"image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp"}.get(mime, ".png")
            return await kling_video.upload_image(img_bytes, f"src{ext}", mime)

        # 1) Recorte del sujeto (BiRefNet)
        gen_url = await _to_public_url(image)
        cutout_url = await fal_rembg.remove_background(gen_url)

        # 2) Descargar cutout (+ fondo imagen si corresponde)
        async with httpx.AsyncClient(timeout=90, follow_redirects=True) as client:
            cutout_bytes = (await client.get(cutout_url)).content
        bg_bytes = None
        if not background_color and background:
            bg_bytes, _ = await _resolve_image_bytes(background)

        # 3) Composite con PIL
        cutout = PILImage.open(io.BytesIO(cutout_bytes)).convert("RGBA")
        W, H = cutout.size
        if background_color:
            # Seamless de estudio SINTÉTICO (no un color plano — eso flotaba). Base = el tono
            # elegido, con un gradiente vertical sutil (un poco más oscuro arriba, aclarando
            # hacia el centro-abajo) → da profundidad de infinity-cove sin depender de archivos.
            base_rgb = _hex_rgb(background_color)
            dark_rgb = tuple(max(0, c - 16) for c in base_rgb)
            base_img = PILImage.new("RGB", (W, H), base_rgb)
            dark_img = PILImage.new("RGB", (W, H), dark_rgb)
            grad = PILImage.new("L", (W, H), 0)
            gd = ImageDraw.Draw(grad)
            for y in range(H):
                frac = max(0.0, 1.0 - y / (H * 0.55))   # 1 arriba → 0 a ~55% de alto
                gd.line([(0, y), (W, y)], fill=int(70 * frac))
            bg = PILImage.composite(dark_img, base_img, grad)
        else:
            bg = PILImage.open(io.BytesIO(bg_bytes)).convert("RGB")
            bg = ImageOps.fit(bg, (W, H), PILImage.LANCZOS)   # cover WxH (center-crop)
        canvas = bg.convert("RGBA")

        if add_shadow:
            alpha = cutout.getchannel("A")
            bbox = alpha.getbbox()
            # Sombra solo en planos con piso (pies por encima del borde inferior).
            if bbox and bbox[3] < H - int(0.005 * H):
                l, t, r, b = bbox
                # Sombra SUTIL: una sola elipse suave, baja opacidad y MUY difuminada, anclada a
                # los pies reales (banda inferior de la silueta). Apenas insinúa el apoyo — NO
                # un bloque oscuro. La clave que pidió el cliente: sutil.
                band_top = max(t, b - int(0.04 * H))
                fb = alpha.crop((0, band_top, W, b)).getbbox()
                fl, fr = (fb[0], fb[2]) if fb else (l, r)
                fcx = (fl + fr) // 2
                fw = max(30, fr - fl)
                # Sombra de contacto SUTIL: chata, pegada a los pies y difundida hacia ATRÁS
                # (arriba en el frame) + un leve corrimiento lateral. NO hacia adelante/cámara.
                off = int(fw * 0.15)              # leve corrimiento lateral
                ew, eh = int(fw * 1.9), max(12, int(0.020 * H))
                cxs = fcx + off
                cy = b - int(eh * 0.35)           # centro apenas por detrás del contacto
                shadow = PILImage.new("RGBA", (W, H), (0, 0, 0, 0))
                sd = ImageDraw.Draw(shadow)
                # halo suave amplio + núcleo un poco más presente para que SE NOTE sin ser duro
                sd.ellipse([cxs - ew // 2, cy - eh // 2, cxs + ew // 2, cy + eh // 2], fill=(0, 0, 0, 70))
                ew2, eh2 = int(fw * 1.1), max(7, int(0.011 * H))
                sd.ellipse([cxs - ew2 // 2, b - eh2 // 2, cxs + ew2 // 2, b + eh2 // 2], fill=(0, 0, 0, 115))
                shadow = shadow.filter(ImageFilter.GaussianBlur(max(9, int(0.016 * W))))
                canvas = PILImage.alpha_composite(canvas, shadow)

        canvas = PILImage.alpha_composite(canvas, cutout)
        out = canvas.convert("RGB")
        buf = io.BytesIO()
        out.save(buf, "JPEG", quality=95)
        fal_url = await kling_video.upload_image(buf.getvalue(), "composite.jpg", "image/jpeg")
        return {"url": fal_url}
    except Exception as e:
        print(f"[composite-bg] fail-open ({e}) — devuelvo original")
        return {"url": image}


@app.post("/api/image/repaint-bg")
async def repaint_bg(payload: dict = Body(...)):
    """Repinta SOLO el fondo a un color exacto (ej. #ededed) SIN recortar/pegar a la persona
    (por eso no hay halo) y CONSERVANDO la sombra natural (desplaza el tono del fondo hacia el
    target manteniendo la variación de luminancia). Fail-open: devuelve la imagen original."""
    image = payload.get("image")
    target_hex = payload.get("color") or "#ededed"
    if not image:
        raise HTTPException(status_code=400, detail="Falta 'image'.")

    def _hex_rgb(h: str):
        h = (h or "#ededed").strip().lstrip("#")
        if len(h) == 3:
            h = "".join(c * 2 for c in h)
        try:
            return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))
        except Exception:
            return (237, 237, 237)

    try:
        from PIL import Image as PILImage

        # imagen a URL pública para BiRefNet
        if image.startswith("http") and "localhost" not in image and "127.0.0.1" not in image and "/static/" not in image:
            gen_url = image
        else:
            ib, mime = await _resolve_image_bytes(image)
            ext = {"image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp"}.get(mime, ".png")
            gen_url = await kling_video.upload_image(ib, f"src{ext}", mime)

        cutout_url = await fal_rembg.remove_background(gen_url)   # BiRefNet → alpha = persona
        async with httpx.AsyncClient(timeout=90, follow_redirects=True) as client:
            cutout_bytes = (await client.get(cutout_url)).content
        orig_bytes, _ = await _resolve_image_bytes(gen_url)

        original = PILImage.open(io.BytesIO(orig_bytes)).convert("RGB")
        cutout = PILImage.open(io.BytesIO(cutout_bytes)).convert("RGBA")
        if cutout.size != original.size:
            cutout = cutout.resize(original.size)
        from PIL import ImageFilter as _IF
        person_mask = cutout.getchannel("A")   # 255 = persona, 0 = fondo
        # Erosionar un toque la persona → el shift de fondo cubre el borde exterior del pelo y
        # no queda un ring del color viejo. Como el shift es chico (gris→gris), no tiñe el pelo.
        person_mask = person_mask.filter(_IF.MinFilter(5))
        W, H = original.size

        # Tono base del fondo que generó Nano: promedio de parches de las esquinas SUPERIORES
        # (siempre fondo plano; la sombra vive abajo, así no la contaminamos).
        pw, ph = max(4, W // 12), max(4, H // 12)
        def _avg(box):
            return original.crop(box).resize((1, 1)).getpixel((0, 0))
        c1 = _avg((0, 0, pw, ph))
        c2 = _avg((W - pw, 0, W, ph))
        base = tuple((c1[i] + c2[i]) // 2 for i in range(3))
        target = _hex_rgb(target_hex)
        offset = tuple(target[i] - base[i] for i in range(3))

        # Desplazar TODA la imagen por el offset (mantiene la sombra: un pixel más oscuro que el
        # base sigue más oscuro que el target por la misma cantidad).
        ch = list(original.split())
        for i in range(3):
            o = offset[i]
            ch[i] = ch[i].point(lambda p, o=o: max(0, min(255, p + o)))
        shifted = PILImage.merge("RGB", ch)

        # APLANAR el fondo para que salga CONSISTENTE entre shots. El offset-shift solo iguala
        # el tono medio, pero preserva toda la variación de luminancia: el glow/vignette que Nano
        # mete en algunos shots queda MÁS CLARO que el target y sobrevive (centro blanqueado).
        # Con un min por canal contra el target (ImageChops.darker) bajamos cualquier zona más
        # clara que #ededed a exactamente #ededed → fondo plano y uniforme, idéntico en todos los
        # shots. La sombra (más OSCURA que el target) es < target → el min la deja intacta.
        from PIL import ImageChops as _IC
        flat = PILImage.new("RGB", original.size, target)
        flattened_bg = _IC.darker(shifted, flat)

        # Persona = pixeles originales; fondo = aplanado. El borde (mask ~gris) mezcla dos
        # grises claros → sin fringe.
        out = PILImage.composite(original, flattened_bg, person_mask)
        buf = io.BytesIO()
        # PNG (lossless): la generación viene en PNG y no queremos meter una recompresión
        # JPEG encima (ablandaba/artefactaba, sobre todo en 4K). El repintado solo toca el
        # fondo; la persona debe quedar pixel-idéntica a la original.
        out.save(buf, "PNG")
        fal_url = await kling_video.upload_image(buf.getvalue(), "repaint.png", "image/png")
        return {"url": fal_url}
    except Exception as e:
        print(f"[repaint-bg] fail-open ({e}) — devuelvo original")
        return {"url": image}


@app.get("/api/llm/health")
async def llm_health():
    """Estado real de cada proveedor de LLM + que modelo usa cada tarea.

    Nace del incidente 2026-09: el analisis fallaba en silencio (fail-open) y no
    habia forma de distinguir "proveedor caido" de "prompt malo". Con esto se ve
    en una llamada.
    """
    return await llm_router.health()


@app.post("/api/analyze/pose-ref")
async def analyze_pose_ref_decoys(image: UploadFile = File(...)):
    """Ecommerce Pack pose-transfer: describe la postura + encuadre Y nombra los decoys
    (ropa/pelo/props/fondo) a ignorar de la imagen de pose. Fail-open: {pose:"", ignore:""}."""
    if not image_analysis.is_configured():
        return {"pose": "", "ignore": "", "framing": ""}
    try:
        data = await image.read()
        ct = image.content_type or "image/jpeg"
        return await image_analysis.describe_pose_ref(data, ct)
    except Exception:
        return {"pose": "", "ignore": "", "framing": ""}


@app.post("/api/analyze/reference")
async def analyze_reference_image(image: UploadFile = File(...)):
    """
    Classify an uploaded reference image to route it to the right slot.
    Returns: {type, confidence, description, suggested_slot}.
    """
    if not image_analysis.is_configured():
        raise HTTPException(status_code=500, detail="GEMINI_API_KEY not configured")
    try:
        data = await image.read()
        ct = image.content_type or "image/jpeg"
        return await image_analysis.classify_reference(data, ct)
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


# ══════════════════════════════════════════════════════════════
#  Instagram Scraper (via Apify)
# ══════════════════════════════════════════════════════════════

class InstagramScrapeRequest(BaseModel):
    url: str


@app.post("/api/integrations/instagram/scrape")
async def instagram_scrape_post(req: InstagramScrapeRequest):
    """Scrape an Instagram post (or carousel) via Apify and return normalized slides."""
    if not instagram_scraper.is_configured():
        raise HTTPException(status_code=500, detail="APIFY_API_KEY no configurado en backend/.env")
    try:
        raw = await instagram_scraper.scrape_post(req.url)
        normalized = await instagram_scraper.normalize_post(raw)
        return normalized
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=502, detail=f"Apify error: {str(e)[:300]}")


class InstagramReplicateRequest(BaseModel):
    url: str
    brandId: str


@app.post("/api/integrations/instagram/replicate-analysis")
async def instagram_replicate_analysis(req: InstagramReplicateRequest):
    """Scrape an IG carousel + analyze with Gemini Vision + return a brief that replicates
    the same narrative structure for the given brand."""
    if not instagram_scraper.is_configured():
        raise HTTPException(status_code=500, detail="APIFY_API_KEY no configurado")
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, req.brandId)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    try:
        # 1) Scrape
        raw = await instagram_scraper.scrape_post(req.url)
        normalized = await instagram_scraper.normalize_post(raw)

        # 2) Build a compact brand summary for the analyzer
        dna = brand.get("dna") or {}
        ds = brand.get("designSystem") or {}
        biz = brand.get("business") or {}
        summary_parts: list[str] = []
        if brand.get("name"): summary_parts.append(f"Marca: {brand['name']}")
        if biz.get("description"): summary_parts.append(f"Negocio: {biz['description']}")
        if biz.get("value_prop"): summary_parts.append(f"Value prop: {biz['value_prop']}")
        if dna.get("audience"): summary_parts.append(f"Audiencia: {dna['audience']}")
        if dna.get("tone"): summary_parts.append(f"Tono: {', '.join(dna['tone'])}")
        if dna.get("personality"): summary_parts.append(f"Personalidad: {dna['personality']}")
        if dna.get("forbidden_words"): summary_parts.append(f"Palabras prohibidas: {', '.join(dna['forbidden_words'])}")
        if ds.get("photoStyle"): summary_parts.append(f"Estilo visual: {ds['photoStyle']}")
        # Fallback: full brand context if DNA/DS are empty
        if not summary_parts and brand.get("brandContext"):
            summary_parts.append(brand["brandContext"][:6000])
        brand_summary = "\n".join(summary_parts)

        # 3) Detect language from brand summary (very rough — defaults to es)
        sample = brand_summary.lower()
        lang = "en" if (
            sample.count(" the ") + sample.count(" and ") + sample.count(" of ") > 6
            and sample.count(" de ") + sample.count(" la ") + sample.count(" el ") < 4
        ) else "es"

        # 4) Analyze with Gemini Vision
        analysis = await instagram_scraper.analyze_carousel_for_replication(
            normalized, brand_summary, lang
        )

        return {
            "scraped": normalized,
            **analysis,
        }
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=502, detail=f"Replicate analysis error: {str(e)[:300]}")


class InstagramProfileScrapeRequest(BaseModel):
    username_or_url: str
    posts_limit: int = 12


@app.post("/api/analyze/visual-guide")
async def analyze_visual_guide(
    images: list[UploadFile] = File(...),
    brand_context: str = Form(""),
):
    """Analyze multiple reference images and extract a visual style guide."""
    if not image_analysis.is_configured():
        raise HTTPException(status_code=500, detail="GEMINI_API_KEY not configured")
    try:
        refs = []
        for img in images:
            data = await img.read()
            ct = img.content_type or "image/jpeg"
            refs.append((data, ct))
        guide = await image_analysis.extract_visual_guide(refs, brand_context)
        return {"visual_guide": guide}
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


# ══════════════════════════════════════════════════════════════
#  Content Analyzer (Video Intelligence)
# ══════════════════════════════════════════════════════════════

from services import jobs as jobs_service  # noqa: E402 — trabajos de fondo (infra-v1)


async def _upload_copy(video: Optional[UploadFile]) -> Optional[UploadFile]:
    """Copia en memoria un archivo subido: el pedido termina enseguida y el trabajo de fondo
    lo sigue leyendo después (el original se cierra al terminar el pedido)."""
    if not video or not video.filename:
        return None
    import io
    from starlette.datastructures import Headers, UploadFile as StarletteUpload
    data = await video.read()
    return StarletteUpload(file=io.BytesIO(data), filename=video.filename,
                           headers=Headers({"content-type": video.content_type or "video/mp4"}))


@app.post("/api/analyze/video")
async def analyze_video(
    url: str = Form(""),
    video: UploadFile = File(None),
    brand_context: str = Form(""),
    async_job: bool = Query(False, alias="async"),
):
    """Analyze a video with Gemini Vision. Accepts URL or direct upload.
    Con ?async=1 corre de fondo (puede pasar los ~100 s que corta Cloudflare): devuelve job_id."""
    if async_job:
        up = await _upload_copy(video)
        return {"job_id": jobs_service.start("analyze-video", analyze_video(url=url, video=up, brand_context=brand_context, async_job=False))}
    if not image_analysis.is_configured():
        raise HTTPException(status_code=500, detail="GEMINI_API_KEY not configured")

    video_bytes = None
    mime_type = "video/mp4"
    source_url = url
    work_dir = None

    try:
        if video and video.filename:
            # Direct upload
            video_bytes = await video.read()
            mime_type = video.content_type or "video/mp4"
            print(f"[content-analyzer] Uploaded video: {len(video_bytes) / 1024 / 1024:.1f}MB")
        elif url.strip():
            clean_url = url.strip()
            is_tiktok = "tiktok.com" in clean_url or "vm.tiktok.com" in clean_url

            if is_tiktok:
                # tikwm.com: free API, no auth, reliable TikTok downloads
                print(f"[content-analyzer] TikTok URL — using tikwm.com")
                dl = await video_download.download_tiktok_tikwm(clean_url)
                work_dir = dl.get("work_dir")
                video_path = Path(dl["path"])
                video_bytes = video_path.read_bytes()
                mime_type = "video/mp4"
                print(f"[content-analyzer] tikwm: {len(video_bytes) / 1024 / 1024:.1f}MB")
            else:
                # Download via yt-dlp (YouTube, Instagram, direct links)
                dl = await video_download.download_video(clean_url)
                work_dir = dl.get("work_dir")
                video_path = Path(dl["path"])
                video_bytes = video_path.read_bytes()
                ext = video_path.suffix.lower()
                mime_map = {".mp4": "video/mp4", ".webm": "video/webm", ".mkv": "video/x-matroska"}
                mime_type = mime_map.get(ext, "video/mp4")
                print(f"[content-analyzer] yt-dlp download: {len(video_bytes) / 1024 / 1024:.1f}MB")
        else:
            raise HTTPException(status_code=400, detail="Provide a video URL or upload a video file")

        # Send full video to Gemini
        analysis_raw = await image_analysis.analyze_video_direct(
            video_bytes, mime_type, source_url, brand_context
        )

        # Parse JSON
        clean = analysis_raw.strip()
        if clean.startswith("```json"):
            clean = clean.replace("```json", "").replace("```", "").strip()
        elif clean.startswith("```"):
            clean = clean.replace("```", "").strip()
        if not clean.startswith("{"):
            start = clean.find("{")
            if start != -1:
                clean = clean[start:]
        try:
            analysis = json.loads(clean)
        except json.JSONDecodeError:
            analysis = {"raw": analysis_raw}

        return {
            "analysis": analysis,
            "source_url": source_url,
            "video_size_mb": round(len(video_bytes) / 1024 / 1024, 1),
        }

    finally:
        if work_dir:
            import shutil
            shutil.rmtree(work_dir, ignore_errors=True)


class CurateMotionRequest(BaseModel):
    text: str
    sceneContext: str = ""


@app.post("/api/curate/motion")
async def curate_motion(req: CurateMotionRequest):
    """Toma texto libre del usuario y devuelve motion prompt curado en inglés."""
    if not image_analysis.is_configured():
        raise HTTPException(status_code=500, detail="GEMINI_API_KEY not configured")
    if not req.text.strip():
        return {"motion": ""}
    motion = await image_analysis.curate_motion_prompt(req.text.strip(), req.sceneContext)
    return {"motion": motion}


@app.post("/api/analyze/motion")
async def analyze_motion(
    url: str = Form(""),
    video: UploadFile = File(None),
    image_context: str = Form(""),
    async_job: bool = Query(False, alias="async"),
):
    """Versión liviana de /api/analyze/video — devuelve solo motion suggestions
    listas para inyectar al prompt de Kling. Usado por el step Animate para
    "inspirar" el motion de un clip desde un video de referencia (URL o upload).
    Con ?async=1 corre de fondo y devuelve job_id.
    """
    if async_job:
        up = await _upload_copy(video)
        return {"job_id": jobs_service.start("analyze-motion", analyze_motion(url=url, video=up, image_context=image_context, async_job=False))}
    if not image_analysis.is_configured():
        raise HTTPException(status_code=500, detail="GEMINI_API_KEY not configured")

    video_bytes = None
    mime_type = "video/mp4"
    work_dir = None

    try:
        if video and video.filename:
            video_bytes = await video.read()
            mime_type = video.content_type or "video/mp4"
        elif url.strip():
            clean_url = url.strip()
            is_tiktok = "tiktok.com" in clean_url or "vm.tiktok.com" in clean_url
            if is_tiktok:
                dl = await video_download.download_tiktok_tikwm(clean_url)
            else:
                dl = await video_download.download_video(clean_url)
            work_dir = dl.get("work_dir")
            video_path = Path(dl["path"])
            video_bytes = video_path.read_bytes()
            ext = video_path.suffix.lower()
            mime_map = {".mp4": "video/mp4", ".webm": "video/webm", ".mkv": "video/x-matroska"}
            mime_type = mime_map.get(ext, "video/mp4")
        else:
            raise HTTPException(status_code=400, detail="Provide a video URL or upload a video file")

        result = await image_analysis.analyze_motion_from_video(
            video_bytes, mime_type, image_context
        )
        return result

    finally:
        if work_dir:
            import shutil
            shutil.rmtree(work_dir, ignore_errors=True)


# ══════════════════════════════════════════════════════════════
#  Asset Matcher — cross-reference detected_assets vs brand kit
# ══════════════════════════════════════════════════════════════

class MatchAssetsRequest(BaseModel):
    brandId: str
    detected: dict  # { persons: [...], outfits: [...], products: [...], locations: [...] }


@app.post("/api/analyze/match-assets")
async def analyze_match_assets(req: MatchAssetsRequest):
    """Given detected_assets + brand, suggest the best brand asset for each detection."""
    if not asset_matcher.is_configured():
        raise HTTPException(status_code=500, detail="GEMINI_API_KEY not configured")
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, req.brandId)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    try:
        matches = await asset_matcher.match_assets(req.detected, brand)
        return {"matches": matches}
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Matcher error: {str(e)[:300]}")


class TikTokProfileRequest(BaseModel):
    profile_url: str
    limit: int = 10


@app.post("/api/tiktok/top-videos")
async def tiktok_top_videos(req: TikTokProfileRequest):
    """Scrape a TikTok profile and return top videos by engagement rate."""
    if not apify_tiktok.is_configured():
        raise HTTPException(status_code=500, detail="APIFY_API_KEY not configured")
    try:
        videos = await apify_tiktok.get_profile_top_videos(req.profile_url, req.limit)
        return {"videos": videos, "total": len(videos)}
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


# ══════════════════════════════════════════════════════════════
#  Upload-to-Fal — turn a data URL / base64 / file into a public Fal URL.
#  Used by Manual Lab before sending refs to Kling/Seedance because Fal rejects
#  long data: URIs ("URL too long" errors on long base64 strings).
# ══════════════════════════════════════════════════════════════

class UploadDataUrlRequest(BaseModel):
    """`data` may be a `data:image/png;base64,...` URL or a raw base64 string."""
    data: str
    filename: Optional[str] = None
    mime: Optional[str] = None


@app.post("/api/upload-to-fal")
async def upload_to_fal(req: UploadDataUrlRequest):
    """Decode a data URL / base64 string and re-host it on Fal Storage. Returns a public URL."""
    import base64
    raw = (req.data or "").strip()
    if not raw:
        raise HTTPException(400, "Empty data")

    mime = req.mime or "image/png"
    payload = raw
    # Strip the data: prefix if present and recover the real mime from it.
    if payload.startswith("data:"):
        head, _, b64 = payload.partition(",")
        # head looks like `data:image/png;base64`
        try:
            mime = head.split(";")[0].split(":", 1)[1] or mime
        except Exception:
            pass
        payload = b64

    try:
        image_bytes = base64.b64decode(payload, validate=False)
    except Exception as e:
        raise HTTPException(400, f"Invalid base64: {e}")
    if not image_bytes:
        raise HTTPException(400, "Empty image bytes")

    ext = (mime.split("/", 1)[-1] or "png").split("+")[0]
    filename = req.filename or f"lab_ref_{uuid.uuid4().hex[:10]}.{ext}"

    try:
        url = await kling_video.upload_image(image_bytes, filename, mime)
    except Exception as e:
        raise HTTPException(502, f"Fal upload failed: {e}")
    return {"url": url, "size_bytes": len(image_bytes), "mime": mime}


@app.post("/api/tts/generate-and-upload")
async def tts_generate_and_upload(req: TTSRequest):
    """Generate TTS audio and upload to Fal Storage. Returns the Fal URL."""
    try:
        audio_bytes = tts.generate_audio(
            text=req.text,
            voice_id=req.voice_id,
            model_id=req.model_id,
            output_format=req.output_format,
            stability=req.stability,
            similarity_boost=req.similarity_boost,
            style=req.style,
            use_speaker_boost=req.use_speaker_boost,
            speed=req.speed,
        )
        # Upload to Fal Storage
        fal_url = await kling_video.upload_image(
            audio_bytes, "speech.mp3", "audio/mpeg"
        )
        return {"fal_url": fal_url, "size_bytes": len(audio_bytes)}
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"TTS+Upload error: {str(e)}")


# ══════════════════════════════════════════════════════════════
#  HeyGen Routes
# ══════════════════════════════════════════════════════════════


# ══════════════════════════════════════════════════════════════
#  Fal AI Lip Sync Routes
# ══════════════════════════════════════════════════════════════

@app.post("/api/fal/lipsync")
async def fal_create_lipsync(
    audio: UploadFile = File(...),
    video_url: str = Form(...),
    sync_mode: str = Form("cut_off"),
    title: str = Form("UGC Lip Sync"),
):
    """
    All-in-one Fal lip sync endpoint:
    1. Uploads audio to Fal storage
    2. Submits lip sync job with video_url + audio_url
    Returns request_id for status polling.
    """
    if not fal_lipsync.is_configured():
        raise HTTPException(status_code=500, detail="FAL_KEY not configured")

    audio_bytes = await audio.read()

    try:
        # Step 1: Upload audio to Fal storage
        audio_url = await fal_lipsync.upload_file_v2(
            audio_bytes,
            audio.filename or "audio.mp3",
            "audio/mpeg",
        )
        if not audio_url:
            raise Exception("No audio URL from Fal upload")

        # Step 2: Submit lip sync job
        request_id = await fal_lipsync.create_lipsync(
            video_url=video_url,
            audio_url=audio_url,
            sync_mode=sync_mode,
        )

        # If sync result (immediate)
        if request_id.startswith("SYNC:"):
            return {
                "request_id": request_id,
                "status": "completed",
                "video_url": request_id[5:],
            }

        return {"request_id": request_id, "status": "pending"}
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Fal lip sync failed: {str(e)}")


@app.get("/api/fal/lipsync/{request_id}/status")
async def fal_lipsync_status(request_id: str):
    if not fal_lipsync.is_configured():
        raise HTTPException(status_code=500, detail="FAL_KEY not configured")
    try:
        return await fal_lipsync.get_status(request_id)
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


@app.get("/api/fal/lipsync/{request_id}/result")
async def fal_lipsync_result(request_id: str):
    if not fal_lipsync.is_configured():
        raise HTTPException(status_code=500, detail="FAL_KEY not configured")
    try:
        return await fal_lipsync.get_result(request_id)
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


# ══════════════════════════════════════════════════════════════
#  Talking-character (audio-driven, labios): OmniHuman v1.5 / Kling AI Avatar
#  image_url + audio → video con la boca sincronizada. model = omnihuman |
#  kling_avatar_std | kling_avatar_pro. El clip dura lo que el audio.
# ══════════════════════════════════════════════════════════════

def _talking_service(model: str):
    return kling_avatar if (model or "").startswith("kling_avatar") else omnihuman

@app.post("/api/fal/talking")
async def fal_create_talking(
    audio: UploadFile = File(...),
    image_url: str = Form(...),
    model: str = Form("omnihuman"),
):
    if not omnihuman.is_configured():
        raise HTTPException(status_code=500, detail="FAL_KEY not configured")
    audio_bytes = await audio.read()
    try:
        audio_url = await omnihuman.upload_file_v2(audio_bytes, audio.filename or "audio.mp3", "audio/mpeg")
        if not audio_url:
            raise Exception("No audio URL from Fal upload")
        if (model or "").startswith("kling_avatar"):
            tier = "pro" if model.endswith("pro") else "standard"
            request_id = await kling_avatar.create_talking_video(image_url, audio_url, tier=tier)
        else:
            request_id = await omnihuman.create_talking_video(image_url, audio_url, resolution="720p")
        if request_id.startswith("SYNC:"):
            return {"request_id": request_id, "status": "completed", "video_url": request_id[5:], "model": model}
        return {"request_id": request_id, "status": "pending", "model": model}
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Talking-video failed: {str(e)}")

@app.get("/api/fal/talking/{request_id}/status")
async def fal_talking_status(request_id: str, model: str = "omnihuman"):
    try:
        return await _talking_service(model).get_status(request_id)
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))

@app.get("/api/fal/talking/{request_id}/result")
async def fal_talking_result(request_id: str, model: str = "omnihuman"):
    try:
        return await _talking_service(model).get_result(request_id)
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


# ══════════════════════════════════════════════════════════════
#  Música de fondo — Lyria 2 (instrumental). mood: alegre|problematica|neutral
# ══════════════════════════════════════════════════════════════

class MusicRequest(BaseModel):
    mood: str = "neutral"
    custom: str = ""
    seed: Optional[int] = None

@app.post("/api/music/generate")
async def music_generate(req: MusicRequest):
    if not music_gen.is_configured():
        raise HTTPException(status_code=500, detail="FAL_KEY not configured")
    try:
        prompt = music_gen.build_prompt(req.mood, req.custom)
        request_id = await music_gen.create_music(prompt, seed=req.seed)
        if request_id.startswith("SYNC:"):
            return {"request_id": request_id, "status": "completed", "audio_url": request_id[5:]}
        return {"request_id": request_id, "status": "pending"}
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Music generation failed: {str(e)}")

@app.get("/api/music/{request_id}/status")
async def music_status(request_id: str):
    try:
        return await music_gen.get_status(request_id)
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))

@app.get("/api/music/{request_id}/result")
async def music_result(request_id: str):
    try:
        return await music_gen.get_result(request_id)
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


# ══════════════════════════════════════════════════════════════
#  HeyGen Avatar 4 (via Fal) — Talking Head Video
# ══════════════════════════════════════════════════════════════

class HeyGenAvatar4Request(BaseModel):
    image_url: str
    prompt: str = ""
    voice: str = "Melissa"
    audio_url: str = ""
    expression: str = ""
    talking_style: str = "expressive"
    resolution: str = "720p"
    aspect_ratio: str = "9:16"


@app.post("/api/heygen-avatar4/create")
async def heygen_avatar4_create(req: HeyGenAvatar4Request):
    if not heygen_avatar4.is_configured():
        raise HTTPException(status_code=500, detail="FAL_KEY not configured")
    try:
        import base64 as _base64
        audio_url = req.audio_url
        image_url = req.image_url

        # If audio_url is a data URI, upload to Fal storage so HeyGen can fetch it
        if audio_url and audio_url.startswith("data:"):
            try:
                header, encoded = audio_url.split(",", 1)
                audio_bytes = _base64.b64decode(encoded)
                ct = header.split(";")[0].replace("data:", "") or "audio/mpeg"
                ext = ".mp3" if "mpeg" in ct else ".wav"
                audio_url = await kling_video.upload_image(audio_bytes, f"speech{ext}", ct)
                print(f"[heygen-avatar4] Uploaded data URI audio to Fal: {audio_url[:80]}")
            except Exception as e:
                print(f"[heygen-avatar4] Failed to upload data URI audio: {e}")

        # If image_url is a localhost/local URL, upload to Fal storage
        if image_url and ("localhost" in image_url or "127.0.0.1" in image_url or image_url.startswith("/static/")):
            try:
                async with httpx.AsyncClient(timeout=30) as client:
                    img_resp = await client.get(image_url if image_url.startswith("http") else f"http://localhost:8000{image_url}")
                if img_resp.status_code == 200:
                    ct = img_resp.headers.get("content-type", "image/jpeg")
                    image_url = await kling_video.upload_image(img_resp.content, "avatar.jpg", ct)
                    print(f"[heygen-avatar4] Uploaded local image to Fal: {image_url[:80]}")
            except Exception as e:
                print(f"[heygen-avatar4] Failed to upload local image: {e}")

        request_id = await heygen_avatar4.create_video(
            image_url=image_url,
            prompt=req.prompt,
            voice=req.voice,
            audio_url=audio_url,
            expression=req.expression,
            talking_style=req.talking_style,
            resolution=req.resolution,
            aspect_ratio=req.aspect_ratio,
        )
        return {"request_id": request_id, "status": "pending"}
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


@app.get("/api/heygen-avatar4/status/{request_id}")
async def heygen_avatar4_status(request_id: str):
    if not heygen_avatar4.is_configured():
        raise HTTPException(status_code=500, detail="FAL_KEY not configured")
    try:
        return await heygen_avatar4.get_status(request_id)
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


@app.get("/api/heygen-avatar4/result/{request_id}")
async def heygen_avatar4_result(request_id: str):
    if not heygen_avatar4.is_configured():
        raise HTTPException(status_code=500, detail="FAL_KEY not configured")
    try:
        return await heygen_avatar4.get_result(request_id)
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


# ══════════════════════════════════════════════════════════════
#  Sync Lipsync V3 (via Fal) — video + audio → lipsync video
# ══════════════════════════════════════════════════════════════

class SyncLipsyncRequest(BaseModel):
    video_url: str
    audio_url: str
    sync_mode: str = "cut_off"


@app.post("/api/synclipsync/create")
async def synclipsync_create(req: SyncLipsyncRequest):
    if not fal_synclipsync.is_configured():
        raise HTTPException(status_code=500, detail="FAL_KEY not configured")
    try:
        import base64 as _base64
        audio_url = req.audio_url
        # If audio is a data URI, upload to Fal storage first
        if audio_url and audio_url.startswith("data:"):
            try:
                header, encoded = audio_url.split(",", 1)
                audio_bytes = _base64.b64decode(encoded)
                ct = header.split(";")[0].replace("data:", "") or "audio/mpeg"
                ext = ".mp3" if "mpeg" in ct else ".wav"
                audio_url = await kling_video.upload_image(audio_bytes, f"speech{ext}", ct)
            except Exception as e:
                print(f"[synclipsync] Failed to upload data URI audio: {e}")
        request_id = await fal_synclipsync.create_lipsync(
            video_url=req.video_url,
            audio_url=audio_url,
            sync_mode=req.sync_mode,
        )
        return {"request_id": request_id, "status": "pending"}
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


@app.get("/api/synclipsync/status/{request_id}")
async def synclipsync_status(request_id: str):
    if not fal_synclipsync.is_configured():
        raise HTTPException(status_code=500, detail="FAL_KEY not configured")
    try:
        return await fal_synclipsync.get_status(request_id)
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


@app.get("/api/synclipsync/result/{request_id}")
async def synclipsync_result(request_id: str):
    if not fal_synclipsync.is_configured():
        raise HTTPException(status_code=500, detail="FAL_KEY not configured")
    try:
        return await fal_synclipsync.get_result(request_id)
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


# ══════════════════════════════════════════════════════════════
#  Google Veo 3.1 — Image/Text-to-Video con audio nativo
#  (acepta caras que Seedance bloquea — ver docs/producto/ugc-talking-head-tests.md)
# ══════════════════════════════════════════════════════════════

class VeoImageToVideoRequest(BaseModel):
    prompt: str
    image: Optional[str] = None          # data URL | http(s) | /static/... (None = text-to-video)
    aspect_ratio: str = "9:16"
    negative_prompt: Optional[str] = None
    fast: bool = False                   # usar el modelo fast (más barato/rápido)


class VeoPollRequest(BaseModel):
    operation: str                       # el name de la operación (tiene '/', va en el body)


async def _resolve_image_bytes(image: str) -> tuple[bytes, str]:
    """data: | http(s) | /static/... → (bytes, mime)."""
    import base64 as _b64
    if image.startswith("data:"):
        header, b64 = image.split(",", 1)
        mime = header.split(":", 1)[1].split(";", 1)[0] if ":" in header else "image/jpeg"
        return _b64.b64decode(b64), mime
    url = image
    if image.startswith("/static/"):
        url = f"{os.getenv('STUDIO_SELF_URL', 'http://127.0.0.1:8000')}{image}"
    async with httpx.AsyncClient(timeout=60, follow_redirects=True) as c:
        r = await c.get(url)
    ct = r.headers.get("content-type", "image/jpeg").split(";")[0]
    return r.content, ct


@app.post("/api/veo/image-to-video")
async def veo_create(req: VeoImageToVideoRequest):
    """Envía un job Veo 3.1. Devuelve {operation} para pollear con /api/veo/poll."""
    if not veo_video.is_configured():
        raise HTTPException(status_code=500, detail="GEMINI_API_KEY not configured")
    model = veo_video.FAST_MODEL if req.fast else veo_video.DEFAULT_MODEL
    try:
        if req.image:
            img_bytes, mime = await _resolve_image_bytes(req.image)
            op = await veo_video.create_image_to_video(
                req.prompt, img_bytes, image_mime=mime,
                aspect_ratio=req.aspect_ratio, model=model, negative_prompt=req.negative_prompt,
            )
        else:
            op = await veo_video.create_text_to_video(
                req.prompt, aspect_ratio=req.aspect_ratio, model=model, negative_prompt=req.negative_prompt,
            )
        return {"operation": op}
    except Exception as e:
        print(f"[veo] submit error: {e}")
        raise HTTPException(status_code=502, detail=str(e))


@app.post("/api/veo/poll")
async def veo_poll(req: VeoPollRequest):
    """Poll de una operación Veo. Al completar, descarga el video, lo guarda en renders
    y devuelve {status:'completed', video_url:'/static/renders/...'}."""
    if not veo_video.is_configured():
        raise HTTPException(status_code=500, detail="GEMINI_API_KEY not configured")
    try:
        st = await veo_video.get_status(req.operation)
        if st["status"] != "completed":
            return st
        # completed → descargar y servir localmente (la Files API pide auth)
        video_bytes = await veo_video.download_result(req.operation)
        import uuid as _uuid
        fname = f"veo_{_uuid.uuid4().hex[:12]}.mp4"
        (_renders_dir / fname).write_bytes(video_bytes)
        return {"status": "completed", "video_url": f"/static/renders/{fname}", "error": None}
    except Exception as e:
        print(f"[veo] poll error: {e}")
        raise HTTPException(status_code=502, detail=str(e))


# ══════════════════════════════════════════════════════════════
#  Kling V2.6 Image-to-Video Routes (via Fal)
# ══════════════════════════════════════════════════════════════

class KlingFrameToFrameRequest(BaseModel):
    start_image_url: str
    end_image_url: str
    prompt: str = ""
    duration: str = "5"
    aspect_ratio: str = "9:16"
    model: Optional[str] = None  # v3-pro | v2-6-pro | v2-6-std | v2-5-turbo


@app.post("/api/kling/frame-to-frame")
async def kling_frame_to_frame(req: KlingFrameToFrameRequest):
    """Kling frame-to-frame: animate from start image to end image."""
    if not kling_video.is_configured():
        raise HTTPException(status_code=500, detail="FAL_KEY not configured")
    try:
        # Resolve local URLs
        resolved_start = req.start_image_url
        resolved_end = req.end_image_url

        static_dirs = {
            "/static/avatars/": brands.get_avatars_dir(),
            "/static/products/": brands.get_products_dir(),
            "/static/clothing/": brands.get_clothing_dir(),
            "/static/backgrounds/": brands.get_backgrounds_dir(),
        }

        for url_attr in ["start", "end"]:
            url = resolved_start if url_attr == "start" else resolved_end
            # Foto embebida (Fashion Reel "desde una foto"): decodificar y subir a Fal.
            if url and url.startswith("data:"):
                header, b64 = url.split(",", 1)
                mime = header[5:].split(";")[0] or "image/jpeg"
                fal_url = await kling_video.upload_image(base64.b64decode(b64), f"{url_attr}.jpg", mime)
                if url_attr == "start":
                    resolved_start = fal_url
                else:
                    resolved_end = fal_url
                continue
            # Normalize full localhost URLs to /static/ path
            if "localhost" in url or "127.0.0.1" in url:
                for prefix in static_dirs:
                    if prefix in url:
                        url = url[url.index(prefix):]
                        break
            if url.startswith("/static/"):
                for prefix, directory in static_dirs.items():
                    if prefix in url:
                        filename = url.split(prefix)[-1]
                        local_path = directory / filename
                        if local_path.exists():
                            with open(local_path, "rb") as f:
                                img_bytes = f.read()
                            ext = local_path.suffix.lower()
                            ct_map = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg"}
                            fal_url = await kling_video.upload_image(img_bytes, local_path.name, ct_map.get(ext, "image/jpeg"))
                            if url_attr == "start":
                                resolved_start = fal_url
                            else:
                                resolved_end = fal_url
                        break

        # Submit to Kling V3 Pro with start + end frames
        payload = {
            "prompt": req.prompt,
            "start_image_url": resolved_start,
            "end_image_url": resolved_end,
            "duration": req.duration,
            "negative_prompt": "blur, distort, and low quality",
            "generate_audio": False,
            "cfg_scale": 0.5,
        }

        fal_path = kling_video.resolve_model(req.model)
        async with httpx.AsyncClient(timeout=30) as client:
            res = await client.post(
                f"https://queue.fal.run/{fal_path}",
                headers={"Authorization": f"Key {kling_video._get_key()}", "Content-Type": "application/json"},
                json=payload,
            )

        if res.status_code not in (200, 201):
            raise Exception(f"Kling submit failed ({res.status_code}): {res.text[:400]}")

        data = res.json()
        request_id = data.get("request_id")
        if not request_id:
            video_data = data.get("video", {})
            if video_data.get("url"):
                return {"request_id": f"SYNC:{video_data['url']}", "status": "completed"}
            raise Exception(f"No request_id: {data}")

        return {"request_id": request_id, "status": "pending"}
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


@app.post("/api/kling/image-to-video")
async def kling_create_video(
    image_url: str = Form(None),
    image: UploadFile = File(None),
    prompt: str = Form(None),
    duration: str = Form("10"),
    model: str = Form(None),  # v3-pro | v2-6-pro | v2-6-std | v2-5-turbo
):
    """
    Generate a short video from a static image using Kling V2.6.
    Accepts either an image_url OR an image file upload.
    Local/relative URLs are automatically uploaded to Fal storage.
    Returns request_id for status polling.
    """
    if not kling_video.is_configured():
        raise HTTPException(status_code=500, detail="FAL_KEY not configured")

    try:
        resolved_url = None

        # Case 1: Direct file upload
        if image:
            image_bytes = await image.read()
            resolved_url = await kling_video.upload_image(
                image_bytes,
                image.filename or "avatar.jpg",
                image.content_type or "image/jpeg",
            )

        # Case 2: image_url provided
        elif image_url:
            print(f"[kling-endpoint] Received image_url: {image_url}")
            # Check if it's a local/relative URL (not accessible from Fal servers)
            is_local = (
                image_url.startswith("/static/")
                or "localhost" in image_url
                or "127.0.0.1" in image_url
            )

            if is_local:
                # Resolve local path: extract filename from /static/avatars/xxx.png
                local_path = None
                if "/static/avatars/" in image_url:
                    filename = image_url.split("/static/avatars/")[-1]
                    local_path = brands.get_avatars_dir() / filename
                    print(f"[kling-endpoint] Resolved local path: {local_path} (exists: {local_path.exists()})")

                if local_path and local_path.exists():
                    with open(local_path, "rb") as f:
                        image_bytes = f.read()
                    # Detect content type from extension
                    ext = local_path.suffix.lower()
                    ct_map = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp"}
                    content_type = ct_map.get(ext, "image/jpeg")
                    print(f"[kling-endpoint] Uploading {len(image_bytes)} bytes to Fal storage...")
                    resolved_url = await kling_video.upload_image(
                        image_bytes, local_path.name, content_type,
                    )
                    print(f"[kling-endpoint] Got Fal URL: {resolved_url[:100] if resolved_url else 'None'}")
                else:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Local avatar image not found: {image_url}",
                    )
            elif image_url.startswith("data:"):
                # Foto embebida (Fashion Reel "desde una foto" la manda así). Antes caía en
                # "URL externa", httpx no sabe bajar un data: y el clip fallaba (2026-10-14).
                try:
                    header, b64 = image_url.split(",", 1)
                    content_type = header[5:].split(";")[0] or "image/jpeg"
                    ext = {"image/png": "png", "image/webp": "webp"}.get(content_type, "jpg")
                    resolved_url = await kling_video.upload_image(base64.b64decode(b64), f"frame.{ext}", content_type)
                except Exception as e:
                    raise HTTPException(status_code=400, detail=f"Imagen embebida inválida: {e}")
            else:
                # External URL — download and re-upload to ensure Fal can access it
                print(f"[kling-endpoint] Downloading external URL...")
                async with httpx.AsyncClient(timeout=30) as client:
                    resp = await client.get(image_url)
                if resp.status_code == 200:
                    resolved_url = await kling_video.upload_image(
                        resp.content, "avatar.jpg", resp.headers.get("content-type", "image/jpeg"),
                    )
                else:
                    # Try using the URL directly (might work for public URLs)
                    resolved_url = image_url

        if not resolved_url:
            raise HTTPException(status_code=400, detail="Either image_url or image file required")

        print(f"[kling-endpoint] Final resolved_url: {resolved_url[:100] if resolved_url else 'None'}")

        request_id = await kling_video.create_video(
            image_url=resolved_url,
            prompt=prompt,
            duration=duration,
            model=model,
        )

        print(f"[kling-endpoint] Got request_id: {request_id}")

        # Handle sync result
        if request_id.startswith("SYNC:"):
            return {
                "request_id": request_id,
                "status": "completed",
                "video_url": request_id[5:],
            }

        return {"request_id": request_id, "status": "pending"}
    except HTTPException:
        raise
    except Exception as e:
        print(f"[kling-endpoint] ERROR: {e}")
        raise HTTPException(status_code=502, detail=f"Kling video generation failed: {str(e)}")


@app.get("/api/kling/status/{request_id}")
async def kling_video_status(request_id: str):
    if not kling_video.is_configured():
        raise HTTPException(status_code=500, detail="FAL_KEY not configured")
    try:
        return await kling_video.get_status(request_id)
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


@app.get("/api/kling/result/{request_id}")
async def kling_video_result(request_id: str):
    if not kling_video.is_configured():
        raise HTTPException(status_code=500, detail="FAL_KEY not configured")
    try:
        return await kling_video.get_result(request_id)
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


# ══════════════════════════════════════════════════════════════
#  Seedance 2.0 — Reference-to-Video (via Fal)
# ══════════════════════════════════════════════════════════════
#  Multi-reference video generation. Takes N reference images + a prompt and
#  generates a video that integrates elements from all of them. Different from
#  Kling i2v (single start frame) — Seedance uses refs as visual guides.

class SeedanceRefToVideoRequest(BaseModel):
    prompt: str
    reference_image_urls: List[str] = []
    duration: str = "5"
    aspect_ratio: str = "9:16"
    resolution: Optional[str] = None
    # Optional audio for lipsync — when provided, Seedance generates the talking
    # head synced to the audio (replaces HeyGen/Fal lipsync for talking scenes).
    audio_urls: Optional[List[str]] = None
    reference_video_urls: Optional[List[str]] = None


@app.post("/api/seedance/reference-to-video")
async def seedance_create_rtv(req: SeedanceRefToVideoRequest):
    """Generate a video from N reference images + a prompt using Seedance 2.0."""
    if not seedance_video.is_configured():
        raise HTTPException(status_code=500, detail="FAL_KEY not configured")
    try:
        # Resolve every reference image to a Fal-hosted URL. Fal's `image_urls`
        # expects real URLs — data: blobs (uploads / generated results in the Lab)
        # must be uploaded to Fal storage, same as audio. Without this, multi-ref
        # requests fail because raw base64 data URLs are rejected.
        import base64
        resolved_urls: List[str] = []
        static_dirs = {
            "/static/avatars/": brands.get_avatars_dir(),
            "/static/products/": brands.get_products_dir(),
            "/static/clothing/": brands.get_clothing_dir(),
            "/static/backgrounds/": brands.get_backgrounds_dir(),
        }
        img_ext_map = {"image/png": ".png", "image/jpeg": ".jpg", "image/jpg": ".jpg", "image/webp": ".webp"}
        for url in req.reference_image_urls:
            if not url:
                continue
            # data: URL → decode + upload to Fal
            if url.startswith("data:"):
                try:
                    header, b64 = url.split(",", 1)
                    mime = "image/png"
                    if ":" in header:
                        mime = header.split(":", 1)[1].split(";", 1)[0] or "image/png"
                    ext = img_ext_map.get(mime, ".png")
                    img_bytes = base64.b64decode(b64)
                    fal_url = await kling_video.upload_image(img_bytes, f"ref{ext}", mime)
                    resolved_urls.append(fal_url)
                    print(f"[seedance-endpoint] Resolved image data URL ({len(img_bytes)} bytes, {mime}) -> uploaded to Fal")
                except Exception as e:
                    print(f"[seedance-endpoint] FAILED to upload image data URL: {e}")
                continue
            resolved = url
            if "localhost" in url or "127.0.0.1" in url:
                for prefix in static_dirs:
                    if prefix in url:
                        resolved = url[url.index(prefix):]
                        break
            if resolved.startswith("/static/"):
                for prefix, directory in static_dirs.items():
                    if prefix in resolved:
                        filename = resolved.split(prefix)[-1]
                        local_path = directory / filename
                        if local_path.exists():
                            ext = local_path.suffix.lower()
                            ct_map = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp"}
                            with open(local_path, "rb") as f:
                                img_bytes = f.read()
                            resolved = await kling_video.upload_image(img_bytes, local_path.name, ct_map.get(ext, "image/jpeg"))
                        break
            resolved_urls.append(resolved)

        # Audio URLs — same resolution pattern as images. data: and local /static/
        # URLs need to be uploaded to Fal storage; external http(s) URLs pass through.
        resolved_audio_urls: Optional[List[str]] = None
        if req.audio_urls:
            import base64
            resolved_audio_urls = []
            for audio_url in req.audio_urls:
                if not audio_url:
                    continue
                if audio_url.startswith("data:"):
                    try:
                        header, b64 = audio_url.split(",", 1)
                        mime = "audio/mpeg"
                        if ";" in header:
                            mime = header.split(":", 1)[1].split(";", 1)[0] or "audio/mpeg"
                        ext_map = {"audio/mpeg": ".mp3", "audio/mp3": ".mp3", "audio/wav": ".wav", "audio/x-wav": ".wav", "audio/webm": ".webm", "audio/ogg": ".ogg", "audio/mp4": ".m4a"}
                        ext = ext_map.get(mime, ".mp3")
                        audio_bytes = base64.b64decode(b64)
                        fal_url = await kling_video.upload_image(audio_bytes, f"audio{ext}", mime)
                        resolved_audio_urls.append(fal_url)
                        print(f"[seedance-endpoint] Resolved audio data URL ({len(audio_bytes)} bytes, {mime}) -> uploaded to Fal")
                    except Exception as e:
                        print(f"[seedance-endpoint] FAILED to upload audio data URL: {e}")
                    continue
                # Local /static/renders/... or localhost URL → resolve to disk and upload
                is_local = "localhost" in audio_url or "127.0.0.1" in audio_url or audio_url.startswith("/static/")
                if is_local:
                    rel = audio_url[audio_url.index("/static/"):] if "/static/" in audio_url else audio_url
                    parts = rel.split("/static/", 1)[-1].split("/", 1)
                    if len(parts) == 2:
                        subdir, filename = parts
                        local_path = brands.DATA_DIR / subdir / filename
                        if local_path.exists():
                            ext = local_path.suffix.lower()
                            ct_map = {".mp3": "audio/mpeg", ".wav": "audio/wav", ".webm": "audio/webm", ".m4a": "audio/mp4", ".ogg": "audio/ogg"}
                            with open(local_path, "rb") as f:
                                audio_bytes = f.read()
                            fal_url = await kling_video.upload_image(audio_bytes, local_path.name, ct_map.get(ext, "audio/mpeg"))
                            resolved_audio_urls.append(fal_url)
                            print(f"[seedance-endpoint] Resolved local audio: {audio_url} -> uploaded to Fal")
                            continue
                    print(f"[seedance-endpoint] Local audio not found or unresolvable: {audio_url}")
                else:
                    resolved_audio_urls.append(audio_url)

        request_id = await seedance_video.create_reference_to_video(
            prompt=req.prompt,
            reference_image_urls=resolved_urls,
            duration=req.duration,
            aspect_ratio=req.aspect_ratio,
            resolution=req.resolution,
            audio_urls=resolved_audio_urls,
            reference_video_urls=req.reference_video_urls,
        )

        if request_id.startswith("SYNC:"):
            return {"request_id": request_id, "status": "completed", "video_url": request_id[5:]}
        return {"request_id": request_id, "status": "pending"}
    except HTTPException:
        raise
    except Exception as e:
        print(f"[seedance-endpoint] ERROR: {e}")
        raise HTTPException(status_code=502, detail=f"Seedance generation failed: {str(e)}")


@app.get("/api/seedance/status/{request_id}")
async def seedance_status(request_id: str):
    if not seedance_video.is_configured():
        raise HTTPException(status_code=500, detail="FAL_KEY not configured")
    try:
        return await seedance_video.get_status(request_id)
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


@app.get("/api/seedance/result/{request_id}")
async def seedance_result(request_id: str):
    if not seedance_video.is_configured():
        raise HTTPException(status_code=500, detail="FAL_KEY not configured")
    try:
        return await seedance_video.get_result(request_id)
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


# ══════════════════════════════════════════════════════════════
#  FLUX 3 Image-to-Video (Black Forest Labs, vía Fal)
#  Una sola imagen -> video. 720p $0.17/s · 1080p $0.29/s (fal.ai 2026-09-25).
#  A diferencia de Seedance NO acepta multi-referencia: una imagen y listo.
# ══════════════════════════════════════════════════════════════

class Flux3VideoRequest(BaseModel):
    image_url: str
    prompt: Optional[str] = None
    duration: str = "5"
    resolution: str = "720p"   # 720p | 1080p


@app.post("/api/flux3/image-to-video")
async def flux3_create(req: Flux3VideoRequest):
    if not flux_video.is_configured():
        raise HTTPException(status_code=500, detail="FAL_KEY no configurada")
    try:
        image_url = req.image_url
        # El front puede mandar un data: URL. Fal necesita una URL pública, así
        # que se sube primero — mismo criterio que el endpoint de Seedance.
        if image_url.startswith("data:"):
            import base64 as _b64
            header, b64data = image_url.split(",", 1)
            mime = header.split(":")[1].split(";")[0] if ":" in header else "image/png"
            img_bytes = _b64.b64decode(b64data)
            ext = mime.split("/")[-1]
            image_url = await kling_video.upload_image(img_bytes, f"flux3_input.{ext}", mime)

        request_id = await flux_video.create_video(
            image_url=image_url,
            prompt=req.prompt,
            duration=req.duration,
            resolution=req.resolution,
        )
        if request_id.startswith("SYNC:"):
            return {"request_id": request_id, "video_url": request_id[5:]}
        return {"request_id": request_id, "video_url": None}
    except Exception as e:
        print(f"[flux3-endpoint] ERROR: {e}")
        raise HTTPException(status_code=502, detail=f"FLUX 3 falló: {str(e)}")


@app.get("/api/flux3/result/{request_id}")
async def flux3_result(request_id: str):
    """Espera a que termine y devuelve la URL. El poll vive en el service."""
    if not flux_video.is_configured():
        raise HTTPException(status_code=500, detail="FAL_KEY no configurada")
    try:
        url = await flux_video.poll_until_done(request_id)
        return {"request_id": request_id, "status": "completed", "video_url": url, "error": None}
    except Exception as e:
        return {"request_id": request_id, "status": "failed", "video_url": None, "error": str(e)}


# ══════════════════════════════════════════════════════════════
#  Video Swap (Beeble SwitchX) — keep the subject/motion of a source video,
#  swap a garment/product/background to a reference image, relight to match.
# ══════════════════════════════════════════════════════════════

@app.post("/api/video-swap/create")
async def video_swap_create(
    source_video: UploadFile = File(...),
    alpha_mode: str = Form("auto"),
    prompt: str = Form(""),
    reference_image: Optional[UploadFile] = File(None),
    alpha_mask: Optional[UploadFile] = File(None),
):
    """Upload assets to Beeble + start a SwitchX job. Returns job_id."""
    if not beeble_switchx.is_configured():
        raise HTTPException(status_code=500, detail="BEEBLE_API_KEY not configured")
    try:
        src_bytes = await source_video.read()
        src_ref = await beeble_switchx.upload_asset(
            src_bytes, source_video.filename or "source.mp4", source_video.content_type or "video/mp4"
        )

        ref_image_ref = None
        if reference_image and reference_image.filename:
            ri_bytes = await reference_image.read()
            ref_image_ref = await beeble_switchx.upload_asset(
                ri_bytes, reference_image.filename, reference_image.content_type or "image/png"
            )

        alpha_ref = None
        if alpha_mask and alpha_mask.filename:
            am_bytes = await alpha_mask.read()
            alpha_ref = await beeble_switchx.upload_asset(
                am_bytes, alpha_mask.filename, alpha_mask.content_type or "video/mp4"
            )

        job_id = await beeble_switchx.start_generation(
            source_video_ref=src_ref,
            alpha_mode=alpha_mode,
            reference_image_ref=ref_image_ref,
            alpha_mask_ref=alpha_ref,
            prompt=prompt or None,
        )
        return {"job_id": job_id, "status": "pending"}
    except HTTPException:
        raise
    except Exception as e:
        print(f"[video-swap] ERROR: {e}")
        raise HTTPException(status_code=502, detail=f"Video swap failed: {str(e)}")


@app.get("/api/video-swap/status/{job_id}")
async def video_swap_status(job_id: str):
    if not beeble_switchx.is_configured():
        raise HTTPException(status_code=500, detail="BEEBLE_API_KEY not configured")
    try:
        return await beeble_switchx.get_status(job_id)
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


# ══════════════════════════════════════════════════════════════
#  Image Generation / Edit (nano-banana-2/edit via Fal)
# ══════════════════════════════════════════════════════════════

class SegmentRequest(BaseModel):
    imageUrl: str
    x: int
    y: int


@app.post("/api/segment/point")
async def segment_point(req: SegmentRequest):
    """Segmenta el objeto que hay en (x, y) y devuelve la URL de su máscara.

    Es el "tocás el televisor y se selecciona solo" del editor de zona. El front
    manda coordenadas en píxeles de la imagen ORIGINAL.

    Devuelve `{maskUrl}` — PNG en escala de grises, BLANCO = objeto. El front lo
    invierte al componer la máscara final (GPT Image espera la zona editable
    TRANSPARENTE).

    Si la imagen es local (`/static/...`) o un data URL, se sube a Fal primero.
    """
    if not segmentation.is_configured():
        raise HTTPException(status_code=500, detail="FAL_KEY no configurada")

    url = req.imageUrl
    try:
        if url.startswith("data:"):
            import base64 as _b64
            _hdr, _payload = url.split(",", 1)
            url = await kling_video.upload_image(_b64.b64decode(_payload), "seg.png", "image/png")
        elif url.startswith("/static/") or "localhost" in url or "127.0.0.1" in url:
            # Resolver a disco y subir, igual que hace /api/image-gen/edit.
            rel = url.split("/static/", 1)[-1]
            path = DATA_DIR / rel
            if not path.exists():
                raise HTTPException(status_code=404, detail=f"No se encontró la imagen: {rel}")
            mime = "image/png" if path.suffix == ".png" else "image/jpeg"
            url = await kling_video.upload_image(path.read_bytes(), path.name, mime)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"No se pudo preparar la imagen: {str(e)[:200]}")

    try:
        mask_url = await segmentation.segment_at_point(url, req.x, req.y)
        return {"maskUrl": mask_url}
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Segmentación falló: {str(e)[:200]}")


def _image_meta(model: str, aspect_ratio: str, resolution: str, quality: Optional[str]) -> dict:
    """Qué se generó de verdad, para que el front registre el costo con el modelo real
    (openspec/changes/image-models). El precio vive en frontend/src/lib/pricing.ts."""
    if model == "gpt-image-2":
        size = gpt_image_gen.size_for(aspect_ratio, resolution)
        return {"model": "gpt-image-2", "quality": gpt_image_gen.normalize_quality(quality), **size}
    return {"model": "nano-banana-2", "resolution": resolution}


@app.post("/api/image-gen/edit")
async def image_gen_edit(
    prompt: str = Form(...),
    image_urls: str = Form("[]"),  # JSON array of URLs
    image_files: Optional[list[UploadFile]] = File(None),
    aspect_ratio: str = Form("9:16"),
    resolution: str = Form("1K"),
    model: str = Form("nano-banana-2"),  # "nano-banana-2" | "gpt-image-2"
    # Sólo GPT Image 2: "low" | "medium" | "high". Default medium (high ≈ 4× el costo).
    quality: Optional[str] = Form(None),
    # Máscara para EDICIÓN LOCAL: sólo se regenera la zona marcada. PNG con las
    # zonas editables TRANSPARENTES. Sólo la soporta gpt-image-2 — Nano Banana NO
    # acepta máscara (verificado 2026-09-21).
    mask_url: Optional[str] = Form(None),
):
    """
    Generate/edit an image. Routes to different Fal models based on `model` param.
    - nano-banana-2 (default): multi-reference composition. Best when combining avatar + product + background.
    - gpt-image-2: single-base edit. Best when iterating on one image or precise edits.

    Accepts image URLs (JSON array) and/or uploaded files.
    Local URLs are auto-uploaded to Fal storage.
    Returns request_id for status polling.
    """
    if not image_gen.is_configured():
        raise HTTPException(status_code=500, detail="FAL_KEY not configured")

    import json

    try:
        import base64
        # Parse image URLs
        resolved_urls = []
        try:
            url_list = json.loads(image_urls)
            if isinstance(url_list, list):
                for url in url_list:
                    if not url:
                        continue

                    # Case A: data: URL (Manual Lab uploads / pasted images) — decode and
                    # upload to Fal storage. Fal models reject inline base64 over ~2MB and
                    # silently drop large refs, which is the bug Manual Lab was hitting.
                    if url.startswith("data:"):
                        try:
                            header, b64 = url.split(",", 1)
                            mime = "image/png"
                            if ";" in header:
                                mime = header.split(":", 1)[1].split(";", 1)[0] or "image/png"
                            ext_map = {"image/png": ".png", "image/jpeg": ".jpg", "image/jpg": ".jpg", "image/webp": ".webp"}
                            ext = ext_map.get(mime, ".png")
                            img_bytes = base64.b64decode(b64)
                            fal_url = await kling_video.upload_image(img_bytes, f"upload{ext}", mime)
                            resolved_urls.append(fal_url)
                            print(f"[image-gen] Resolved data URL ({len(img_bytes)} bytes, {mime}) -> uploaded to Fal")
                        except Exception as e:
                            print(f"[image-gen] FAILED to upload data URL: {e}")
                        continue

                    # Case B: local static URL (brand kit asset) — resolve to disk, then upload to Fal
                    is_local = (
                        url.startswith("/static/")
                        or "localhost" in url
                        or "127.0.0.1" in url
                    )
                    if is_local:
                        local_path = None
                        static_dirs = {
                            "/static/avatars/": brands.get_avatars_dir(),
                            "/static/products/": brands.get_products_dir(),
                            "/static/clothing/": brands.get_clothing_dir(),
                            "/static/backgrounds/": brands.get_backgrounds_dir(),
                            "/static/moodboards/": brands.get_moodboards_dir(),
                            "/static/lookandfeel/": brands.get_lookandfeel_dir(),
                            "/static/logos/": brands.get_logos_dir(),
                        }
                        for prefix, directory in static_dirs.items():
                            if prefix in url:
                                filename = url.split(prefix)[-1]
                                local_path = directory / filename
                                break

                        if local_path and local_path.exists():
                            with open(local_path, "rb") as f:
                                img_bytes = f.read()
                            ext = local_path.suffix.lower()
                            ct_map = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp"}
                            fal_url = await kling_video.upload_image(img_bytes, local_path.name, ct_map.get(ext, "image/jpeg"))
                            resolved_urls.append(fal_url)
                            print(f"[image-gen] Resolved local: {url} -> uploaded to Fal")
                        else:
                            print(f"[image-gen] Local file not found or unresolvable: {url}")
                    else:
                        # Case C: external http(s) URL — Fal can fetch it directly
                        resolved_urls.append(url)
        except json.JSONDecodeError:
            # Single URL string
            if image_urls and image_urls != "[]":
                resolved_urls.append(image_urls)

        # Handle file uploads
        if image_files:
            for f in image_files:
                if f and f.filename:
                    file_bytes = await f.read()
                    fal_url = await kling_video.upload_image(
                        file_bytes, f.filename, f.content_type or "image/jpeg"
                    )
                    resolved_urls.append(fal_url)

        # Compact diagnostic: ref count + types + prompt length. Flags a "LOCAL!" ref that
        # Fal can't fetch (should never happen — everything is uploaded above).
        kinds = [
            "DATA" if u.startswith("data:") else ("FAL" if "fal" in u else ("LOCAL!" if (u.startswith("/static/") or "localhost" in u) else "EXT"))
            for u in resolved_urls
        ]
        print(f"[image-gen] {len(resolved_urls)} refs {kinds} · prompt_len={len(prompt)} · model={model}", flush=True)

        if model == "gpt-image-2":
            # La máscara llega como data: URL desde el canvas del front. Fal no
            # acepta base64 grande inline, así que va a storage como las refs.
            resolved_mask = None
            if mask_url:
                if mask_url.startswith("data:"):
                    try:
                        _hdr, _b64 = mask_url.split(",", 1)
                        resolved_mask = await kling_video.upload_image(
                            base64.b64decode(_b64), "mask.png", "image/png")
                        print("[image-gen] máscara subida a Fal")
                    except Exception as e:
                        print(f"[image-gen] FALLÓ la subida de la máscara: {e}")
                else:
                    resolved_mask = mask_url

            request_id = await gpt_image_gen.create_edit(
                image_urls=resolved_urls,
                prompt=prompt,
                aspect_ratio=aspect_ratio,
                mask_url=resolved_mask,
                resolution=resolution,
                quality=gpt_image_gen.normalize_quality(quality),
            )
            prefixed_id = f"gpt2:{request_id}"
        else:
            # "nano-banana-google" (Google directo con la key de Monks) se eliminó el
            # 2026-10-06: configs viejas que lo pidan caen acá, por Fal.
            request_id = await image_gen.create_edit(
                image_urls=resolved_urls,
                prompt=prompt,
                aspect_ratio=aspect_ratio,
                resolution=resolution,
            )
            prefixed_id = request_id  # nano-banana-2 default (no prefix for back-compat)

        meta = _image_meta(model, aspect_ratio, resolution, quality)
        # Handle sync result
        if request_id.startswith("SYNC:"):
            return {
                "request_id": prefixed_id,
                "status": "completed",
                "image_url": request_id[5:],
                "meta": meta,
            }

        return {"request_id": prefixed_id, "status": "pending", "meta": meta}

    except HTTPException:
        raise
    except Exception as e:
        print(f"[image-gen] ERROR: {e}")
        raise HTTPException(status_code=502, detail=f"Image generation failed: {str(e)}")


@app.post("/api/image-gen/text-to-image")
async def image_gen_text_to_image(
    prompt: str = Form(...),
    aspect_ratio: str = Form("1:1"),
    resolution: str = Form("2K"),
    model: str = Form("nano-banana-2"),
    quality: Optional[str] = Form(None),  # sólo GPT Image 2; default medium
):
    """Text-to-image. Routes by model (nano-banana-2 default, gpt-image-2 optional)."""
    if not image_gen.is_configured():
        raise HTTPException(status_code=500, detail="FAL_KEY not configured")
    try:
        print(f"[t2i] model={model}, prompt={prompt[:80]}, aspect={aspect_ratio}")
        if model == "gpt-image-2":
            request_id = await gpt_image_gen.create_text_to_image(
                prompt=prompt,
                aspect_ratio=aspect_ratio,
                resolution=resolution,
                quality=gpt_image_gen.normalize_quality(quality),
            )
            prefixed_id = f"gpt2:{request_id}"
        else:
            # "nano-banana-google" se eliminó (key de Monks): cae acá, por Fal.
            request_id = await image_gen.create_text_to_image(
                prompt=prompt,
                aspect_ratio=aspect_ratio,
                resolution=resolution,
            )
            prefixed_id = request_id
        meta = _image_meta(model, aspect_ratio, resolution, quality)
        if request_id.startswith("SYNC:"):
            return {"request_id": prefixed_id, "status": "completed", "image_url": request_id[5:], "meta": meta}
        return {"request_id": prefixed_id, "status": "pending", "meta": meta}
    except HTTPException:
        raise
    except Exception as e:
        print(f"[t2i] ERROR: {e}")
        raise HTTPException(status_code=502, detail=f"Text-to-image failed: {str(e)}")


def _resolve_image_service(request_id: str):
    """Return (service_module, stripped_request_id) based on prefix."""
    if request_id.startswith("gpt2:"):
        return gpt_image_gen, request_id[len("gpt2:"):]
    return image_gen, request_id


@app.get("/api/image-gen/status/{request_id}")
async def image_gen_status(request_id: str):
    if not image_gen.is_configured():
        raise HTTPException(status_code=500, detail="FAL_KEY not configured")
    try:
        svc, rid = _resolve_image_service(request_id)
        return await svc.get_status(rid)
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


@app.get("/api/image-gen/result/{request_id}")
async def image_gen_result(request_id: str):
    if not image_gen.is_configured():
        raise HTTPException(status_code=500, detail="FAL_KEY not configured")
    try:
        svc, rid = _resolve_image_service(request_id)
        result = await svc.get_result(rid)
        # If the service returned a structured failure, return it as 200 so the client
        # can surface the actual error instead of seeing an opaque 502.
        return result
    except Exception as e:
        # Only true network/transport errors reach here. Log + 502.
        import traceback
        print(f"[image-gen-result] EXCEPTION for {request_id}: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=502, detail=str(e))


# ══════════════════════════════════════════════════════════════
#  Video Concat (FFmpeg)
# ══════════════════════════════════════════════════════════════

class ConcatRequest(BaseModel):
    video_urls: List[str]
    scripts: Optional[List[dict]] = None  # [{"text": "spoken text"}, ...] per segment
    add_subtitles: bool = True
    subtitle_engine: str = "auto"  # "auto" | "remotion" | "ffmpeg" | "none"
    background_music_url: Optional[str] = None  # opcional — bed instrumental con ducking
    # Recortes del editor de video, alineados con video_urls: {"start","end"} o None.
    trims: Optional[List[Optional[dict]]] = None

class OverlayAudioRequest(BaseModel):
    video_url: str
    audio_url: str

@app.post("/api/video/overlay-audio")
async def overlay_audio_endpoint(req: OverlayAudioRequest):
    """Overlay a TTS audio track onto a silent video (e.g. Kling creative shots)."""
    if not video_concat.is_configured():
        raise HTTPException(status_code=500, detail="FFmpeg not installed")
    try:
        renders_dir = Path("data/renders")
        renders_dir.mkdir(parents=True, exist_ok=True)
        result = await video_concat.overlay_audio(req.video_url, req.audio_url, str(renders_dir))
        return result
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


class TextOverlayRequest(BaseModel):
    video_url: str                     # el video ya editado (/static/renders/... o URL)
    blocks: List[dict]                 # TextBlock[] de frontend/src/components/workspace/TextLayer.tsx
    theme: dict                        # TextTheme: fuentes y colores de la marca
    font_families: Optional[List[str]] = None
    font_urls: Optional[List[str]] = None   # las mismas URLs de Google Fonts que la vista previa


app.mount("/static/music", StaticFiles(directory=str(audio_mix.get_music_dir())), name="music")


@app.post("/api/music/upload")
async def music_upload(file: UploadFile = File(...)):
    """Tema subido por el operador para la pista de música del editor."""
    try:
        return audio_mix.save_upload(await file.read(), file.filename or "")
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


class MusicMixRequest(BaseModel):
    video_url: str
    music_url: str
    start: float = 0.0        # desde qué segundo del tema arranca
    volume: float = 0.6
    fade_out: float = 1.5     # segundos de fade al final del video


@app.post("/api/video/music")
async def video_music(req: MusicMixRequest):
    """Mezcla la música en el video editado: atada al video entero, con fade y bajando bajo la voz."""
    try:
        return await audio_mix.mix_music(req.video_url, req.music_url, req.start, req.volume, req.fade_out)
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


class BeatsRequest(BaseModel):
    music_url: str
    start: float = 0.0
    length: Optional[float] = None


@app.post("/api/music/beats")
async def music_beats(req: BeatsRequest):
    """Golpes del tema en tiempo del video (para ajustar los cortes al ritmo)."""
    try:
        return await audio_mix.detect_beats(req.music_url, req.start, req.length)
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


# Proyectos de video por marca, en la base (routers/video_projects.py · infra-v1).
app.include_router(video_projects_router.router)
# Entregas a la marca: láminas, comentarios, aprobación (routers/deliveries.py · studio-v2 P.3).
app.include_router(deliveries_router.router)
# Pruebas de pauta y cómo le va a cada pieza (routers/pauta.py · brand-integrations §6).
app.include_router(pauta_router.router)
# Accesos: /api/me y gestión de usuarios (routers/users.py · studio-v2 §3).
app.include_router(users_router.router)
# Material que manda el cliente (routers/inbox.py · studio-v2 §12/§15).
app.include_router(inbox_router.router)
# Videos online: subir clips → proyecto del editor (routers/proyectos.py).
app.include_router(proyectos_router.router)
app.include_router(semaforo_router.router)
app.include_router(inicio_router.router)
app.include_router(importar_router.router)
app.include_router(reportes_router.router)
# Conectar Claude (openspec/changes/studio-en-claude): login OAuth y el MCP en /mcp.
from routers import mesas as mesas_router
app.include_router(mesas_router.router)
app.mount("/static/mesas", StaticFiles(directory=str(mesas_router.FILES_DIR)), name="mesas")
from routers import tableros as tableros_router
app.include_router(tableros_router.router)
# Cerebro de marca y estrategia del mes (openspec/changes/panel-y-cerebro)
from routers import cerebro as cerebro_router
app.include_router(cerebro_router.router)
from routers import formatos as formatos_router  # noqa: E402
app.include_router(formatos_router.router)
from routers import referencias as referencias_router  # noqa: E402
app.include_router(referencias_router.router)
app.mount("/static/tableros", StaticFiles(directory=str(tableros_router.FILES_DIR)), name="tableros")
app.include_router(oauth_router.router)
app.include_router(mcp_remote_router.router)
# Subidas desde la compu de quien usa el conector remoto (routers/subidas.py).
app.include_router(subidas_router.router)


# ── Proyectos del editor (timeline.json en una carpeta) ─────────────────────
# Claude (desde una skill) y la UI editan el mismo archivo. Nada se copia a backend/data:
# el export queda en <proyecto>/export/. Ver services/editor_project.py.

def _project_err(e: Exception):
    if isinstance(e, editor_project.ProjectError):
        code = 409 if str(e).startswith("conflicto") else 400
        raise HTTPException(status_code=code, detail=str(e))
    raise HTTPException(status_code=502, detail=str(e))


@app.get("/api/editor/project")
async def editor_project_load(path: str):
    try:
        return await editor_project.load(path)
    except Exception as e:
        _project_err(e)


@app.get("/api/editor/project/mtime")
async def editor_project_mtime(path: str):
    try:
        return {"mtime": editor_project.mtime(path)}
    except Exception as e:
        _project_err(e)


class EditorProjectSave(BaseModel):
    path: str
    project: dict
    base_mtime: Optional[float] = None


@app.put("/api/editor/project")
async def editor_project_save(req: EditorProjectSave):
    try:
        return editor_project.save(req.path, req.project, req.base_mtime)
    except Exception as e:
        _project_err(e)


class EditorNotesSave(BaseModel):
    path: str
    notes: List[dict]   # [{t, segment, text, status}]


@app.put("/api/editor/notes")
async def editor_notes_save(req: EditorNotesSave):
    try:
        return editor_project.save_notes(req.path, req.notes)
    except Exception as e:
        _project_err(e)


@app.get("/api/editor/file")
async def editor_file(project: str, path: str, request: Request):
    """Archivo del proyecto, con rangos (Starlette 0.36 no los sirve y sin ellos no se puede saltar)."""
    try:
        return editor_project.file_response(project, path, request.headers.get("range"))
    except Exception as e:
        _project_err(e)


class EditorExport(BaseModel):
    path: str
    segments: List[dict]                 # resueltos por el editor: {src, in, duration, voice?, overlay?}
    texts: Optional[List[dict]] = None   # PlacedText
    theme: Optional[dict] = None
    font_families: Optional[List[str]] = None
    font_urls: Optional[List[str]] = None
    music: Optional[dict] = None         # {url, start, volume, fadeOut}


@app.post("/api/editor/export")
async def editor_export(req: EditorExport):
    """Export de un proyecto: tramos (FFmpeg) → textos → música → revisión. Todo en <proyecto>/export/."""
    try:
        d = editor_project.resolve_dir(req.path)
        file_url = lambda rel: f"http://127.0.0.1:8000/api/editor/file?project={quote(str(d))}&path={quote(rel)}"
        r = await editor_project.render(req.path, req.segments)
        base_rel = r["file"]; final_rel = base_rel; duration = r["duration"]; qa = None
        texts = [t for t in (req.texts or []) if str(t.get("text", "")).strip()]
        if texts and req.theme:
            out = d / base_rel.replace(".mp4", "_textos.mp4")
            t = await text_overlay.render_text_overlay(file_url(base_rel), texts, req.theme, req.font_families, req.font_urls, out_path=out)
            final_rel = str(out.relative_to(d)); duration = t["duration"]
            qa = await export_qa.review_export(str(d / final_rel), str(d / base_rel), texts, thumbs_dir=d / "export" / "revision")
            for i in qa["issues"]:
                i["thumbFile"] = str(Path(i.pop("thumbUrl")).relative_to(d))
        if req.music and req.music.get("url"):
            mu = req.music["url"]
            music_src = mu if mu.startswith(("/static/", "http")) else str(editor_project.resolve_file(d, mu))
            out = d / final_rel.replace(".mp4", "_musica.mp4")
            m = await audio_mix.mix_music(str(d / final_rel), music_src, float(req.music.get("start", 0)),
                                          float(req.music.get("volume", 0.6)), float(req.music.get("fadeOut", 1.5)), out_path=out)
            final_rel = str(out.relative_to(d)); duration = m["duration"]
        return {"file": final_rel, "duration": duration, "qa": qa}
    except Exception as e:
        _project_err(e)


class ExportQaRequest(BaseModel):
    video_url: str            # el export CON textos
    base_url: str             # el mismo video SIN textos (para ubicar cada texto)
    texts: List[dict]         # PlacedText: id, text, start, end, position


@app.post("/api/video/qa")
async def video_qa(req: ExportQaRequest):
    """Revisa el export: textos que tapan la cara, cortados en el borde o en la franja de UI."""
    try:
        return await export_qa.review_export(req.video_url, req.base_url, req.texts)
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


@app.post("/api/video/text-overlay")
async def video_text_overlay(req: TextOverlayRequest):
    """Graba la capa de texto del editor sobre el video (Remotion, mismo componente que la vista previa)."""
    try:
        return await text_overlay.render_text_overlay(req.video_url, req.blocks, req.theme, req.font_families, req.font_urls)
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


@app.post("/api/video/concat")
async def concat_videos_endpoint(req: ConcatRequest):
    """Concatenate video URLs + burn subtitles."""
    if not video_concat.is_configured():
        raise HTTPException(status_code=500, detail="FFmpeg is not installed on the server")
    try:
        output_dir = str(DATA_DIR / "renders")
        result = await video_concat.concat_videos(
            req.video_urls,
            output_dir=output_dir,
            scripts=req.scripts,
            add_subtitles=req.add_subtitles,
            subtitle_engine=req.subtitle_engine,
            background_music_url=req.background_music_url,
            trims=req.trims,
        )
        output_path = result["output_path"]
        filename = os.path.basename(output_path)
        return {
            "video_url": f"/static/renders/{filename}",
            "duration": result["duration"],
            "size_bytes": result["size_bytes"],
            "num_segments": result["num_segments"],
        }
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))

@app.get("/api/video/concat/check")
def check_ffmpeg():
    """Check if FFmpeg is available."""
    return {"available": video_concat.is_configured()}


# ══════════════════════════════════════════════════════════════
#  Generations CRUD
# ══════════════════════════════════════════════════════════════

# Último resultado de cada tool, para las tarjetas de Producción (studio-v2). El índice de
# corridas pesa decenas de MB: se recalcula sólo cuando cambia el archivo.
_TOOL_PREVIEW_CACHE: dict = {"mtime": None, "rows": []}
_PREVIEW_TOOLS = ("fashion_reel", "ecommerce_pack", "ugc_creator", "video_ad_creator", "manual_lab")


@app.get("/api/tool-previews")  # no /api/tools/previews: lo toma /api/tools/{tool_id}
def tool_previews(brandId: Optional[str] = None):
    """Por tool: la última pieza terminada de esta marca; si no tiene, la última de cualquiera.
    Video si hay (para la tarjeta), si no imagen. `own` dice si es de la marca pedida."""
    f = generations_service.GENERATIONS_FILE
    mtime = f.stat().st_mtime if f.exists() else None
    if _TOOL_PREVIEW_CACHE["mtime"] != mtime:
        rows = []
        for g in _load_generations():
            tool = g.get("toolId")
            url = g.get("outputUrl") or ""
            if tool not in _PREVIEW_TOOLS or g.get("status") != "completed":
                continue
            if url.endswith((".mp4", ".mov", ".webm")):
                kind = "video"
            else:
                url = g.get("thumbnailUrl") or (url if url.endswith((".png", ".jpg", ".jpeg", ".webp")) else "")
                kind = "image"
            # Videos de las tools: /static (no vencen). Fotos de Ecommerce y Lab: Fal (si una vence,
            # la tarjeta cae a la portada fija del frontend).
            if not url or not (url.startswith("/static/") or ".fal.media/" in url):
                continue
            rows.append({"toolId": tool, "brandId": g.get("brandId"), "url": url, "kind": kind,
                         "title": g.get("title"), "createdAt": g.get("createdAt") or ""})
        rows.sort(key=lambda r: (r["kind"] == "video", r["createdAt"]), reverse=True)
        _TOOL_PREVIEW_CACHE.update(mtime=mtime, rows=rows)
    out = {}
    for tool in _PREVIEW_TOOLS:
        mine = [r for r in _TOOL_PREVIEW_CACHE["rows"] if r["toolId"] == tool]
        pick = next((r for r in mine if brandId and r["brandId"] == brandId), None) or (mine[0] if mine else None)
        if pick:
            out[tool] = {**pick, "own": bool(brandId) and pick["brandId"] == brandId,
                         "poster": _video_poster(pick["url"]) if pick["kind"] == "video" else None}
    return {"previews": out}


def _video_poster(url: str) -> Optional[str]:
    """Un cuadro del video como portada (FFmpeg, una sola vez por video). Sin portada la tarjeta
    queda gris: el servidor de archivos no sirve rangos y el navegador no puede saltar a un cuadro."""
    if not url.startswith("/static/renders/"):
        return None
    src = DATA_DIR / "renders" / url[len("/static/renders/"):]
    out = DATA_DIR / "renders" / "posters" / (src.stem + ".jpg")
    if not out.exists() and src.is_file():
        out.parent.mkdir(parents=True, exist_ok=True)
        import subprocess
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "0.6", "-i", str(src), "-frames:v", "1",
                        "-vf", "scale=540:-2", "-q:v", "4", str(out)], timeout=30, check=False)
    return f"/static/renders/posters/{out.name}" if out.exists() else None


@app.get("/api/generations")
def list_generations(brandId: Optional[str] = None):
    """List all generations, optionally filtered by brand.

    Special value brandId="__none__" returns only brand-agnostic generations
    (Manual Lab). Omitting brandId returns everything.
    """
    gens = _load_generations()
    if brandId == "__none__":
        gens = [g for g in gens if not g.get("brandId")]
    elif brandId:
        gens = [g for g in gens if g.get("brandId") == brandId]
    gens.sort(key=lambda g: g.get("createdAt", ""), reverse=True)
    return {"generations": gens}


@app.get("/api/generations/{gen_id}")
def get_generation(gen_id: str):
    """Detalle. Acá SÍ se hidrata el pipelineState desde su archivo — es lo que
    ToolRunPage usa para restaurar una corrida guardada. Listar nunca lo trae."""
    gens = _load_generations()
    gen = next((g for g in gens if g["id"] == gen_id), None)
    if not gen:
        raise HTTPException(status_code=404, detail="Generation not found")
    return generations_service.with_pipeline_state(gen)


def _merge_cost(existing: Optional[dict], delta: Optional[dict]) -> Optional[dict]:
    """Suma un delta de costo sobre lo ya registrado (ver lib/costLedger.ts).

    Los campos numéricos se acumulan, `byModel` se suma por clave, y `verified` es un AND:
    basta una operación con precio estimado para que el total deje de estar verificado.
    """
    if not delta:
        return existing
    if not existing:
        return delta
    out = dict(existing)
    for k in ("usd", "images", "videoClips", "videoSeconds", "ttsChars"):
        out[k] = (existing.get(k) or 0) + (delta.get(k) or 0)
    out["usd"] = round(out["usd"], 4)
    by = dict(existing.get("byModel") or {})
    for model, usd in (delta.get("byModel") or {}).items():
        by[model] = round((by.get(model) or 0) + usd, 4)
    out["byModel"] = by
    out["verified"] = bool(existing.get("verified", True)) and bool(delta.get("verified", True))
    return out


@app.post("/api/generations")
async def create_generation(req: SaveGenerationRequest):
    """Save a completed generation."""
    from datetime import datetime, timezone

    gen_id = f"gen_{uuid.uuid4().hex[:8]}"
    # El pipelineState pesado va a data/pipeline_states/<id>.json; en el índice
    # queda solo el flag que la biblioteca usa para mostrar "Abrir en el tool".
    has_state = generations_service.write_pipeline_state(gen_id, req.pipelineState)

    gen = {
        "id": gen_id,
        "brandId": req.brandId,
        "campaignId": req.campaignId,
        "toolId": req.toolId,
        "title": req.title,
        "type": req.type,
        "status": req.status,
        "thumbnailUrl": req.thumbnailUrl,
        "outputUrl": req.outputUrl,
        "scenes": req.scenes or [],
        "metadata": req.metadata or {},
        "cost": req.cost or None,
        # Una corrida recién guardada todavía no la vio nadie → "para revisar".
        "workStatus": req.workStatus or ("review" if req.status == "completed" else "in_progress"),
        "hasPipelineState": has_state,
        "createdAt": datetime.now(timezone.utc).isoformat(),
    }
    with generations_service.mutate() as gens:
        gens.append(gen)
    return gen


# ══════════════════════════════════════════════════════════════
#  Feedback loop — devoluciones del cliente → dirección de arte
#  Ver services/feedback_loop.py y docs/decisions-log.md 2026-08.
# ══════════════════════════════════════════════════════════════

class ApplyRuleRequest(BaseModel):
    field: str
    rule: str


@app.post("/api/brands/{brand_id}/feedback-insight")
async def brand_feedback_insight(brand_id: str):
    """Lee las devoluciones de la marca y propone reglas de dirección de arte.

    NO escribe nada — solo propone. Aplicar es un paso aparte y explícito.
    """
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    try:
        return await feedback_loop.propose_rules(brand, _load_reviews())
    except ValueError as e:
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=502, detail=f"Gemini error: {str(e)[:300]}")


@app.post("/api/brands/{brand_id}/art-direction/apply")
def apply_art_direction_rule(brand_id: str, req: ApplyRuleRequest):
    """Escribe una regla ACEPTADA en la dirección de arte. Apendea, no pisa."""
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    ds = feedback_loop.apply_rule(brand, req.field, req.rule)
    if ds is None:
        raise HTTPException(status_code=400, detail=f"Campo desconocido: {req.field}")
    brands.save_brands(all_brands)
    return {"designSystem": ds, "brand": brand}


# ══════════════════════════════════════════════════════════════
#  Client Review Links — share a generation for per-clip feedback
# ══════════════════════════════════════════════════════════════

REVIEWS_FILE = DATA_DIR / "reviews.json"


def _load_reviews() -> List[dict]:
    if not REVIEWS_FILE.exists():
        return []
    try:
        with open(REVIEWS_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return []


def _save_reviews(reviews: List[dict]):
    with open(REVIEWS_FILE, "w", encoding="utf-8") as f:
        json.dump(reviews, f, ensure_ascii=False, indent=2)


def _extract_clips(gen: dict) -> List[dict]:
    """Pull a flat list of reviewable clips (video/image + label) from a generation's scenes."""
    clips: List[dict] = []
    for i, s in enumerate(gen.get("scenes") or []):
        if not isinstance(s, dict):
            continue
        url = (s.get("videoUrl") or s.get("video_url") or s.get("url")
               or s.get("imageUrl") or s.get("image_url") or s.get("selectedUrl"))
        if not url:
            continue
        is_video = bool(s.get("videoUrl") or s.get("video_url")) or (isinstance(url, str) and url.lower().endswith((".mp4", ".webm", ".mov")))
        clips.append({
            "id": str(s.get("sceneId") or s.get("id") or f"clip_{i + 1}"),
            "label": str(s.get("title") or s.get("label") or f"Escena {i + 1}"),
            "url": url,
            "type": "video" if is_video else "image",
        })
    if not clips and gen.get("outputUrl"):
        clips.append({"id": "final", "label": "Video final", "url": gen["outputUrl"], "type": "video"})
    return clips


class CreateReviewRequest(BaseModel):
    generationId: str


class ReviewFeedbackRequest(BaseModel):
    clipId: str
    status: str = ""        # "approved" | "change" | ""
    comment: str = ""


@app.post("/api/reviews")
async def create_review(req: CreateReviewRequest):
    """Create a shareable review link for a generation (snapshots its clips)."""
    gens = _load_generations()
    gen = next((g for g in gens if g.get("id") == req.generationId), None)
    if not gen:
        raise HTTPException(status_code=404, detail="Generation not found")
    from datetime import datetime, timezone
    reviews = _load_reviews()
    # Reuse an existing review for this generation if present (so the link is stable).
    existing = next((r for r in reviews if r.get("generationId") == req.generationId), None)
    if existing:
        existing["clips"] = _extract_clips(gen)  # refresh clips (e.g. after a per-clip regen)
        existing["title"] = gen.get("title")
        existing["outputUrl"] = gen.get("outputUrl")
        _save_reviews(reviews)
        return existing
    review = {
        "token": f"rv_{uuid.uuid4().hex[:12]}",
        "generationId": req.generationId,
        "brandId": gen.get("brandId"),
        "title": gen.get("title"),
        "outputUrl": gen.get("outputUrl"),
        "clips": _extract_clips(gen),
        "feedback": {},
        "createdAt": datetime.now(timezone.utc).isoformat(),
    }
    reviews.append(review)
    _save_reviews(reviews)
    return review


@app.get("/api/reviews")
def list_reviews():
    """All reviews — used to badge which generations have client feedback."""
    return {"reviews": _load_reviews()}


@app.get("/api/reviews/{token}")
def get_review(token: str):
    """Public: the client opens this with the token in the URL — no auth."""
    reviews = _load_reviews()
    review = next((r for r in reviews if r.get("token") == token), None)
    if not review:
        raise HTTPException(status_code=404, detail="Review not found")
    return review


@app.post("/api/reviews/{token}/feedback")
async def submit_review_feedback(token: str, req: ReviewFeedbackRequest):
    """Public: the client approves / requests changes per clip."""
    from datetime import datetime, timezone
    reviews = _load_reviews()
    review = next((r for r in reviews if r.get("token") == token), None)
    if not review:
        raise HTTPException(status_code=404, detail="Review not found")
    review.setdefault("feedback", {})[req.clipId] = {
        "status": req.status,
        "comment": req.comment,
        "updatedAt": datetime.now(timezone.utc).isoformat(),
    }
    _save_reviews(reviews)

    # Y que se note del lado nuestro. Sin esto el cliente pedía un cambio y la pieza seguía
    # figurando igual en Trabajo: el feedback quedaba enterrado en reviews.json y había que
    # adivinar que había pasado algo. Reportado: "¿dónde veo los cambios?".
    _sync_work_status_from_review(review)
    return {"ok": True}


def _sync_work_status_from_review(review: dict) -> None:
    """Traduce el veredicto del cliente al estado de trabajo de la pieza.

    · Alguien pidió un cambio → `changes` (nos exige acción)
    · Todos los clips aprobados → `approved`
    · Todavía faltan clips por responder → se deja como está (`sent`, esperando)
    """
    gen_id = review.get("generationId")
    if not gen_id:
        return
    fb = list((review.get("feedback") or {}).values())
    if not fb:
        return
    total = len(review.get("clips") or [])
    if any(f.get("status") == "change" for f in fb):
        new_status = "changes"
    elif total and len(fb) >= total and all(f.get("status") == "approved" for f in fb):
        new_status = "approved"
    else:
        return

    with generations_service.mutate() as gens:
        for g in gens:
            if g.get("id") == gen_id:
                g["workStatus"] = new_status
                break


@app.get("/api/generations/{gen_id}/review")
def get_generation_review(gen_id: str):
    """Agency-side: the review (+ client feedback) for a generation, if one exists."""
    reviews = _load_reviews()
    review = next((r for r in reviews if r.get("generationId") == gen_id), None)
    return review or {}


def _ensure_review(gen: dict) -> dict:
    """Find or create the review record for a generation (refreshing its clips)."""
    from datetime import datetime, timezone
    reviews = _load_reviews()
    existing = next((r for r in reviews if r.get("generationId") == gen.get("id")), None)
    if existing:
        existing["clips"] = _extract_clips(gen)
        existing["title"] = gen.get("title")
        existing["outputUrl"] = gen.get("outputUrl")
        _save_reviews(reviews)
        return existing
    review = {
        "token": f"rv_{uuid.uuid4().hex[:12]}",
        "generationId": gen.get("id"),
        "brandId": gen.get("brandId"),
        "title": gen.get("title"),
        "outputUrl": gen.get("outputUrl"),
        "clips": _extract_clips(gen),
        "feedback": {},
        "createdAt": datetime.now(timezone.utc).isoformat(),
    }
    reviews.append(review)
    _save_reviews(reviews)
    return review


# ══════════════════════════════════════════════════════════════
#  Client Portal — per-brand magic link, curated by the agency
# ══════════════════════════════════════════════════════════════

class PublishRequest(BaseModel):
    published: bool = True


@app.post("/api/generations/{gen_id}/publish")
async def publish_generation(gen_id: str, req: PublishRequest):
    """Agency: show/hide a generation in the client portal."""
    with generations_service.mutate() as gens:
        gen = next((g for g in gens if g.get("id") == gen_id), None)
        if not gen:
            raise HTTPException(status_code=404, detail="Generation not found")
        gen["publishedToPortal"] = req.published
    if req.published:
        _ensure_review(gen)  # so the portal has clips + a review token ready
    return {"ok": True, "published": req.published}


@app.post("/api/brands/{brand_id}/portal")
async def ensure_brand_portal(brand_id: str):
    """Agency: get (or create) the brand's client-portal magic link token."""
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    if not brand.get("portalToken"):
        brand["portalToken"] = f"pt_{uuid.uuid4().hex[:12]}"
        brands.save_brands(all_brands)
    return {"token": brand["portalToken"]}


# ── Accesos al portal ─────────────────────────────────────────
#  Un token por PERSONA, no uno por marca. Mismo mecanismo de link mágico (cero auth),
#  pero saber quién pidió qué, y poder revocarle a uno sin romperle el link al resto.
#  `brand["portalToken"]` (legacy, uno por marca) se sigue aceptando para no romper los
#  links ya repartidos. Ver docs/decisions-log.md 2026-08.

def _resolve_portal(token: str):
    """Devuelve (brand, access) para un token de portal, o (None, None).

    `access` es None cuando entró por el token legacy de la marca — ahí no sabemos quién es.
    """
    for brand in brands.load_brands():
        for acc in (brand.get("portalAccess") or []):
            if acc.get("token") == token and not acc.get("revokedAt"):
                return brand, acc
        if brand.get("portalToken") == token:
            return brand, None
    return None, None


class PortalLinkRequest(BaseModel):
    name: str
    email: Optional[str] = None


@app.get("/api/brands/{brand_id}/portal/links")
def list_portal_links(brand_id: str):
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    return {
        "links": [a for a in (brand.get("portalAccess") or []) if not a.get("revokedAt")],
        # El link viejo de la marca sigue vivo si alguna vez se generó — hay que poder verlo
        # para saber que existe y decidir si se apaga.
        "legacyToken": brand.get("portalToken"),
    }


@app.post("/api/brands/{brand_id}/portal/links")
def create_portal_link(brand_id: str, req: PortalLinkRequest):
    from datetime import datetime, timezone
    name = (req.name or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="Poné un nombre para saber de quién es el link")
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    access = {
        "token": f"pt_{uuid.uuid4().hex[:12]}",
        "name": name,
        "email": (req.email or "").strip() or None,
        "createdAt": datetime.now(timezone.utc).isoformat(),
        "revokedAt": None,
    }
    brand.setdefault("portalAccess", []).append(access)
    brands.save_brands(all_brands)
    return access


@app.delete("/api/brands/{brand_id}/portal/links/{token}")
def revoke_portal_link(brand_id: str, token: str):
    """Revoca un acceso. No se borra: queda la fecha, así los pedidos viejos siguen
    diciendo quién los mandó."""
    from datetime import datetime, timezone
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    for acc in (brand.get("portalAccess") or []):
        if acc.get("token") == token:
            acc["revokedAt"] = datetime.now(timezone.utc).isoformat()
            brands.save_brands(all_brands)
            return {"ok": True}
    raise HTTPException(status_code=404, detail="Acceso no encontrado")


@app.get("/api/inbox/count")
def inbox_count(brandId: Optional[str] = None):
    """Cuántas cosas esperan una acción NUESTRA. Alimenta el badge del sidebar.

    Deliberadamente barato: solo cuenta, no devuelve nada más. Se llama seguido.
    """
    campaigns = campaigns_service.load_campaigns()
    if brandId:
        campaigns = [c for c in campaigns if c.get("brandId") == brandId]
    # Notas del cliente que todavía no conversamos.
    all_brands = brands.load_brands()
    if brandId:
        all_brands = [b for b in all_brands if b.get("id") == brandId]
    pending = sum(
        1 for b in all_brands for n in (b.get("portalNotes") or []) if not n.get("resolvedAt")
    )

    gens = _load_generations()
    if brandId:
        gens = [g for g in gens if g.get("brandId") == brandId]
    # Solo lo que TIENE workStatus: las corridas viejas van a Historial, no exigen nada.
    needs = sum(1 for g in gens if g.get("workStatus") in ("review", "changes"))

    return {"notes": pending, "pieces": needs, "total": pending + needs}


def _portal_accent(brand: dict) -> Optional[str]:
    """El color de la marca que sirve como acento en el portal.

    Se descartan los extremos: un #000000 o un #FFFFFF son colores de marca legítimos pero
    inservibles como acento sobre fondo oscuro. Se busca el primero con luminancia usable.
    """
    for c in ((brand.get("dna") or {}).get("colors") or []):
        hex_val = (c.get("hex") or "").strip()
        if not (len(hex_val) == 7 and hex_val.startswith("#")):
            continue
        try:
            r, g, b = (int(hex_val[i:i + 2], 16) for i in (1, 3, 5))
        except ValueError:
            continue
        lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
        if 0.25 <= lum <= 0.92:
            return hex_val
    return None


def _portal_logo(brand: dict) -> Optional[str]:
    logos = brand.get("logos") or []
    if logos:
        return logos[0].get("imageUrl")
    legacy = brand.get("logo") or {}
    return legacy.get("imageUrl")


@app.get("/api/portal/{token}")
def get_portal(token: str):
    """Public: the client opens /portal/{token} and sees the brand's PUBLISHED content."""
    brand, _access = _resolve_portal(token)
    if not brand:
        raise HTTPException(status_code=404, detail="Portal not found")
    gens = [g for g in _load_generations()
            if g.get("brandId") == brand.get("id") and g.get("publishedToPortal") and g.get("status") == "completed"]
    gens.sort(key=lambda g: g.get("createdAt", ""), reverse=True)
    items = []
    for g in gens:
        review = _ensure_review(g)
        vals = list((review.get("feedback") or {}).values())
        items.append({
            "generationId": g.get("id"),
            "token": review.get("token"),
            "title": g.get("title"),
            "type": g.get("type"),
            "thumbnailUrl": g.get("thumbnailUrl"),
            "createdAt": g.get("createdAt"),
            "summary": {
                "total": len(review.get("clips") or []),
                "approved": sum(1 for v in vals if v.get("status") == "approved"),
                "changes": sum(1 for v in vals if v.get("status") == "change"),
            },
        })
    return {
        "brandName": brand.get("name"),
        # Identidad mínima para que el portal no se vea genérico: el logo si hay, y un
        # acento sacado de la paleta de la marca.
        "logoUrl": _portal_logo(brand),
        "accent": _portal_accent(brand),
        "items": items,
    }


class PortalNoteBody(BaseModel):
    text: str


@app.get("/api/brands/{brand_id}/portal/notes")
def list_brand_notes(brand_id: str):
    """Las notas del cliente, del lado nuestro. Input para el próximo briefing."""
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    notes = sorted(brand.get("portalNotes") or [], key=lambda n: n.get("createdAt") or "", reverse=True)
    return {"notes": notes}


@app.post("/api/brands/{brand_id}/portal/notes/{note_id}/resolve")
def resolve_brand_note(brand_id: str, note_id: str):
    """Marcar una nota como conversada. No se borra: quedó dicha."""
    from datetime import datetime, timezone
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    for n in (brand.get("portalNotes") or []):
        if n.get("id") == note_id:
            n["resolvedAt"] = datetime.now(timezone.utc).isoformat()
            brands.save_brands(all_brands)
            return n
    raise HTTPException(status_code=404, detail="Nota no encontrada")


@app.post("/api/portal/{token}/campaigns/{campaign_id}/uploads")
async def portal_upload_pieces(token: str, campaign_id: str, files: list[UploadFile] = File(...)):
    """El cliente sube material a una campaña desde su portal.

    Mismo guardado que la subida interna, pero autenticado por el token del portal y
    verificando que la campaña sea de SU marca — si no, un link podría escribir en otra.
    """
    brand, _access = _resolve_portal(token)
    if not brand:
        raise HTTPException(status_code=404, detail="Portal not found")
    items = campaigns_service.load_campaigns()
    campaign = campaigns_service.find_campaign(items, campaign_id)
    if not campaign or campaign.get("brandId") != brand["id"]:
        raise HTTPException(status_code=404, detail="Campaña no encontrada")
    return await upload_campaign_pieces(campaign_id, files)


@app.get("/api/portal/{token}/plan")
def list_portal_requests(token: str):
    """El plan de la marca: las campañas briefeadas, con estado en lenguaje de cliente.

    No es "lo que el cliente pidió" — es lo que se acordó trabajar. Cada campaña nace de
    un briefing del lado nuestro.
    """
    brand, _access = _resolve_portal(token)
    if not brand:
        raise HTTPException(status_code=404, detail="Portal not found")

    # Cómo se le muestra al cliente cada estado interno. Deliberadamente distinto del
    # vocabulario interno: al cliente no le importa "generating", le importa si es su turno.
    CLIENT_LABEL = {
        "draft": "Recibido",
        "generating": "En producción",
        "review": "Listo para vos",
        "approved": "Aprobado",
    }
    # Las generaciones publicadas, indexadas para poder colgarlas de su campaña.
    published = {g["id"]: g for g in _load_generations()
                 if g.get("brandId") == brand["id"] and g.get("publishedToPortal") and g.get("status") == "completed"}

    out = []
    for c in campaigns_service.load_campaigns():
        if c.get("brandId") != brand["id"]:
            continue
        # Piezas de la campaña: las generadas dentro de ella + el material subido.
        pieces = [
            {"id": p.get("id"), "url": p.get("url"), "type": p.get("type", "image"),
             "label": p.get("prompt", "")[:60], "source": p.get("source")}
            for p in (c.get("pieces") or []) if p.get("url")
        ]
        # Corridas de tools que cuelgan de este pedido y ya se publicaron: son revisables.
        items = []
        for gid in (c.get("generationIds") or []):
            g = published.get(gid)
            if not g:
                continue
            review = _ensure_review(g)
            vals = list((review.get("feedback") or {}).values())
            items.append({
                "generationId": g.get("id"),
                "token": review.get("token"),
                "title": g.get("title"),
                "type": g.get("type"),
                "thumbnailUrl": g.get("thumbnailUrl"),
                "createdAt": g.get("createdAt"),
                "summary": {
                    "total": len(review.get("clips") or []),
                    "approved": sum(1 for v in vals if v.get("status") == "approved"),
                    "changes": sum(1 for v in vals if v.get("status") == "change"),
                },
            })
        out.append({
            "id": c.get("id"),
            "name": c.get("name"),
            "brief": c.get("brief"),
            "state": CLIENT_LABEL.get(c.get("status"), "Recibido"),
            "pieceCount": len(pieces) + len(items),
            "pieces": pieces,
            "items": items,
            "createdAt": c.get("createdAt"),
        })
    out.sort(key=lambda c: c.get("createdAt") or "", reverse=True)
    notes = sorted(
        [n for n in (brand.get("portalNotes") or []) if not n.get("resolvedAt")],
        key=lambda n: n.get("createdAt") or "", reverse=True,
    )
    return {"campaigns": out, "notes": notes}


@app.patch("/api/generations/{gen_id}")
async def update_generation(gen_id: str, req: SaveGenerationRequest):
    """Update an existing generation (for auto-save across pipeline steps)."""
    with generations_service.mutate() as gens:
        idx = next((i for i, g in enumerate(gens) if g["id"] == gen_id), None)
        if idx is None:
            raise HTTPException(status_code=404, detail="Generation not found")
        # Se escribe adentro del bloque para no dejar un archivo huérfano si el id no existe.
        if req.pipelineState is not None:
            has_state = generations_service.write_pipeline_state(gen_id, req.pipelineState)
        else:
            has_state = generations_service.has_pipeline_state(gen_id)
        existing = gens[idx]
        existing.update({
            "brandId": req.brandId,
            "toolId": req.toolId,
            "title": req.title,
            "type": req.type,
            "status": req.status,
            "thumbnailUrl": req.thumbnailUrl or existing.get("thumbnailUrl"),
            "outputUrl": req.outputUrl or existing.get("outputUrl"),
            "scenes": req.scenes if req.scenes is not None else existing.get("scenes", []),
            "metadata": req.metadata if req.metadata is not None else existing.get("metadata", {}),
            # El costo que llega es el DELTA consumido desde el último guardado — se SUMA
            # a lo registrado. Sumar en vez de pisar hace que un reload a mitad de
            # pipeline (el ledger del front vive en memoria) no baje el total ya guardado.
            "cost": _merge_cost(existing.get("cost"), req.cost),
            "workStatus": req.workStatus or existing.get("workStatus") or "in_progress",
            "hasPipelineState": has_state,
        })
        existing.pop("pipelineState", None)  # nunca vuelve al índice
        gens[idx] = existing
    return existing


@app.delete("/api/generations/{gen_id}")
def delete_generation(gen_id: str):
    with generations_service.mutate() as gens:
        if not any(g["id"] == gen_id for g in gens):
            raise HTTPException(status_code=404, detail="Generation not found")
        gens[:] = [g for g in gens if g["id"] != gen_id]  # in-place: mutate() guarda ESTA lista
    generations_service.delete_pipeline_state(gen_id)
    return {"ok": True}


# ══════════════════════════════════════════════════════════════
#  Response Normalizer — force consistent field names
# ══════════════════════════════════════════════════════════════

def _normalize_scene(scene: dict, index: int) -> dict:
    """Normalize a single scene/act from Gemini to canonical field names."""
    import re as _re

    def _str(val) -> str:
        """Safely convert a value to string, returning '' for None/falsy non-strings."""
        if val is None:
            return ""
        if isinstance(val, dict):
            # Handle {speaker: "...", dialogue: "..."} or {text: "..."} or {line: "..."}
            return str(
                val.get("dialogue") or val.get("text") or val.get("line")
                or val.get("speech") or val.get("copy") or val.get("narration")
                or next((v for v in val.values() if isinstance(v, str) and len(v) > 5), "")
            )
        if isinstance(val, list):
            # Handle [{speaker, dialogue}, ...] or ["line1", "line2"]
            parts = []
            for item in val:
                if isinstance(item, dict):
                    parts.append(_str(item))
                elif isinstance(item, str) and item:
                    parts.append(item)
            return " ".join(p for p in parts if p)
        return str(val)

    # Script text — try every known field name
    raw_script = (
        scene.get("script") or scene.get("spoken_script") or scene.get("speech")
        or scene.get("copy") or scene.get("text") or scene.get("audio")
        or scene.get("dialogue") or scene.get("narration") or scene.get("voiceover")
        or scene.get("voiceover_script") or scene.get("narration_text")
        or scene.get("action") or scene.get("spoken") or scene.get("line")
        or scene.get("lines") or ""
    )
    script = _str(raw_script)
    # Strip **Name:** or *Name:* or Name: speaker labels — ONLY at start of string (^ anchor)
    script = _re.sub(r'^\*{0,2}[\w\s]{1,30}\*{0,2}\s*:\s*', '', script).strip()
    # Strip remaining known prefixes like "AVATAR:", "OFF-CAMERA:" — ONLY at start
    script = _re.sub(
        r'^(AVATAR|OFF[- ]?CAMERA|ON[- ]?CAMERA|NARRATOR|SPEAKER)\s*:\s*',
        '', script, flags=_re.IGNORECASE
    ).strip()
    # Collapse multiple blank lines left by removed stage directions
    script = _re.sub(r'\n{3,}', '\n\n', script).strip()

    # Image prompt — try every known field name
    raw_image_prompt = (
        scene.get("image_prompt") or scene.get("visual_description")
        or scene.get("visuals") or scene.get("visual") or scene.get("visual_prompt")
        or scene.get("scene_description") or scene.get("setting") or scene.get("prompt") or ""
    )
    image_prompt = _str(raw_image_prompt)
    # Don't use numeric values (e.g. "scene": 1)
    if image_prompt and image_prompt.strip().isdigit():
        image_prompt = ""

    # Location — keep as separate field AND optionally append to image_prompt context
    location = _str(scene.get("location") or scene.get("ambiente") or "")

    # Background (optional, merge into image_prompt if separate and not already covered by location)
    bg = _str(scene.get("background") or "")
    if bg and image_prompt and bg not in image_prompt:
        image_prompt = f"{image_prompt}. Setting: {bg}"
    elif bg and not image_prompt:
        image_prompt = bg

    # Pass through AI-suggested scene type if present
    scene_type = scene.get("sceneType") or scene.get("scene_type") or "talking"
    if scene_type not in ("talking", "creative", "lifestyle", "sensorial", "product_reveal"):
        scene_type = "talking"

    result = {
        "id": str(scene.get("id") or scene.get("scene_number") or scene.get("scene") or f"act_{index + 1}"),
        "title": scene.get("title") or scene.get("act") or scene.get("scene_title") or f"Scene {index + 1}",
        "script": script,
        "image_prompt": image_prompt,
        "sceneType": scene_type,
    }
    if location:
        result["location"] = location
    return result


def _normalize_script_response(data) -> list:
    """Normalize a full script response — handles arrays, nested scenes, etc."""
    if isinstance(data, list):
        # Could be [[scenes]] or [scenes]
        if len(data) > 0 and isinstance(data[0], list):
            scenes = data[0]
        else:
            scenes = data
    elif isinstance(data, dict):
        if "scenes" in data:
            scenes = data["scenes"]
            if isinstance(scenes, list) and len(scenes) > 0 and isinstance(scenes[0], list):
                scenes = scenes[0]
        elif "frames" in data:
            # Video Ad Creator format
            return [
                {
                    "id": f"frame_{i + 1}",
                    "title": f"Frame {i + 1} — {f.get('scene_type', 'scene')}",
                    "script": f.get("script") or f.get("voiceover") or "",
                    "image_prompt": f.get("prompt") or f.get("image_prompt") or "",
                }
                for i, f in enumerate(data["frames"])
            ]
        else:
            return [_normalize_scene(data, 0)]
    else:
        return []

    return [_normalize_scene(s, i) for i, s in enumerate(scenes) if isinstance(s, dict)]


# ══════════════════════════════════════════════════════════════
#  Generic Tool Prompt Execution
# ══════════════════════════════════════════════════════════════

class ToolPromptRequest(BaseModel):
    brandId: str
    toolId: str
    extraVariables: Optional[Dict[str, str]] = None
    userMessage: str = ""


@app.post("/api/tools/generate-prompt")
async def generate_tool_prompt(req: ToolPromptRequest):
    """
    Build a prompt using PromptBuilder for any tool, send it to Gemini,
    and return the parsed JSON result.
    """
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, req.brandId)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")

    # Build prompt using 3-layer system
    built_prompt = prompt_builder.build_prompt(
        req.toolId, brand, req.extraVariables
    )
    if not built_prompt:
        raise HTTPException(
            status_code=404,
            detail=f"No prompt template found for tool '{req.toolId}'"
        )

    user_msg = req.userMessage or "Generate now."

    try:
        content = await copy_gen._call_gemini(built_prompt, user_msg)

        # Clean markdown wrappers
        content = content.strip()
        if content.startswith("```json"):
            content = content.replace("```json", "").replace("```", "").strip()
        elif content.startswith("```"):
            content = content.replace("```", "").strip()

        # Try to find JSON array if not starting with [
        if not content.startswith("[") and not content.startswith("{"):
            start = content.find("[")
            end = content.rfind("]")
            if start != -1 and end > start:
                content = content[start:end + 1]

        result = json.loads(content)

        # Only normalize for UGC-like tools (not video_ad_creator which has its own parser)
        # Only normalize for UGC script responses — skip tools that have their own parsers
        ugc_normalize_tools = {"ugc_creator"}
        if req.toolId in ugc_normalize_tools and isinstance(result, list) and len(result) > 0 and isinstance(result[0], (dict, list)):
            sample = result[0] if isinstance(result[0], dict) else (result[0][0] if isinstance(result[0], list) and result[0] else {})
            script_keys = {"script", "speech", "audio", "voiceover", "dialogue", "action", "visuals", "setting", "image_prompt"}
            if isinstance(sample, dict) and script_keys & set(sample.keys()):
                result = {"scenes": [_normalize_script_response(result)]}

        return {"result": result, "model": llm_router.gemini_model()}
    except json.JSONDecodeError as jde:
        # Try to fix truncated JSON arrays
        print(f"[generate-prompt] JSON decode failed: {jde}. Content ends: ...{content[-100:] if content else 'empty'}")
        # Attempt: if it looks like a truncated array, close it
        trimmed = content.rstrip()
        if trimmed.startswith("[") and not trimmed.endswith("]"):
            # Find last complete object
            last_brace = trimmed.rfind("}")
            if last_brace > 0:
                try:
                    fixed = trimmed[:last_brace + 1] + "]"
                    result = json.loads(fixed)
                    print(f"[generate-prompt] Fixed truncated JSON: {len(result)} items")
                    return {"result": result, "model": llm_router.gemini_model()}
                except json.JSONDecodeError:
                    pass
        return {"result": content, "raw": True, "model": llm_router.gemini_model()}
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


# ══════════════════════════════════════════════════════════════
#  Prompt Templates & Overrides
# ══════════════════════════════════════════════════════════════

@app.get("/api/prompts/templates")
def list_prompt_templates():
    """List all tools that have default prompt templates."""
    return {"templates": prompt_builder.list_tool_templates()}


@app.get("/api/prompts/templates/{tool_id}")
def get_prompt_template(tool_id: str):
    """Get the default prompt template for a tool."""
    from pathlib import Path as P
    path = P(__file__).parent / "tools" / tool_id / "default_prompt.txt"
    if not path.exists():
        raise HTTPException(status_code=404, detail=f"No template for tool '{tool_id}'")
    return {"tool_id": tool_id, "template": path.read_text(encoding="utf-8")}


@app.get("/api/brands/{brand_id}/prompts")
def get_brand_prompt_overrides(brand_id: str):
    """Get all prompt overrides for a brand."""
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    return {"overrides": prompt_builder.get_brand_overrides(brand)}


@app.put("/api/brands/{brand_id}/prompts/{tool_id}")
def set_brand_prompt_override(brand_id: str, tool_id: str, req: dict):
    """Set a prompt override for a specific tool on a brand."""
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")

    template = req.get("template", "").strip()
    if not template:
        raise HTTPException(status_code=400, detail="template is required")

    if "promptOverrides" not in brand:
        brand["promptOverrides"] = {}
    brand["promptOverrides"][tool_id] = template
    brands.save_brands(all_brands)
    return {"ok": True, "tool_id": tool_id}


@app.delete("/api/brands/{brand_id}/prompts/{tool_id}")
def delete_brand_prompt_override(brand_id: str, tool_id: str):
    """Remove a prompt override, reverting to default template."""
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")

    overrides = brand.get("promptOverrides", {})
    if tool_id in overrides:
        del overrides[tool_id]
        brand["promptOverrides"] = overrides
        brands.save_brands(all_brands)
    return {"ok": True}


@app.get("/api/brands/{brand_id}/actions")
def get_brand_actions(brand_id: str):
    """Return merged action list: global presets + brand-specific extraActions."""
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")

    presets_path = Path(__file__).parent / "data" / "action_presets.json"
    presets = json.load(open(presets_path)) if presets_path.exists() else {"categories": []}

    extra = brand.get("extraActions", [])
    if extra:
        presets["categories"].insert(0, {
            "id": "brand",
            "label": f"{brand.get('name', 'Brand')} — Acciones probadas",
            "actions": extra,
        })

    return presets


@app.post("/api/brands/{brand_id}/prompts/{tool_id}/preview")
def preview_prompt(brand_id: str, tool_id: str, req: Optional[dict] = None):
    """Preview how a prompt will look after variable substitution."""
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")

    extra = req.get("extra_variables", {}) if req else {}
    result = prompt_builder.build_prompt(tool_id, brand, extra)
    if result is None:
        raise HTTPException(status_code=404, detail=f"No template for tool '{tool_id}'")
    return {"prompt": result, "tool_id": tool_id}


# ══════════════════════════════════════════════════════════════
#  Chat (Gemini)
# ══════════════════════════════════════════════════════════════

# ══════════════════════════════════════════════════════════════
#  Product Sheet — cross-analyze 1-4 photos → structured brief
#  Sibling of avatar-brief but for objects. Used by the product_sheet tool.
# ══════════════════════════════════════════════════════════════

@app.post("/api/brands/{brand_id}/product-sheet-brief")
async def generate_product_sheet_brief(
    brand_id: str,
    direction: str = Form(""),
    mode: str = Form("sheet"),           # "sheet" | "details"
    product_id: str = Form(""),           # if set, photos come from the saved product
    images: List[UploadFile] = File([]),  # otherwise, 1-4 uploaded photos
):
    """Cross-analyze 1-4 photos of a product and return a JSON brief the user can edit."""
    if not image_analysis.is_configured():
        raise HTTPException(500, "GEMINI_API_KEY not configured")

    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(404, "Brand not found")

    # Resolve image bytes — either from a saved Product or from uploaded files.
    photos: list[tuple[bytes, str]] = []

    if product_id:
        product = next((p for p in brand.get("products", []) if p.get("id") == product_id), None)
        if not product:
            raise HTTPException(404, f"Product {product_id} not found in brand")
        # Read the primary image + any additional photos (front/back/detail).
        candidates = []
        if product.get("filename"):
            candidates.append(product["filename"])
        for extra in (product.get("images") or []):
            fn = extra.get("filename")
            if fn and fn not in candidates:
                candidates.append(fn)
        # Subido de 4 → 8 para matchear el cap del Brand Kit (10 max, 8 a Gemini
        # por límite de payload). Productos complejos (autos) necesitan muchos
        # ángulos para que Gemini clasifique bien cada foto.
        for fn in candidates[:8]:
            path = brands.get_products_dir() / fn
            if path.exists() and path.is_file():
                photos.append((path.read_bytes(), "image/jpeg"))

    # Append any uploaded photos (up to 8 total).
    for f in (images or [])[: max(0, 8 - len(photos))]:
        data = await f.read()
        if not data:
            continue
        ct = f.content_type or "image/jpeg"
        photos.append((data, ct))

    if not photos:
        raise HTTPException(400, "Need at least one product photo (upload or product_id)")

    try:
        brief = await image_analysis.describe_product_sheet(
            photos,
            direction=direction or "",
            mode=mode or "sheet",
        )
    except Exception as e:
        raise HTTPException(502, f"Product sheet brief failed: {e}")

    return brief


@app.post("/api/brands/{brand_id}/avatar-brief")
async def generate_avatar_brief(brand_id: str, req: dict = None):
    """Generate an avatar character brief using Gemini based on brand context."""
    if not copy_gen.is_configured():
        raise HTTPException(500, "GEMINI_API_KEY not configured")

    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(404, "Brand not found")

    direction = (req or {}).get("direction", "")
    extra_vars = {}
    if direction:
        extra_vars["user_direction"] = direction

    built_prompt = prompt_builder.build_prompt("avatar_creator", brand, extra_vars)

    user_msg = "Generate the avatar character brief now. Respond with ONLY a valid JSON object, nothing else."
    try:
        result_text = await copy_gen._call_gemini(built_prompt, user_msg)
    except Exception as e:
        raise HTTPException(502, f"Gemini error: {e}")

    # Clean response and extract JSON
    result_text = result_text.strip()
    if result_text.startswith("```json"):
        result_text = result_text.replace("```json", "").replace("```", "").strip()
    elif result_text.startswith("```"):
        result_text = result_text.replace("```", "").strip()

    if not result_text.startswith("{"):
        start = result_text.find("{")
        end = result_text.rfind("}")
        if start != -1 and end != -1:
            result_text = result_text[start:end + 1]

    try:
        return json.loads(result_text)
    except json.JSONDecodeError:
        raise HTTPException(500, f"Failed to parse avatar brief JSON: {result_text[:300]}")


@app.post("/api/chat")
async def chat_endpoint(req: ChatRequest):
    if not chat_service.is_configured():
        raise HTTPException(status_code=500, detail="GEMINI_API_KEY not configured")

    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, req.brandId)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")

    try:
        messages = [
            {"role": m.role, "content": m.content, "images": [i.model_dump() for i in (m.images or [])]}
            for m in req.messages
        ]
        reply = await chat_service.chat(brand, messages)
        return {"reply": reply}
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


# ══════════════════════════════════════════════════════════════
#  Voice Lab — browser STT → Gemini → ElevenLabs → audio reply
#  Experimental real-time-ish voice conversation. The browser does STT (Web
#  Speech API) and sends finalized transcripts here; we route to Gemini for a
#  short spoken reply and to ElevenLabs for synthesis, then return the audio
#  URL alongside the text. Old clips are cleaned up best-effort per turn so
#  the voice_lab/ folder doesn't accumulate forever.
# ══════════════════════════════════════════════════════════════

class VoiceTurnMessage(BaseModel):
    role: str  # "user" | "assistant"
    content: str


class VoiceTurnRequest(BaseModel):
    brandId: Optional[str] = None  # null/__sandbox__ → no brand context
    voiceId: Optional[str] = None  # ElevenLabs voice id; falls back to default
    messages: List[VoiceTurnMessage]  # full conversation history; the last entry is the user's new utterance


def _cleanup_voice_lab_dir(keep_recent: int = 40) -> None:
    """Trim voice_lab/ to the N most recent clips. Best-effort, never raises."""
    try:
        d = brands.get_voice_lab_dir()
        clips = sorted(d.glob("*.mp3"), key=lambda p: p.stat().st_mtime, reverse=True)
        for old in clips[keep_recent:]:
            try:
                old.unlink()
            except OSError:
                pass
    except Exception:
        pass


@app.post("/api/voice/turn")
async def voice_turn(req: VoiceTurnRequest):
    """One round-trip of the voice conversation: transcript in → reply text + spoken MP3 URL out."""
    if not chat_service.is_configured():
        raise HTTPException(status_code=500, detail="GEMINI_API_KEY not configured")
    if not tts.is_configured():
        raise HTTPException(status_code=500, detail="ELEVENLABS_API_KEY not configured")

    # Resolve brand (optional — sandbox or null means generic assistant)
    brand: dict = {}
    if req.brandId and req.brandId != "__sandbox__":
        all_brands = brands.load_brands()
        found = brands.find_brand(all_brands, req.brandId)
        if found:
            brand = found

    # Be tolerant of the client's history: drop empty messages (e.g. assistant placeholders
    # that slipped in) and trailing assistant turns. We need a user message at the end so
    # Gemini knows what to reply to, but the rest of the history is best-effort.
    messages = [
        {"role": m.role, "content": m.content}
        for m in req.messages
        if (m.content or "").strip()
    ]
    while messages and messages[-1].get("role") != "user":
        messages.pop()
    if not messages:
        raise HTTPException(status_code=400, detail="No user message to reply to")

    # 1) Gemini → short spoken reply
    try:
        reply = await chat_service.chat_voice(brand, messages)
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Gemini error: {e}")

    # 2) ElevenLabs → MP3 bytes
    try:
        audio_bytes = tts.generate_audio(text=reply, voice_id=req.voiceId)
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"TTS error: {e}")

    # 3) Persist to /static/voice-lab/ so the browser can <audio> it
    clip_id = uuid.uuid4().hex[:12]
    filename = f"{clip_id}.mp3"
    out_path = brands.get_voice_lab_dir() / filename
    out_path.write_bytes(audio_bytes)
    _cleanup_voice_lab_dir()

    return {
        "reply": reply,
        "audioUrl": f"/static/voice-lab/{filename}",
    }


class ChatPromptsRequest(BaseModel):
    messages: List[ChatMessage]


@app.post("/api/brands/{brand_id}/chat-prompts")
async def chat_prompts_endpoint(brand_id: str, req: ChatPromptsRequest):
    """Conversational prompt brainstormer: returns {reply, prompts:[{title, prompt, why?}]}
    based on the chat history + any image attachments. Powers the Copiloto panel in the Lab."""
    if not chat_service.is_configured():
        raise HTTPException(status_code=500, detail="GEMINI_API_KEY not configured")
    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    try:
        messages = [
            {"role": m.role, "content": m.content, "images": [i.model_dump() for i in (m.images or [])]}
            for m in req.messages
        ]
        return await chat_service.chat_prompts(brand, messages)
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


class AgentResolveRequest(BaseModel):
    brandId: str
    brief: str
    # Multi-turn refinement — when provided, the agent applies the brief as a
    # delta to this prior config instead of resolving from scratch.
    previousConfig: Optional[dict] = None
    previousTool: Optional[str] = None


@app.post("/api/agent/resolve")
async def agent_resolve(req: AgentResolveRequest):
    """Resolve a natural-language brief into a tool + pre-filled ToolConfig.

    Multi-turn: when previousConfig + previousTool are provided, the brief is
    interpreted as a delta to apply, preserving unchanged fields.
    """
    if not agent_service.is_configured():
        raise HTTPException(status_code=500, detail="GEMINI_API_KEY not configured")

    all_brands = brands.load_brands()
    brand = brands.find_brand(all_brands, req.brandId)
    if not brand:
        raise HTTPException(status_code=404, detail="Brand not found")
    if not req.brief or not req.brief.strip():
        raise HTTPException(status_code=400, detail="Brief is empty")

    try:
        result = await agent_service.resolve_brief(
            brand,
            req.brief,
            previous_config=req.previousConfig,
            previous_tool=req.previousTool,
        )
        return result
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Agent error: {str(e)[:300]}")


# ══════════════════════════════════════════════════════════════
#  Manual Lab — tool suggestion (non-blocking)
# ══════════════════════════════════════════════════════════════

class ManualLabSuggestRequest(BaseModel):
    prompt: str
    mode: str = "image"  # "image" | "video"
    hasRefs: bool = False


class ManualLabRefInput(BaseModel):
    tag: str
    label: str = ""
    url: str


class ManualLabEnhanceRequest(BaseModel):
    prompt: str
    refs: List[ManualLabRefInput] = []
    mode: str = "image"
    targetModel: str = "nano-banana-2"


@app.post("/api/manual/enhance-prompt")
async def manual_lab_enhance(req: ManualLabEnhanceRequest):
    """Take a casual user request + refs and rewrite as a polished prompt via Gemini Vision."""
    if not manual_lab.is_configured():
        raise HTTPException(status_code=500, detail="GEMINI_API_KEY not configured")
    try:
        result = await manual_lab.enhance_prompt(
            user_input=req.prompt,
            refs=[r.model_dump() for r in req.refs],
            mode=req.mode,
            target_model=req.targetModel,
        )
        return {"enhanced": result.get("enhanced", ""), "interpretation": result.get("interpretation", "")}
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Enhance error: {str(e)[:300]}")


# ══════════════════════════════════════════════════════════════
#  Download proxy — bypass CORS for cross-origin downloads
# ══════════════════════════════════════════════════════════════
#
# Browsers ignore the `download` attribute on <a> for cross-origin URLs that
# don't send `Content-Disposition: attachment`, and a JS fetch() blocked by
# CORS can't get the bytes either. So we proxy: backend fetches the file and
# streams it back with the right headers, browser downloads cleanly.
#
# Whitelist enforced to prevent open-proxy abuse.

ALLOWED_DOWNLOAD_HOSTS = {
    "fal.media", "v2.fal.media", "v3.fal.media", "v4.fal.media",
    "fal.run", "queue.fal.run", "rest.alpha.fal.ai",
    "fal-cdn.com", "fal-cdn.net",
    "storage.googleapis.com",
    "localhost", "127.0.0.1",
}


class DownloadZipRequest(BaseModel):
    items: List[Dict[str, str]]  # [{ url, filename }, ...]
    zipName: str = "download"


@app.post("/api/download/zip")
async def download_zip(req: DownloadZipRequest):
    """Descarga N archivos server-side, los empaqueta en un ZIP, y devuelve UN
    solo archivo. Soluciona el problema de browsers que bloquean downloads
    múltiples consecutivos (especialmente Chrome con popup blocker).
    Reportado: "no me deja descargar todas juntas, solo me baja una".
    """
    import io
    import zipfile
    from urllib.parse import urlparse

    if not req.items:
        raise HTTPException(status_code=400, detail="items list is empty")
    if len(req.items) > 100:
        raise HTTPException(status_code=400, detail="too many items (max 100)")

    # Validar todas las URLs antes de empezar a fetchear.
    for item in req.items:
        u = item.get("url", "")
        if not u:
            continue
        host = (urlparse(u).hostname or "").lower()
        if host not in ALLOWED_DOWNLOAD_HOSTS and not any(host.endswith("." + h) for h in ALLOWED_DOWNLOAD_HOSTS):
            raise HTTPException(status_code=400, detail=f"Host not allowed: {host}")

    # Fetch concurrente + armado del zip en memoria.
    buf = io.BytesIO()
    used_names: set[str] = set()
    async with httpx.AsyncClient(timeout=60, follow_redirects=True) as client:
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
            for item in req.items:
                url = item.get("url", "").strip()
                if not url:
                    continue
                fname = item.get("filename", "").strip() or "file"
                # Resolver colisiones de nombre con sufijo numérico
                base, dot, ext = fname.rpartition(".")
                if not base:
                    base, ext = fname, ""
                final = fname
                counter = 2
                while final in used_names:
                    final = f"{base}_{counter}.{ext}" if ext else f"{base}_{counter}"
                    counter += 1
                used_names.add(final)

                try:
                    resp = await client.get(url)
                    if resp.status_code == 200:
                        zf.writestr(final, resp.content)
                except Exception as e:
                    print(f"[download_zip] failed {url}: {e}")
                    continue

    buf.seek(0)
    zip_name = (req.zipName or "download").replace("/", "_").replace("\\", "_") + ".zip"
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{zip_name}"'},
    )


@app.get("/api/download")
async def download_proxy(url: str, filename: Optional[str] = None):
    """Stream a remote file back to the browser as an attachment download."""
    from urllib.parse import urlparse

    parsed = urlparse(url)
    host = (parsed.hostname or "").lower()
    if host not in ALLOWED_DOWNLOAD_HOSTS and not any(host.endswith("." + h) for h in ALLOWED_DOWNLOAD_HOSTS):
        raise HTTPException(status_code=400, detail=f"Host not allowed: {host}")

    # Default filename from URL path
    if not filename:
        filename = (parsed.path.rsplit("/", 1)[-1] or "download")
        if "." not in filename:
            filename += ".bin"

    try:
        client = httpx.AsyncClient(timeout=60, follow_redirects=True)
        resp = await client.get(url)
        if resp.status_code != 200:
            await client.aclose()
            raise HTTPException(status_code=resp.status_code, detail=f"Upstream error: {resp.status_code}")

        content_type = resp.headers.get("content-type", "application/octet-stream")
        content_length = resp.headers.get("content-length")

        async def stream():
            try:
                # We already loaded the body above (resp.content). For simplicity
                # yield in chunks. Large files (>50MB) would benefit from a real
                # streaming approach with client.stream(...) but Manual Lab outputs
                # are typically small (<20MB).
                data = resp.content
                chunk_size = 64 * 1024
                for i in range(0, len(data), chunk_size):
                    yield data[i:i + chunk_size]
            finally:
                await client.aclose()

        # Sanitize filename for header — strip newlines, quotes
        safe_name = filename.replace("\n", "").replace("\r", "").replace('"', "")
        # RFC 5987: `filename*` carries the full UTF-8 name (accents, spaces) for modern
        # browsers; the plain ASCII `filename` is a fallback for old ones.
        from urllib.parse import quote
        ascii_fallback = safe_name.encode("ascii", "ignore").decode("ascii").strip() or "download"
        headers = {
            "Content-Disposition": (
                f'attachment; filename="{ascii_fallback}"; '
                f"filename*=UTF-8''{quote(safe_name)}"
            ),
        }
        if content_length:
            headers["Content-Length"] = content_length

        return StreamingResponse(stream(), media_type=content_type, headers=headers)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Download proxy failed: {str(e)[:200]}")


# ══════════════════════════════════════════════════════════════
#  Trabajos de fondo (services/jobs.py · infra-v1)
#  Los pasos largos corren como trabajo para que Cloudflare (corta a ~100 s) no los corte.
#  Reusan los MISMOS endpoints de arriba: misma validación, mismo resultado.
# ══════════════════════════════════════════════════════════════
_JOB_KINDS = {
    "video-concat": (concat_videos_endpoint, ConcatRequest),
    "text-overlay": (video_text_overlay, TextOverlayRequest),
    "video-music": (video_music, MusicMixRequest),
    "video-qa": (video_qa, ExportQaRequest),
    "editor-export": (editor_export, EditorExport),
    # FLUX 3 espera hasta 10 min a que Fal termine (el poll vive en el servicio).
    "flux3-result": (lambda req: flux3_result(req.request_id), None),
}


class _RequestId(BaseModel):
    request_id: str


@app.post("/api/jobs/{kind}")
async def start_job(kind: str, body: dict = Body(...)):
    if kind not in _JOB_KINDS:
        raise HTTPException(status_code=404, detail=f"Trabajo desconocido: {kind}")
    fn, model = _JOB_KINDS[kind]
    try:
        req = (model or _RequestId)(**body)
    except Exception as e:
        raise HTTPException(status_code=422, detail=str(e))
    return {"job_id": jobs_service.start(kind, fn(req))}


@app.get("/api/jobs/{job_id}")
async def job_status(job_id: str):
    j = jobs_service.get(job_id)
    if not j:
        raise HTTPException(status_code=404, detail="El trabajo no existe (¿se reinició el servidor?)")
    return j


# ══════════════════════════════════════════════════════════════
#  Frontend desde el mismo servidor (producción · infra-v1)
#  Si existe frontend/dist (lo copia el Dockerfile), se sirve en la MISMA dirección que la API:
#  un solo login de Cloudflare Access protege todo y no hay problemas entre dominios.
#  Va al final: todas las rutas /api y /static se registran antes.
# ══════════════════════════════════════════════════════════════
_FRONTEND_DIST = Path(os.getenv("FRONTEND_DIST", str(Path(__file__).parent.parent / "frontend" / "dist")))
if (_FRONTEND_DIST / "index.html").is_file():
    from fastapi.responses import FileResponse  # noqa: E402

    app.mount("/assets", StaticFiles(directory=str(_FRONTEND_DIST / "assets")), name="frontend-assets")

    @app.get("/", include_in_schema=False)
    async def puerta(request: Request):
        """La puerta de app.coevoagency.com (frontend/public/puerta/): pública y sin datos.
        Con sesión de Cloudflare Access válida, directo a Studio."""
        from fastapi.responses import RedirectResponse
        if (request.scope.get("state") or {}).get("access_email"):
            return RedirectResponse("/dashboard", status_code=302)
        door = _FRONTEND_DIST / "puerta" / "index.html"
        return FileResponse(door) if door.is_file() else RedirectResponse("/dashboard", status_code=302)

    @app.get("/{full_path:path}", include_in_schema=False)
    async def spa(full_path: str):
        if full_path.startswith(("api/", "static/")):
            raise HTTPException(status_code=404, detail="No encontrado")
        f = (_FRONTEND_DIST / full_path).resolve()
        if full_path and f.is_file() and _FRONTEND_DIST.resolve() in f.parents:
            return FileResponse(f)                 # favicon, imágenes de public/
        return FileResponse(_FRONTEND_DIST / "index.html")   # rutas de React Router
