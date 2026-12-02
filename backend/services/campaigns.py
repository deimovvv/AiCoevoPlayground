"""
Campaigns Service
━━━━━━━━━━━━━━━━━
Almacenamiento JSON de Campañas (contenedor por marca para trabajar contenido de punta a
punta). Espeja el patrón de brands.py. Ver docs/campaigns.md.

Una Campaña agrupa: settings (producto + refs + formato) + las piezas generadas + estado.
La generación en sí la hacen las tools/Lab existentes; acá solo se organiza.
"""

import json
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional

DATA_DIR = Path(__file__).parent.parent / "data"
CAMPAIGNS_FILE = DATA_DIR / "campaigns.json"

DATA_DIR.mkdir(exist_ok=True)

# Estados del ciclo de vida de una campaña.
STATUSES = ("draft", "generating", "review", "approved")


def load_campaigns() -> List[dict]:
    if not CAMPAIGNS_FILE.exists():
        return []
    try:
        with open(CAMPAIGNS_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, list) else []
    except Exception:
        return []


def save_campaigns(campaigns: List[dict]) -> None:
    with open(CAMPAIGNS_FILE, "w", encoding="utf-8") as f:
        json.dump(campaigns, f, indent=2, ensure_ascii=False)


def find_campaign(campaigns: List[dict], campaign_id: str) -> Optional[dict]:
    return next((c for c in campaigns if c.get("id") == campaign_id), None)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def new_campaign(payload: dict) -> dict:
    """Arma una campaña nueva con defaults sanos a partir del payload del form."""
    return {
        "id": f"camp_{uuid.uuid4().hex[:12]}",
        "brandId": payload.get("brandId", ""),
        "name": (payload.get("name") or "Proyecto sin nombre").strip(),
        "brief": payload.get("brief", ""),
        "productIds": payload.get("productIds", []) or [],
        "moodboardId": payload.get("moodboardId"),
        "poseId": payload.get("poseId"),
        # Más assets de la marca que la campaña puede usar como refs.
        "avatarId": payload.get("avatarId"),
        "clothingIds": payload.get("clothingIds", []) or [],
        "backgroundId": payload.get("backgroundId"),
        "lookFeelId": payload.get("lookFeelId"),
        # Preset de luz del sistema y tablero de Pinterest elegido como moodboard (modulos C.4:
        # la campaña se reabre en el generador con lo mismo que se eligió).
        "lightingId": payload.get("lightingId"),
        "moodBoard": payload.get("moodBoard"),
        # "ai" = la IA decide el shot list · "manual" = estilos elegidos por el usuario.
        "shotPlan": payload.get("shotPlan", "ai"),
        "customShots": payload.get("customShots", []) or [],
        "variationsPerShot": max(1, min(4, int(payload.get("variationsPerShot", 1) or 1))),
        "aspectRatios": payload.get("aspectRatios", ["9:16"]) or ["9:16"],
        "resolution": payload.get("resolution", "2K"),
        "status": "draft",
        # De dónde vino el pedido: "agency" (lo cargamos nosotros) o "portal" (lo pidió el
        # cliente desde su link). Los del portal entran a Trabajo exigiendo acción.
        "source": payload.get("source", "agency"),
        "requestedBy": payload.get("requestedBy"),
        # Ids de generaciones que pertenecen a esta campaña (se linkean al generar).
        "generationIds": [],
        # Piezas generadas dentro de la campaña: { id, url, type, aspectRatio, prompt, status }.
        "pieces": [],
        # INPUTS propios de la campaña (prendas, modelos, refs subidos acá y no al Brand Kit).
        # Por qué existen: no todo lo que entra a una campaña merece vivir en el Brand Kit —
        # una prenda que el cliente mandó suelta, una ref de una sola vez. Además, guardar
        # solo IDs del Brand Kit rompe el historial: si alguien borra esa prenda, la campaña
        # vieja queda apuntando a nada y no podés reconstruir con qué se genero.
        # Forma: { id, url, type: "clothing"|"avatar"|"product"|"background"|"reference",
        #          name, filename, uploadedAt }
        "inputs": [],
        "createdAt": _now(),
        "updatedAt": _now(),
    }


# Campos que el cliente puede editar vía PATCH.
_EDITABLE = {
    "name", "brief", "productIds", "moodboardId", "poseId", "shotPlan",
    "customShots", "variationsPerShot", "aspectRatios", "resolution",
    "status", "generationIds", "pieces", "inputs",
    # Costo real de los modelos que consumió la campaña. Las piezas de campaña no son
    # generaciones, así que necesitan su propio registro. Ver lib/costLedger.ts.
    "cost",
    # De dónde salió el pedido: "agency" (lo cargamos nosotros) o "portal" (lo pidió el
    # cliente desde su link). Un pedido del cliente entra a Trabajo exigiendo acción.
    "source", "requestedBy",
    "avatarId", "clothingIds", "backgroundId", "lookFeelId", "lightingId", "moodBoard",
}


def apply_update(campaign: dict, patch: dict) -> dict:
    for k, v in patch.items():
        if k in _EDITABLE:
            campaign[k] = v
    if "links" in patch:
        # Los dos links fijos de la campaña (2026-12-02): su página y su página en Aplicaciones. Siempre https.
        raw = patch.get("links") or {}
        links = {}
        for key in ("pagina", "aplicaciones"):
            url = str(raw.get(key) or "").strip()
            if url and not url.startswith("https://"):
                raise ValueError("El link tiene que empezar con https://")
            if url:
                links[key] = url[:500]
        campaign["links"] = links
    if "variationsPerShot" in patch:
        campaign["variationsPerShot"] = max(1, min(4, int(patch.get("variationsPerShot") or 1)))
    if patch.get("status") and patch["status"] not in STATUSES:
        campaign["status"] = "draft"
    campaign["updatedAt"] = _now()
    return campaign
