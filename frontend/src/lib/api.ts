// ── API Client ──────────────────────────────────────────────
// Centralised helpers for backend communication.
//
// COSTO: cada submit a un modelo pago registra su operación en `costLedger`. Se hace acá
// y no en las tools a propósito — así una tool nueva queda medida sola. Ver
// docs/negocio/pricing-credits.md.

import { recordImage, recordKling, recordSeedance, claimFor, pendingSummary, onSpend } from "./costLedger";
import type { ImageCostMeta } from "./costLedger";
import { imageModelInfo } from "./imageModels";
import type { ImageChoice, ImageModel, ImageQuality } from "./imageModels";
export type { ImageChoice, ImageModel, ImageQuality } from "./imageModels";
import type { CostSummary } from "./costLedger";

import { API_BASE } from "./config";
/**
 * Estado de TRABAJO de una pieza — el vocabulario de la pantalla Trabajo.
 * Deliberadamente corto: cada valor responde "¿qué necesita algo de mí?".
 */
export type WorkStatus =
    | "draft"        // arrancada, sin terminar
    | "in_progress"  // corriendo
    | "review"       // lista, falta que la miremos nosotros
    | "sent"         // publicada al portal, esperando al cliente
    | "changes"      // el cliente pidió cambios
    | "approved"     // aprobada
    | "archived";    // cerrada / anterior al registro — no exige nada

export const WORK_STATUS_LABEL: Record<WorkStatus, string> = {
    draft: "Borrador",
    in_progress: "En curso",
    review: "Para revisar",
    sent: "Esperando al cliente",
    changes: "Pidió cambios",
    approved: "Aprobado",
    archived: "Historial",
};

/** Los que exigen una acción nuestra — el filtro por defecto de la pantalla Trabajo. */
export const WORK_STATUS_NEEDS_ACTION: WorkStatus[] = ["review", "changes"];


/** URL absoluta de un archivo servido por el backend ("/static/..." → backend). Las URLs
 *  externas (Fal, etc.) pasan igual. Sin esto el navegador busca "/static/..." en el
 *  frontend (otro puerto) y no lo encuentra. */
export function backendUrl(path: string): string {
    return path.startsWith("/") ? `${API_BASE}${path}` : path;
}

/**
 * Corre un paso largo como trabajo de fondo (backend/services/jobs.py) y espera el resultado.
 * En producción Cloudflare corta los pedidos de más de ~100 s: así cada pedido dura un instante.
 */
async function runBackendJob<T>(kind: string, body: unknown, what: string, maxMinutes = 30): Promise<T> {
    const res = await fetch(`${API_BASE}/api/jobs/${kind}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "" }));
        throw new Error((typeof err.detail === "string" ? err.detail : "") || `${what} (${res.status})`);
    }
    const { job_id } = await res.json();
    return waitBackendJob<T>(job_id, what, maxMinutes);
}

/** Espera un trabajo de fondo ya iniciado (p. ej. un endpoint con `?async=1` que devolvió job_id). */
export async function waitBackendJob<T>(job_id: string, what: string, maxMinutes = 30): Promise<T> {
    const until = Date.now() + maxMinutes * 60_000;
    while (Date.now() < until) {
        await new Promise((r) => setTimeout(r, 1500));
        const st = await fetch(`${API_BASE}/api/jobs/${job_id}`);
        if (!st.ok) throw new Error(`${what}: se perdió el trabajo (${st.status})`);
        const j = await st.json();
        if (j.status === "done") return j.result as T;
        if (j.status === "error") {
            const e = new Error(j.error || what) as Error & { conflict?: boolean };
            e.conflict = j.code === 409;
            throw e;
        }
    }
    throw new Error(`${what}: tardó más de ${maxMinutes} minutos`);
}

// ══════════════════════════════════════════════════════════════
//  Brand Types & API
// ══════════════════════════════════════════════════════════════

export interface Avatar {
    id: string;
    name: string;
    description?: string;
    filename: string;
    imageUrl: string;
    talkingPhotoId: string | null;
    heygenStatus: "pending" | "ready" | "failed" | "skipped";
    heygenError?: string;
}

export interface VoicePreset {
    id: string;
    name: string;
    source?: "designed" | "cloned" | "system";
}

export type ProductType = "physical" | "digital" | "course" | "service" | "subscription" | "";

export interface Product {
    id: string;
    name: string;
    description?: string;
    filename: string;
    imageUrl: string;
    images?: Array<{ filename: string; imageUrl: string; label?: string }>;
    type?: ProductType;
    price?: string;
    url?: string;
    category?: string;
}

export interface ClothingItem {
    id: string;
    name: string;
    description?: string;
    tags?: string[];
    filename: string;
    imageUrl: string;
    /** Fotos adicionales (típicamente back + detail). Max 2 extras + 1 principal = 3 total.
     *  Las usa Ecommerce Pack para entender el producto desde múltiples ángulos. */
    images?: Array<{ filename: string; imageUrl: string; label?: string }>;
}

export interface BackgroundItem {
    id: string;
    name: string;
    description?: string;
    tags?: string[];
    filename: string;
    imageUrl: string;
    /** Tablero al que pertenece (ej. uno importado de Pinterest) y de dónde vino. */
    board?: string;
    source?: string;
}

export interface MoodboardItem {
    id: string;
    name: string;
    description?: string;
    filename: string;
    imageUrl: string;
    /** Tablero al que pertenece (ej. uno importado de Pinterest) y de dónde vino. */
    board?: string;
    source?: string;
}

/** Per-brand lighting / color-grade reference. Applied as a relight transfer onto an input image. */
export interface LookFeelItem {
    id: string;
    name: string;
    description?: string;
    filename: string;
    imageUrl: string;
    /** Tablero al que pertenece (ej. uno importado de Pinterest) y de dónde vino. */
    board?: string;
    source?: string;
}

/** A single brand logo variant — brands typically have isotipo + logotipo + dark/light versions. */
export interface LogoItem {
    id: string;
    name: string;
    description?: string;
    filename: string;
    imageUrl: string;
}

export interface BrandFonts {
    headline?: string;
    body?: string;
    accent?: string;
}

export interface BrandDNA {
    colors?: Array<{ name: string; hex: string; usage: string }>;
    tone?: string[];
    audience?: string;
    keywords?: string[];
    personality?: string;
    competitors?: string[];
    unique_value?: string;
    forbidden_words?: string[];
}

export interface DesignSystem {
    photoStyle?: string;
    composition?: string;
    colorTreatment?: string;
    lighting?: string;
    visualDos?: string[];
    visualDonts?: string[];
    references?: string;
    casting?: string;
    preferred_locations?: string[];
    product_presentation?: string;
    motion_rules?: string;
}

export type BusinessModel = "ecommerce" | "saas" | "academy" | "service" | "subscription" | "marketplace" | "d2c" | "agency" | "";

export interface BrandBusiness {
    model?: BusinessModel;
    description?: string;
    value_prop?: string;
    target_market?: string;
    revenue_streams?: string[];
}

export type BrandSourceType = "url" | "pdf" | "text" | "instagram" | "tiktok" | "reviews" | "audio_transcript";

export interface BrandSource {
    id: string;
    type: BrandSourceType;
    label?: string;
    url?: string;
    content?: string;
    addedAt?: string;
}

export interface BrandCompetitor {
    name: string;
    url?: string;
    notes?: string;
}

/** `exploracion` es el id guardado de «Aplicaciones» (2026-11-03): en pantalla no se dice «exploración». */
export type WorkLinkKind = "piezas" | "exploracion" | "manual" | "design-system" | "referencias" | "otro";
export interface WorkLink { id?: string; title: string; kind: WorkLinkKind; url: string; client: boolean }

export type WorkType = "proyectos" | "plan";
export interface LearnedRule { text: string; kind?: string | null; createdAt?: string }
export interface BrandStrategy {
    claim?: string; hashtag?: string; destination?: string; enemy?: string;
    angles?: { name: string; purpose?: string; examples?: string[] }[];
    /** `when`: "2026-11" (un mes) o texto libre. */
    calendar?: { when: string; what: string; angle?: string }[];
    neverAutomate?: string[]; source?: string; updatedAt?: string;
}
export interface Brand {
    id: string;
    name: string;
    isSandbox?: boolean;
    brandContext: string;
    avatars: Avatar[];
    voicePresets: VoicePreset[];
    products?: Product[];
    clothing?: ClothingItem[];
    backgrounds?: BackgroundItem[];
    poses?: PoseItem[];
    /** Referencias de planos / cámara (studio-v2 §7). */
    shotRefs?: PoseItem[];
    /** Páginas del manual de marca y referencias de carrusel (llegan desde un PDF por la Bandeja). */
    manualPages?: MoodboardItem[];
    carouselRefs?: MoodboardItem[];
    /** Agente de marca: bloques que propuso y todavía nadie revisó. */
    agent?: { blocks?: Record<string, string>; lastRun?: string; sources?: { web?: string | null; instagram?: string | null } };
    moodboards?: MoodboardItem[];
    lookAndFeel?: LookFeelItem[];
    /** Legacy single-logo (kept for backwards compat). New uploads go to `logos`. */
    logo?: { filename: string; imageUrl: string };
    /** Multi-logo array — isotipo, logotipo, dark/light variants, etc. */
    logos?: LogoItem[];
    /** Design System de la marca en Claude Design (studio-v2 M.5): carruseles, posts y webs se diseñan con él. */
    designSystemUrl?: string;
    /** Archivos de trabajo (studio-v2 M.10): design system, aplicaciones, piezas… El cliente recibe sólo los `client`. */
    workLinks?: WorkLink[];
    /** Estrategia (change brand-strategy): de acá salen los ángulos y el calendario del plan. */
    strategy?: BrandStrategy;
    /** Lo que la marca corrigió tres veces, aprobado por el equipo (brand-integrations 4.3). */
    learnedRules?: LearnedRule[];
    /** Qué le compra a Coevo: encargos (proyectos) o el sistema mensual de Coevo Studio (plan). Sin dato = proyectos. */
    workType?: WorkType;
    /** Qué es para Coevo: cliente, una marca nuestra o un prospecto (agrupa el selector y el Inicio). Sin dato = cliente. */
    relation?: BrandRelation;
    fonts?: BrandFonts;
    dna?: BrandDNA;
    designSystem?: DesignSystem;
    business?: BrandBusiness;
    brandSources?: BrandSource[];
    competitors?: BrandCompetitor[];
    customerReviews?: string[];
}

export interface ChatScriptScene {
    id?: string;
    title?: string;
    script: string;
    image_prompt?: string;
    sceneType?: "talking" | "creative";
}
export interface ChatScriptsResult {
    reply: string;
    scenes: ChatScriptScene[];
}

export interface ChatImage {
    /** base64 string OR a full data: URL — backend accepts both. */
    data: string;
    mime?: string;
}

export interface ChatPromptCandidate {
    title: string;
    prompt: string;
    why?: string | null;
}
export interface ChatPromptsResult {
    reply: string;
    prompts: ChatPromptCandidate[];
}

export interface ChatMessage {
    role: "user" | "assistant";
    content: string;
    /** Optional image attachments (vision context for Gemini). */
    images?: ChatImage[];
    /** Optional structured payload — used for special bubbles like IG replication or scripts. */
    meta?:
        | { kind: "ig_replicate"; result: InstagramReplicationResult }
        | { kind: "script"; scenes: ChatScriptScene[] }
        | { kind: "prompts"; prompts: ChatPromptCandidate[]; userImages?: ChatImage[] };
}

/**
 * Prompt brainstormer for the Copiloto panel inside the Lab. Returns 1-3 candidates
 * (model-agnostic English prompts) + a Spanish reply. The Lab adapts each candidate
 * to text-to-image or image-to-image based on the refs you carry over.
 */
export async function chatPrompts(brandId: string, messages: ChatMessage[]): Promise<ChatPromptsResult> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/chat-prompts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            messages: messages.map((m) => ({ role: m.role, content: m.content, images: m.images || [] })),
        }),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || `Chat prompts failed (${res.status})`);
    }
    return res.json();
}

/**
 * Conversational UGC scriptwriter. Sends the chat conversation; the model writes (or
 * iterates) a UGC script with brand context. Returns a short reply + the structured scenes.
 */
export async function chatScripts(brandId: string, messages: ChatMessage[]): Promise<ChatScriptsResult> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/chat-scripts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: messages.map((m) => ({ role: m.role, content: m.content })) }),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || `Chat scripts failed (${res.status})`);
    }
    return res.json();
}

// ══════════════════════════════════════════════════════════════
//  Voice Lab — STT (browser) → Gemini → ElevenLabs → audio reply
// ══════════════════════════════════════════════════════════════

export interface VoiceTurnMessage {
    role: "user" | "assistant";
    content: string;
}

export interface VoiceTurnResult {
    reply: string;
    /** Relative URL (e.g. /static/voice-lab/abc.mp3) — prepend API_BASE to play. */
    audioUrl: string;
}

/**
 * One round-trip of the Voice Lab conversation. The browser transcribes audio (Web
 * Speech API) and appends the user message; we return the assistant's short reply
 * plus a synthesized MP3 URL for autoplay.
 */
export async function voiceTurn(payload: {
    brandId: string | null;
    voiceId?: string | null;
    messages: VoiceTurnMessage[];
}): Promise<VoiceTurnResult> {
    const res = await fetch(`${API_BASE}/api/voice/turn`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            brandId: payload.brandId || null,
            voiceId: payload.voiceId || null,
            messages: payload.messages.map((m) => ({ role: m.role, content: m.content })),
        }),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || `Voice turn failed (${res.status})`);
    }
    return res.json();
}

export function voiceLabAudioUrl(relativeUrl: string): string {
    if (relativeUrl.startsWith("http")) return relativeUrl;
    return `${API_BASE}${relativeUrl}`;
}

// ══════════════════════════════════════════════════════════════
//  Agent — natural language brief → tool + config
// ══════════════════════════════════════════════════════════════

export interface AgentResolveResult {
    tool: string;
    reasoning?: string;
    config: Record<string, unknown>;
    warnings?: string[];
}

export async function resolveAgentBrief(
    brandId: string,
    brief: string,
    /** Optional prior resolved state — when present, the agent treats `brief` as a delta on top. */
    previous?: { tool: string; config: Record<string, unknown> } | null,
): Promise<AgentResolveResult> {
    const res = await fetch(`${API_BASE}/api/agent/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            brandId,
            brief,
            previousConfig: previous?.config,
            previousTool: previous?.tool,
        }),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Agent request failed" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || `Agent error (${res.status})`);
    }
    return res.json();
}

export async function sendChatMessage(
    brandId: string,
    messages: ChatMessage[],
): Promise<string> {
    // Strip non-server fields (meta) before sending and include images so Gemini Vision sees them.
    const wire = messages.map((m) => ({ role: m.role, content: m.content, images: m.images || [] }));
    const res = await fetch(`${API_BASE}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brandId, messages: wire }),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Chat request failed" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || "Chat request failed");
    }
    const data = await res.json();
    return data.reply;
}

export async function fetchBrands(): Promise<Brand[]> {
    const res = await fetch(`${API_BASE}/api/brands`);
    if (!res.ok) throw new Error("Failed to fetch brands");
    const data = await res.json();
    return data.brands;
}

// ══════════════════════════════════════════════════════════════
//  Campaigns — contenedor por marca (ver docs/campaigns.md)
// ══════════════════════════════════════════════════════════════

export interface CampaignPiece {
    id: string;
    url: string;
    type: "image" | "video";
    aspectRatio: string;
    /** En las generadas, el prompt. En las subidas, el nombre del archivo original. */
    prompt: string;
    /** Nombre legible de la toma del plan ("Detalle de textura"). Solo en las que
     *  se generaron desde un plan — las viejas y las subidas no lo tienen. */
    label?: string;
    status: "done" | "failed";
    /** "upload" = la trajimos de afuera, no la generó Coevo (y no costó nada acá). */
    source?: "upload";
    /**
     * Versiones anteriores, de la más vieja a la más nueva. Regenerar EMPUJA la url actual
     * acá en vez de pisarla — es lo que hace que el flujo tolere que la IA no acierte al
     * primer intento. Se puede volver a cualquiera.
     */
    history?: string[];
    /** Lo que dijo el equipo en el lienzo (modulos C.5): aprobada o rechazada con motivo de moda. */
    verdict?: "ok" | "no" | null;
    rejectReason?: string | null;
    /** La entrega a la que fue, si ya se mandó. */
    deliveryId?: string;
}

/** Input PROPIO de una campaña: una prenda, modelo o referencia subida ahí y no
 *  al Brand Kit. Existe por dos razones:
 *  1. No todo lo que entra a una campaña merece ser asset permanente de la marca.
 *  2. Guardar solo IDs del Brand Kit rompe el historial — si alguien borra esa
 *     prenda, la campaña vieja queda apuntando a nada. Con el archivo copiado en
 *     la campaña, siempre se puede ver con qué se generó. */
export interface CampaignInput {
    id: string;
    url: string;
    type: "clothing" | "avatar" | "product" | "background" | "pose" | "moodboard" | "lookfeel" | "reference" | "plano";
    name: string;
    filename: string;
    uploadedAt: string;
    /** Tablero al que pertenece (ej. uno importado de Pinterest) y de dónde vino. */
    board?: string;
    source?: string;
}

export interface Campaign {
    id: string;
    brandId: string;
    name: string;
    brief: string;
    productIds: string[];
    moodboardId: string | null;
    poseId: string | null;
    avatarId: string | null;
    clothingIds: string[];
    backgroundId: string | null;
    lookFeelId: string | null;
    /** Preset de iluminación del sistema (ver `/api/system/lighting`). */
    lightingId?: string | null;
    /** Tablero de Pinterest usado entero como moodboard (modulos C.3). */
    moodBoard?: string | null;
    shotPlan: "ai" | "manual";
    customShots: string[];
    variationsPerShot: number;
    aspectRatios: string[];
    resolution: string;
    status: "draft" | "generating" | "review" | "approved";
    generationIds: string[];
    pieces: CampaignPiece[];
    /** Inputs subidos a ESTA campaña (no al Brand Kit). Ver CampaignInput. */
    inputs?: CampaignInput[];
    /** Costo real de los modelos. Las piezas de campaña no pasan por `saveGeneration`,
     *  así que la campaña lleva su propio registro. Ver lib/costLedger.ts. */
    cost?: CostSummary;
    /** Quién lo pidió: nosotros o el cliente desde su portal. */
    source?: "agency" | "portal";
    /** Los dos links fijos de la campaña: su página (cuelga de Estrategia Creativa) y su página en Aplicaciones. */
    links?: { pagina?: string; aplicaciones?: string };
    requestedBy?: string | null;
    createdAt: string;
    updatedAt: string;
}

export async function listCampaigns(brandId: string): Promise<Campaign[]> {
    const res = await fetch(`${API_BASE}/api/campaigns?brandId=${encodeURIComponent(brandId)}`);
    if (!res.ok) return [];
    const data = await res.json();
    return (data.campaigns || []) as Campaign[];
}

export async function createCampaign(payload: {
    brandId: string;
    name?: string;
    brief?: string;
    productIds?: string[];
    moodboardId?: string | null;
    poseId?: string | null;
    avatarId?: string | null;
    clothingIds?: string[];
    backgroundId?: string | null;
    lookFeelId?: string | null;
    /** Preset de iluminación del sistema (ver `/api/system/lighting`). */
    lightingId?: string | null;
    moodBoard?: string | null;
    shotPlan?: "ai" | "manual";
    customShots?: string[];
    variationsPerShot?: number;
    aspectRatios?: string[];
    resolution?: string;
}): Promise<Campaign> {
    const res = await fetch(`${API_BASE}/api/campaigns`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : "") || "No se pudo crear la campaña");
    }
    return res.json();
}

export async function getCampaign(id: string): Promise<Campaign> {
    const res = await fetch(`${API_BASE}/api/campaigns/${id}`);
    if (!res.ok) throw new Error("Campaña no encontrada");
    return res.json();
}

export async function updateCampaign(id: string, patch: Partial<Campaign>): Promise<Campaign> {
    const res = await fetch(`${API_BASE}/api/campaigns/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "" }));
        throw new Error((typeof err.detail === "string" && err.detail) || "No se pudo actualizar la campaña");
    }
    return res.json();
}

/**
 * Sube material propio a un pedido — video o imagen hecha FUERA de Coevo Studio.
 * La app no tiene que obligar a que todo pase por sus generadores: si un video sale más
 * barato en otro lado, tiene que poder vivir igual en el pedido.
 * Las piezas subidas van marcadas `source: "upload"` y no suman al costo.
 */
/** Sube INPUTS a una campaña (prendas, modelos, refs) sin tocarlos el Brand Kit.
 *  Distinto de `uploadCampaignPieces`, que sube entregables. */
export async function uploadCampaignInputs(
    campaignId: string,
    files: File[],
    type: CampaignInput["type"] = "reference",
): Promise<CampaignInput[]> {
    const form = new FormData();
    for (const f of files) form.append("files", f);
    form.append("type", type);
    const res = await fetch(`${API_BASE}/api/campaigns/${campaignId}/inputs`, { method: "POST", body: form });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "No se pudo subir" }));
        throw new Error(typeof err.detail === "string" ? err.detail : "No se pudo subir");
    }
    const data = await res.json();
    return (data.inputs || []) as CampaignInput[];
}

/** Saca un input propio de la campaña y borra su archivo. */
export async function deleteCampaignInput(campaignId: string, inputId: string): Promise<void> {
    const res = await fetch(`${API_BASE}/api/campaigns/${campaignId}/inputs/${inputId}`, { method: "DELETE" });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "No se pudo borrar" }));
        throw new Error(typeof err.detail === "string" ? err.detail : "No se pudo borrar");
    }
}

export async function uploadCampaignPieces(campaignId: string, files: File[]): Promise<Campaign> {
    const form = new FormData();
    for (const f of files) form.append("files", f);
    const res = await fetch(`${API_BASE}/api/campaigns/${campaignId}/uploads`, { method: "POST", body: form });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "No se pudo subir" }));
        throw new Error(typeof err.detail === "string" ? err.detail : "No se pudo subir");
    }
    const data = await res.json();
    return data.campaign as Campaign;
}

export async function deleteCampaign(id: string): Promise<void> {
    const res = await fetch(`${API_BASE}/api/campaigns/${id}`, { method: "DELETE" });
    if (!res.ok) throw new Error("No se pudo borrar la campaña");
}

export async function createBrand(name: string): Promise<Brand> {
    const res = await fetch(`${API_BASE}/api/brands`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || `Failed to create brand (${res.status})`);
    }
    return res.json();
}

export async function deleteBrand(brandId: string): Promise<void> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}`, {
        method: "DELETE",
    });
    if (!res.ok) throw new Error("Failed to delete brand");
}

export interface UpdateBrandPayload {
    name?: string;
    brandContext?: string;
    fonts?: BrandFonts;
    dna?: BrandDNA;
    designSystem?: DesignSystem;
    business?: BrandBusiness;
    brandSources?: BrandSource[];
    competitors?: BrandCompetitor[];
    customerReviews?: string[];
    /** Link al Design System de Claude Design de la marca; "" lo saca. */
    designSystemUrl?: string;
    /** La lista entera de archivos de trabajo; reemplaza a la anterior. */
    workLinks?: WorkLink[];
    /** Estrategia entera; {} la saca. */
    strategy?: BrandStrategy | Record<string, never>;
    /** La lista entera de reglas aprendidas; reemplaza a la anterior. */
    learnedRules?: LearnedRule[];
    workType?: WorkType;
    relation?: BrandRelation;
}

export type BrandRelation = "cliente" | "nuestra" | "prospecto";
/** Los grupos del selector y del Inicio, en este orden. */
export const RELATIONS: { id: BrandRelation; label: string; one: string }[] = [
    { id: "cliente", label: "Clientes", one: "Cliente" }, { id: "nuestra", label: "Nuestras", one: "Nuestra" },
    { id: "prospecto", label: "Prospectos", one: "Prospecto" },
];

export async function updateBrand(brandId: string, updates: UpdateBrandPayload): Promise<Brand> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || `Failed to update brand (${res.status})`);
    }
    return res.json();
}

// ══════════════════════════════════════════════════════════════
//  Brand Guidance (URL + PDF)
// ══════════════════════════════════════════════════════════════

export async function addGuidanceFromUrl(brandId: string, url: string): Promise<{ added_chars: number; brand: Brand }> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/guidance/url`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Failed to fetch URL" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || "Failed to fetch URL");
    }
    return res.json();
}

export async function addGuidanceFromPdf(brandId: string, file: File): Promise<{ added_chars: number; pages: number; brand: Brand }> {
    const formData = new FormData();
    formData.append("file", file);
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/guidance/pdf`, {
        method: "POST",
        body: formData,
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Failed to parse PDF" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || "Failed to parse PDF");
    }
    return res.json();
}

// ══════════════════════════════════════════════════════════════
//  Brand DNA
// ══════════════════════════════════════════════════════════════

export async function generateBrandDNA(brandId: string): Promise<{ dna: BrandDNA; fonts?: BrandFonts; business?: BrandBusiness; brand: Brand }> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/generate-dna`, { method: "POST" });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Failed to generate DNA" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || "Failed to generate Brand DNA");
    }
    return res.json();
}

export async function extractDesignSystem(brandId: string): Promise<{ designSystem: DesignSystem; brand: Brand }> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/extract-design-system`, { method: "POST" });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "No se pudo extraer el design system" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || "No se pudo extraer el design system");
    }
    return res.json();
}

export interface ExtractAllResult {
    dna?: BrandDNA;
    designSystem?: DesignSystem;
    business?: BrandBusiness;
    fonts?: BrandFonts;
    errors?: Array<{ step: string; detail: string }>;
    brand?: Brand;
}

export async function extractEverything(brandId: string): Promise<ExtractAllResult> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/extract-all`, { method: "POST" });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Extract-all failed" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || "Extract-all failed");
    }
    return res.json();
}

export async function updateDesignSystem(brandId: string, designSystem: DesignSystem): Promise<Brand> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ designSystem }),
    });
    if (!res.ok) {
        throw new Error("No se pudo guardar el design system");
    }
    return res.json();
}

// ══════════════════════════════════════════════════════════════
//  Copy Generation
// ══════════════════════════════════════════════════════════════

export interface GenerateCopyRequest {
    productName?: string;
    tone?: "engaging" | "professional" | "casual" | "funny";
    platform?: "tiktok" | "instagram" | "youtube";
    language?: "es" | "en";
    additionalNotes?: string;
    count?: number;
    narrativeMode?: boolean;
}

export interface GenerateCopyResult {
    scripts: string[];
    model: string;
    brief?: string;
}

export async function generateCopy(brandId: string, req: GenerateCopyRequest): Promise<GenerateCopyResult> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/generate-copy`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || `Copy generation failed (${res.status})`);
    }
    return res.json();
}

// ══════════════════════════════════════════════════════════════
//  Client Review Links
// ══════════════════════════════════════════════════════════════

export interface ReviewClip { id: string; label: string; url: string; type: "video" | "image" }
export interface ReviewData {
    token: string;
    generationId: string;
    brandId?: string | null;
    title?: string;
    outputUrl?: string | null;
    clips: ReviewClip[];
    feedback: Record<string, { status: string; comment: string; updatedAt: string }>;
    createdAt: string;
}

export async function createReview(generationId: string): Promise<ReviewData> {
    const res = await fetch(`${API_BASE}/api/reviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ generationId }),
    });
    if (!res.ok) throw new Error(`No se pudo crear el link de review (${res.status})`);
    return res.json();
}

// ── Client Portal ──────────────────────────────────────────
export interface PortalItem {
    generationId: string;
    token: string;
    title?: string;
    type?: string;
    thumbnailUrl?: string | null;
    createdAt: string;
    summary: { total: number; approved: number; changes: number };
}
export interface PortalData {
    brandName?: string;
    /** Logo de la marca, si tiene alguno cargado. */
    logoUrl?: string | null;
    /** Color de la paleta de la marca usable como acento (ni negro ni blanco puro). */
    accent?: string | null;
    items: PortalItem[];
}

export async function ensureBrandPortal(brandId: string): Promise<{ token: string }> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/portal`, { method: "POST" });
    if (!res.ok) throw new Error(`No se pudo crear el portal (${res.status})`);
    return res.json();
}

export async function getPortal(token: string): Promise<PortalData> {
    const res = await fetch(`${API_BASE}/api/portal/${encodeURIComponent(token)}`);
    if (!res.ok) throw new Error(`Portal no encontrado (${res.status})`);
    return res.json();
}

export async function setGenerationPublished(generationId: string, published: boolean): Promise<{ ok: boolean; published: boolean }> {
    const res = await fetch(`${API_BASE}/api/generations/${encodeURIComponent(generationId)}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ published }),
    });
    if (!res.ok) throw new Error(`No se pudo publicar (${res.status})`);
    return res.json();
}

/**
 * Feedback loop — devoluciones del cliente → reglas de dirección de arte.
 * Ver backend/services/feedback_loop.py. `proposeArtDirectionRules` NO escribe nada;
 * escribir es `applyArtDirectionRule`, y lo dispara el usuario.
 */
export interface ArtRuleProposal {
    field: string;
    rule: string;
    evidence: string[];
    reasoning: string;
}

export interface FeedbackInsight {
    proposals: ArtRuleProposal[];
    feedbackCount: number;
    /** Por qué no hay propuestas, cuando no las hay. */
    skipped: string | null;
}

export async function proposeArtDirectionRules(brandId: string): Promise<FeedbackInsight> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/feedback-insight`, { method: "POST" });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Error" }));
        throw new Error(typeof err.detail === "string" ? err.detail : "No se pudo analizar el feedback");
    }
    return res.json();
}

export async function applyArtDirectionRule(brandId: string, field: string, rule: string): Promise<{ brand: Brand }> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/art-direction/apply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ field, rule }),
    });
    if (!res.ok) throw new Error("No se pudo aplicar la regla");
    return res.json();
}

/**
 * Portal del cliente — el eje es el PLAN acordado, no un buzón de pedidos.
 *
 * El trabajo nace de un briefing (reunión, scope, presupuesto), no de un cliente
 * escribiendo en una caja. Por eso lo que el cliente escribe es una NOTA — input para la
 * próxima conversación — y convertirla en campaña es una decisión nuestra.
 */
export interface PortalPlanPiece {
    id: string;
    url: string;
    type: "image" | "video";
    label: string;
    /** "upload" = la trajo alguien de afuera, no la generó Coevo. */
    source?: string | null;
}

export interface PortalPlanItem {
    id: string;
    name: string;
    brief: string;
    /** Estado en lenguaje de cliente: Recibido · En producción · Listo para vos · Aprobado */
    state: string;
    /** Total de material de la campaña: piezas + entregas revisables. */
    pieceCount: number;
    /** Material de la campaña: generado adentro o subido. */
    pieces: PortalPlanPiece[];
    /** Entregas publicadas que cuelgan de esta campaña, cada una con su review. */
    items: PortalItem[];
    createdAt: string;
}

export interface PortalNote {
    id: string;
    text: string;
    by: string | null;
    createdAt: string;
    resolvedAt: string | null;
}

export async function fetchPortalPlan(token: string): Promise<{ campaigns: PortalPlanItem[]; notes: PortalNote[] }> {
    const res = await fetch(`${API_BASE}/api/portal/${token}/plan`);
    if (!res.ok) return { campaigns: [], notes: [] };
    return res.json();
}

/** El cliente sube material propio a una campaña desde su portal. */
export async function uploadPortalPieces(token: string, campaignId: string, files: File[]): Promise<void> {
    const form = new FormData();
    for (const f of files) form.append("files", f);
    const res = await fetch(`${API_BASE}/api/portal/${token}/campaigns/${campaignId}/uploads`, { method: "POST", body: form });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "No se pudo subir" }));
        throw new Error(typeof err.detail === "string" ? err.detail : "No se pudo subir");
    }
}

/** Del lado nuestro: las notas del cliente, para el próximo briefing. */
export async function listBrandNotes(brandId: string): Promise<PortalNote[]> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/portal/notes`);
    if (!res.ok) return [];
    const data = await res.json();
    return data.notes || [];
}

export async function resolveBrandNote(brandId: string, noteId: string): Promise<void> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/portal/notes/${noteId}/resolve`, { method: "POST" });
    if (!res.ok) throw new Error("No se pudo marcar la nota");
}

/**
 * Accesos al portal — un link por PERSONA, no uno por marca.
 * Mismo link mágico de siempre (cero auth) pero con nombre: sabés quién pidió qué y podés
 * revocarle a uno sin romperle el link al resto.
 */
export interface PortalLink {
    token: string;
    name: string;
    email: string | null;
    createdAt: string;
    revokedAt: string | null;
}

export async function listPortalLinks(brandId: string): Promise<{ links: PortalLink[]; legacyToken: string | null }> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/portal/links`);
    if (!res.ok) return { links: [], legacyToken: null };
    return res.json();
}

export async function createPortalLink(brandId: string, name: string, email?: string): Promise<PortalLink> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/portal/links`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email }),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Error" }));
        throw new Error(typeof err.detail === "string" ? err.detail : "No se pudo crear el link");
    }
    return res.json();
}

export async function revokePortalLink(brandId: string, token: string): Promise<void> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/portal/links/${token}`, { method: "DELETE" });
    if (!res.ok) throw new Error("No se pudo revocar");
}

/** Cuánto espera una acción NUESTRA — alimenta el badge de Trabajo en el sidebar. */
export async function fetchInboxCount(brandId?: string): Promise<{ notes: number; pieces: number; total: number }> {
    const url = brandId ? `${API_BASE}/api/inbox/count?brandId=${encodeURIComponent(brandId)}` : `${API_BASE}/api/inbox/count`;
    const res = await fetch(url);
    if (!res.ok) return { notes: 0, pieces: 0, total: 0 };
    return res.json();
}

export async function listReviews(): Promise<ReviewData[]> {
    const res = await fetch(`${API_BASE}/api/reviews`);
    if (!res.ok) return [];
    const data = await res.json();
    return data.reviews || [];
}

export async function getReview(token: string): Promise<ReviewData> {
    const res = await fetch(`${API_BASE}/api/reviews/${encodeURIComponent(token)}`);
    if (!res.ok) throw new Error(`Review no encontrada (${res.status})`);
    return res.json();
}

export async function submitReviewFeedback(token: string, clipId: string, status: string, comment: string): Promise<{ ok: boolean }> {
    const res = await fetch(`${API_BASE}/api/reviews/${encodeURIComponent(token)}/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clipId, status, comment }),
    });
    if (!res.ok) throw new Error(`No se pudo guardar el feedback (${res.status})`);
    return res.json();
}

export async function getGenerationReview(generationId: string): Promise<ReviewData | null> {
    const res = await fetch(`${API_BASE}/api/generations/${encodeURIComponent(generationId)}/review`);
    if (!res.ok) return null;
    const data = await res.json();
    return data && data.token ? data : null;
}

/**
 * Transcribe a recorded voice note to text (Gemini multimodal audio, backend).
 * Used by the chat mic button.
 */
export async function transcribeAudio(blob: Blob, language = "es"): Promise<{ text: string }> {
    const fd = new FormData();
    fd.append("audio", blob, "voice-note.webm");
    fd.append("language", language);
    const res = await fetch(`${API_BASE}/api/stt/transcribe`, { method: "POST", body: fd });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || `Transcription failed (${res.status})`);
    }
    return res.json();
}

/**
 * Rewrite ONE scene of a UGC script. Sends the full script (all scenes) as context so the
 * regenerated scene stays coherent with the rest. Returns the new script + image_prompt.
 */
export async function regenerateScene(brandId: string, req: {
    scenes: Array<Record<string, unknown>>;
    targetIndex: number;
    language?: string;
    videoObjective?: string;
    productName?: string;
}): Promise<{ script: string; image_prompt: string }> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/regenerate-scene`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || `Scene regeneration failed (${res.status})`);
    }
    return res.json();
}

// ══════════════════════════════════════════════════════════════
//  Avatar API
// ══════════════════════════════════════════════════════════════

export async function uploadAvatar(
    brandId: string,
    name: string,
    imageFile: File,
    uploadToHeygen = true,
    description = "",
): Promise<Avatar> {
    const formData = new FormData();
    formData.append("name", name);
    formData.append("description", description);
    formData.append("image", imageFile);
    formData.append("upload_to_heygen", String(uploadToHeygen));

    const res = await fetch(`${API_BASE}/api/brands/${brandId}/avatars`, {
        method: "POST",
        body: formData,
    });

    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || `Failed to upload avatar (${res.status})`);
    }

    return res.json();
}

export async function deleteAvatar(brandId: string, avatarId: string): Promise<void> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/avatars/${avatarId}`, {
        method: "DELETE",
    });
    if (!res.ok) throw new Error("Failed to delete avatar");
}

export async function updateAvatar(
    brandId: string,
    avatarId: string,
    patch: { name?: string; description?: string },
): Promise<Avatar> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/avatars/${avatarId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((typeof err.detail === "string" ? err.detail : "") || "No se pudo actualizar el avatar");
    }
    return res.json();
}

export async function replaceAvatarImage(brandId: string, avatarId: string, image: File): Promise<{ id: string; imageUrl: string; filename: string; [k: string]: unknown }> {
    const formData = new FormData();
    formData.append("image", image);
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/avatars/${avatarId}/image`, {
        method: "PATCH",
        body: formData,
    });
    if (!res.ok) throw new Error("Failed to replace avatar image");
    return res.json();
}

/**
 * Get the full URL for an avatar image (prepends API_BASE to relative path).
 */
export function avatarImageUrl(relativeUrl: string): string {
    if (relativeUrl.startsWith("http")) return relativeUrl;
    return `${API_BASE}${relativeUrl}`;
}

// ══════════════════════════════════════════════════════════════
//  Product API
// ══════════════════════════════════════════════════════════════

export async function uploadProduct(
    brandId: string,
    name: string,
    imageFile: File,
    description = "",
    extras: { type?: ProductType; price?: string; url?: string; category?: string } = {},
): Promise<Product> {
    const formData = new FormData();
    formData.append("name", name);
    formData.append("description", description);
    formData.append("image", imageFile);
    if (extras.type) formData.append("type", extras.type);
    if (extras.price) formData.append("price", extras.price);
    if (extras.url) formData.append("url", extras.url);
    if (extras.category) formData.append("category", extras.category);

    const res = await fetch(`${API_BASE}/api/brands/${brandId}/products`, {
        method: "POST",
        body: formData,
    });

    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || `Failed to upload product (${res.status})`);
    }

    return res.json();
}

export async function updateProduct(
    brandId: string,
    productId: string,
    updates: { name?: string; description?: string; type?: ProductType; price?: string; url?: string; category?: string }
): Promise<Product> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/products/${productId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
    });
    if (!res.ok) throw new Error("Failed to update product");
    return res.json();
}

export async function addProductImage(brandId: string, productId: string, imageFile: File, label = ""): Promise<Product> {
    const formData = new FormData();
    formData.append("image", imageFile);
    formData.append("label", label);
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/products/${productId}/images`, {
        method: "POST",
        body: formData,
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || "Failed to add product image");
    }
    return res.json();
}

export async function deleteProduct(brandId: string, productId: string): Promise<void> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/products/${productId}`, {
        method: "DELETE",
    });
    if (!res.ok) throw new Error("Failed to delete product");
}

export function productImageUrl(relativeUrl: string): string {
    if (relativeUrl.startsWith("http")) return relativeUrl;
    return `${API_BASE}${relativeUrl}`;
}

// ══════════════════════════════════════════════════════════════
//  Clothing API
// ══════════════════════════════════════════════════════════════

export async function uploadClothing(
    brandId: string,
    name: string,
    imageFile: File,
    description = "",
    tags = "",
): Promise<ClothingItem> {
    const formData = new FormData();
    formData.append("name", name);
    formData.append("description", description);
    formData.append("tags", tags);
    formData.append("image", imageFile);

    const res = await fetch(`${API_BASE}/api/brands/${brandId}/clothing`, {
        method: "POST",
        body: formData,
    });

    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || `Failed to upload clothing (${res.status})`);
    }

    return res.json();
}

export async function updateClothing(
    brandId: string,
    itemId: string,
    patch: { name?: string; description?: string },
): Promise<ClothingItem> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/clothing/${itemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((typeof err.detail === "string" ? err.detail : "") || "No se pudo actualizar la prenda");
    }
    return res.json();
}

export async function deleteClothing(brandId: string, itemId: string): Promise<void> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/clothing/${itemId}`, {
        method: "DELETE",
    });
    if (!res.ok) throw new Error("Failed to delete clothing item");
}

/** Suma una foto extra a una prenda. Max 2 extras (3 total con la principal).
 *  El label típicamente es "Back" o "Detail" — se muestra en la UI y se le pasa al modelo. */
export async function addClothingImage(brandId: string, itemId: string, imageFile: File, label = ""): Promise<ClothingItem> {
    const formData = new FormData();
    formData.append("image", imageFile);
    formData.append("label", label);
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/clothing/${itemId}/images`, {
        method: "POST",
        body: formData,
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || "Failed to add clothing image");
    }
    return res.json();
}

/** Borra una foto extra por su índice en item.images[]. La principal no se afecta. */
export async function deleteClothingImage(brandId: string, itemId: string, imageIdx: number): Promise<ClothingItem> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/clothing/${itemId}/images/${imageIdx}`, {
        method: "DELETE",
    });
    if (!res.ok) throw new Error("Failed to delete clothing image");
    return res.json();
}

/** URL absoluta de un input propio de campaña (mismo patrón que clothingImageUrl). */
export function campaignInputUrl(relativeUrl: string): string {
    if (relativeUrl.startsWith("http") || relativeUrl.startsWith("blob:")) return relativeUrl;
    return `${API_BASE}${relativeUrl}`;
}

export function clothingImageUrl(relativeUrl: string): string {
    if (relativeUrl.startsWith("http")) return relativeUrl;
    return `${API_BASE}${relativeUrl}`;
}

// ══════════════════════════════════════════════════════════════
//  Backgrounds API
// ══════════════════════════════════════════════════════════════

export async function uploadBackground(
    brandId: string,
    name: string,
    imageFile: File,
    description = "",
    tags = "",
): Promise<BackgroundItem> {
    const formData = new FormData();
    formData.append("name", name);
    formData.append("description", description);
    formData.append("tags", tags);
    formData.append("image", imageFile);

    const res = await fetch(`${API_BASE}/api/brands/${brandId}/backgrounds`, {
        method: "POST",
        body: formData,
    });

    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || `Failed to upload background (${res.status})`);
    }

    return res.json();
}

export async function updateBackground(
    brandId: string,
    itemId: string,
    patch: { name?: string; description?: string },
): Promise<BackgroundItem> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/backgrounds/${itemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((typeof err.detail === "string" ? err.detail : "") || "No se pudo actualizar el fondo");
    }
    return res.json();
}

export async function deleteBackground(brandId: string, itemId: string): Promise<void> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/backgrounds/${itemId}`, {
        method: "DELETE",
    });
    if (!res.ok) throw new Error("Failed to delete background");
}

export function backgroundImageUrl(relativeUrl: string): string {
    if (relativeUrl.startsWith("http")) return relativeUrl;
    return `${API_BASE}${relativeUrl}`;
}

// ══════════════════════════════════════════════════════════════
//  Pose Library API — poses de referencia reutilizables por marca (Ecommerce Pack)
// ══════════════════════════════════════════════════════════════

export interface PoseItem {
    id: string;
    name: string;
    filename: string;
    imageUrl: string;
    board?: string;   // si vino de un tablero de Pinterest
    source?: string;
}

export async function uploadPose(brandId: string, name: string, imageFile: File): Promise<PoseItem> {
    const formData = new FormData();
    formData.append("name", name);
    formData.append("image", imageFile);
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/poses`, { method: "POST", body: formData });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : "") || `Failed to upload pose (${res.status})`);
    }
    return res.json();
}

export async function deletePose(brandId: string, itemId: string): Promise<void> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/poses/${itemId}`, { method: "DELETE" });
    if (!res.ok) throw new Error("Failed to delete pose");
}

/** Referencias de planos / cámara: encuadre, lente, movimiento (backend: /api/brands/:id/shotrefs). */
export async function uploadShotRef(brandId: string, name: string, imageFile: File): Promise<PoseItem> {
    const formData = new FormData();
    formData.append("name", name);
    formData.append("image", imageFile);
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/shotrefs`, { method: "POST", body: formData });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "" }));
        throw new Error((typeof err.detail === "string" ? err.detail : "") || `No se pudo subir el plano (${res.status})`);
    }
    return res.json();
}

async function uploadBrandRef(path: string, brandId: string, name: string, imageFile: File): Promise<MoodboardItem> {
    const formData = new FormData();
    formData.append("name", name);
    formData.append("image", imageFile);
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/${path}`, { method: "POST", body: formData });
    if (!res.ok) throw new Error(`No se pudo subir (${res.status})`);
    return res.json();
}
export const uploadManualPage = (brandId: string, name: string, f: File) => uploadBrandRef("manualpages", brandId, name, f);
export const uploadCarouselRef = (brandId: string, name: string, f: File) => uploadBrandRef("carouselrefs", brandId, name, f);
export async function deleteManualPage(brandId: string, itemId: string): Promise<void> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/manualpages/${itemId}`, { method: "DELETE" });
    if (!res.ok) throw new Error("No se pudo borrar la página");
}
export async function deleteCarouselRef(brandId: string, itemId: string): Promise<void> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/carouselrefs/${itemId}`, { method: "DELETE" });
    if (!res.ok) throw new Error("No se pudo borrar la referencia");
}
export async function deleteShotRef(brandId: string, itemId: string): Promise<void> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/shotrefs/${itemId}`, { method: "DELETE" });
    if (!res.ok) throw new Error("No se pudo borrar el plano");
}

export function poseImageUrl(relativeUrl: string): string {
    if (relativeUrl.startsWith("http")) return relativeUrl;
    return `${API_BASE}${relativeUrl}`;
}

/**
 * Segmenta el objeto que está en (x, y) y devuelve la URL de su máscara.
 * Es el "tocás el objeto y se selecciona solo" del editor de zona.
 *
 * `x`/`y` van en píxeles de la imagen ORIGINAL — si se muestra escalada, hay que
 * convertir antes de llamar.
 *
 * La máscara viene en escala de grises con el objeto en BLANCO; el canvas la
 * invierte al componer (GPT Image espera la zona editable transparente).
 */
export async function segmentAtPoint(imageUrl: string, x: number, y: number): Promise<string> {
    const res = await fetch(`${API_BASE}/api/segment/point`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageUrl, x: Math.round(x), y: Math.round(y) }),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "No se pudo seleccionar el objeto");
    }
    const data = await res.json();
    return data.maskUrl as string;
}

/** URL absoluta de un asset del SISTEMA (presets de iluminación y lo que venga). */
export function systemAssetUrl(relativeUrl: string): string {
    if (relativeUrl.startsWith("http")) return relativeUrl;
    return `${API_BASE}${relativeUrl}`;
}

// ══════════════════════════════════════════════════════════════
//  Moodboards API
// ══════════════════════════════════════════════════════════════

export async function uploadMoodboard(
    brandId: string,
    name: string,
    imageFile: File,
    description = "",
    board = "",
): Promise<MoodboardItem> {
    const formData = new FormData();
    formData.append("name", name);
    formData.append("description", description);
    formData.append("board", board);
    formData.append("image", imageFile);
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/moodboards`, {
        method: "POST",
        body: formData,
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Upload failed" }));
        throw new Error(err.detail || "Upload failed");
    }
    return res.json();
}

export async function deleteMoodboard(brandId: string, itemId: string): Promise<void> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/moodboards/${itemId}`, {
        method: "DELETE",
    });
    if (!res.ok) throw new Error("Failed to delete moodboard");
}

export function moodboardImageUrl(relativeUrl: string): string {
    if (relativeUrl.startsWith("http")) return relativeUrl;
    return `${API_BASE}${relativeUrl}`;
}

// ══════════════════════════════════════════════════════════════
//  Look & Feel API — per-brand lighting / color-grade references
// ══════════════════════════════════════════════════════════════

export async function uploadLookAndFeel(
    brandId: string,
    name: string,
    imageFile: File,
    description = "",
): Promise<LookFeelItem> {
    const formData = new FormData();
    formData.append("name", name);
    formData.append("description", description);
    formData.append("image", imageFile);
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/lookandfeel`, {
        method: "POST",
        body: formData,
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Upload failed" }));
        throw new Error(err.detail || "Upload failed");
    }
    return res.json();
}

export async function updateLookAndFeel(
    brandId: string,
    itemId: string,
    patch: { name?: string; description?: string },
): Promise<LookFeelItem> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/lookandfeel/${itemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((typeof err.detail === "string" ? err.detail : "") || "No se pudo actualizar");
    }
    return res.json();
}

export async function deleteLookAndFeel(brandId: string, itemId: string): Promise<void> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/lookandfeel/${itemId}`, {
        method: "DELETE",
    });
    if (!res.ok) throw new Error("Failed to delete look & feel");
}

/** Analyze a look & feel reference into a text color-grade recipe (cached server-side). */
export async function describeLookAndFeel(brandId: string, itemId: string): Promise<{ description: string }> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/lookandfeel/${itemId}/describe`, {
        method: "POST",
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((typeof err.detail === "string" ? err.detail : "") || "No se pudo analizar la referencia");
    }
    return res.json();
}

/** Analyze an ad-hoc (not saved) look & feel image into a color-grade recipe. */
export async function describeLookAndFeelUpload(file: File): Promise<{ description: string }> {
    const fd = new FormData();
    fd.append("image", file);
    const res = await fetch(`${API_BASE}/api/lookandfeel/describe-upload`, { method: "POST", body: fd });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((typeof err.detail === "string" ? err.detail : "") || "No se pudo analizar la referencia");
    }
    return res.json();
}

/** Consistencia inteligente: Gemini mira la imagen y decide solo qué bloquear
 *  (cara / producto / objeto / animal / logo / prenda) + las features que lo definen. */
export async function describeConsistencyUpload(file: File): Promise<{ kind: string; label: string; lock: string }> {
    const fd = new FormData();
    fd.append("image", file);
    const res = await fetch(`${API_BASE}/api/consistency/describe-upload`, { method: "POST", body: fd });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((typeof err.detail === "string" ? err.detail : "") || "No se pudo analizar la referencia");
    }
    return res.json();
}

/** Interpreta SOLO la luz/color/mood/materiales de una escena (para reconstrucción).
 *  Función dedicada → salida limpia, sin boilerplate del curador. */
export async function describeSceneLighting(imageUrl: string): Promise<{ description: string }> {
    const res = await fetch(`${API_BASE}/api/scene/describe`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageUrl }),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((typeof err.detail === "string" ? err.detail : "") || "No se pudo analizar la escena");
    }
    return res.json();
}

/** Traduce/afila una instrucción de edición (español/spanglish) → inglés conciso para
 *  Nano Banana. Fail-open en el backend: si Gemini falla, devuelve el texto original. */
export async function refineEditInstruction(text: string): Promise<{ refined: string }> {
    const res = await fetch(`${API_BASE}/api/edit/refine-instruction`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
    });
    if (!res.ok) return { refined: text }; // fail-open: no bloquees la edición
    return res.json();
}

export function lookAndFeelImageUrl(relativeUrl: string): string {
    if (relativeUrl.startsWith("http")) return relativeUrl;
    return `${API_BASE}${relativeUrl}`;
}

// ══════════════════════════════════════════════════════════════
//  Logos API — multi-logo per brand (isotipo, logotipo, variants)
// ══════════════════════════════════════════════════════════════

export async function uploadBrandLogo(
    brandId: string,
    name: string,
    imageFile: File,
): Promise<LogoItem> {
    const formData = new FormData();
    formData.append("name", name);
    formData.append("image", imageFile);
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/logos`, {
        method: "POST",
        body: formData,
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Upload failed" }));
        throw new Error(err.detail || "Upload failed");
    }
    return res.json();
}

export async function updateBrandLogo(
    brandId: string,
    logoId: string,
    patch: { name?: string; description?: string },
): Promise<LogoItem> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/logos/${logoId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((typeof err.detail === "string" ? err.detail : "") || "No se pudo actualizar el logo");
    }
    return res.json();
}

export async function deleteBrandLogo(brandId: string, logoId: string): Promise<void> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/logos/${logoId}`, {
        method: "DELETE",
    });
    if (!res.ok) throw new Error("Failed to delete logo");
}

export function brandLogoImageUrl(relativeUrl: string): string {
    if (relativeUrl.startsWith("http")) return relativeUrl;
    return `${API_BASE}${relativeUrl}`;
}

// ══════════════════════════════════════════════════════════════
//  Voice Presets API
// ══════════════════════════════════════════════════════════════

export async function addVoicePreset(
    brandId: string,
    name: string,
    voiceId: string,
): Promise<VoicePreset> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/voices`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, voice_id: voiceId }),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || `Failed to add voice (${res.status})`);
    }
    return res.json();
}

export async function deleteVoicePreset(brandId: string, voiceId: string): Promise<void> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/voices/${voiceId}`, {
        method: "DELETE",
    });
    if (!res.ok) throw new Error("Failed to delete voice");
}

// ── Voice Design (text-to-voice) + Cloning ─────────────────

export interface VoiceDesignPreview {
    generated_voice_id: string;
    audio_base_64: string;     // raw MP3 base64 (no data: prefix)
    media_type: string;        // e.g. "audio/mpeg"
    duration_secs?: number;
}

export async function createVoiceDesignPreviews(opts: {
    voiceDescription: string;
    text: string;
    loudness?: number;
    guidanceScale?: number;
    seed?: number;
}): Promise<VoiceDesignPreview[]> {
    const res = await fetch(`${API_BASE}/api/voices/design/previews`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            voice_description: opts.voiceDescription,
            text: opts.text,
            loudness: opts.loudness,
            guidance_scale: opts.guidanceScale,
            seed: opts.seed,
        }),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || `Failed to design voice (${res.status})`);
    }
    const data = await res.json();
    return data.previews || [];
}

export async function saveDesignedVoice(opts: {
    brandId: string;
    generatedVoiceId: string;
    name: string;
    voiceDescription: string;
}): Promise<VoicePreset> {
    const res = await fetch(`${API_BASE}/api/voices/design/save`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            brand_id: opts.brandId,
            generated_voice_id: opts.generatedVoiceId,
            name: opts.name,
            voice_description: opts.voiceDescription,
        }),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || `Failed to save voice (${res.status})`);
    }
    return res.json();
}

export async function cloneVoice(opts: {
    brandId: string;
    name: string;
    description?: string;
    files: File[];
}): Promise<VoicePreset> {
    const formData = new FormData();
    formData.append("brand_id", opts.brandId);
    formData.append("name", opts.name);
    if (opts.description) formData.append("description", opts.description);
    opts.files.forEach((f) => formData.append("files", f));
    const res = await fetch(`${API_BASE}/api/voices/clone`, {
        method: "POST",
        body: formData,
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || `Failed to clone voice (${res.status})`);
    }
    return res.json();
}

// ══════════════════════════════════════════════════════════════
//  Generations API
// ══════════════════════════════════════════════════════════════

export interface Generation {
    id: string;
    brandId: string | null;  // null for brand-agnostic Manual Lab runs
    /** Campaña de la que cuelga esta corrida, si salió de una. */
    campaignId?: string | null;
    toolId: string;
    title: string;
    type: "video" | "image" | "copy";
    status: string;
    thumbnailUrl?: string;
    outputUrl?: string;
    scenes?: Array<{ id: string; title: string; script?: string; imageUrl?: string; videoUrl?: string }>;
    metadata?: Record<string, unknown>;
    /** Costo REAL de los modelos que consumió esta corrida. Lo llena `costLedger`
     *  automáticamente al guardar — ver docs/negocio/pricing-credits.md. */
    cost?: CostSummary;
    /** Estado de TRABAJO (no de pipeline): dónde está la pieza en la operación.
     *  `status` dice si la corrida terminó; esto dice si el cliente ya la vio. */
    workStatus?: WorkStatus;
    /** Presente en el LISTADO: dice si hay estado guardado, sin traerlo.
     *  El estado real pesa MBs y vive en un archivo aparte del lado del backend. */
    hasPipelineState?: boolean;
    /** Solo lo devuelve el detalle (GET /api/generations/:id), no el listado. */
    pipelineState?: {
        steps: Array<{ id: string; status: string; result?: unknown }>;
        config: Record<string, unknown>;
        curationSelections?: Record<string, string>;
    };
    createdAt: string;
}

export async function fetchGenerations(brandId?: string): Promise<Generation[]> {
    const url = brandId
        ? `${API_BASE}/api/generations?brandId=${brandId}`
        : `${API_BASE}/api/generations`;
    const res = await fetch(url);
    if (!res.ok) throw new Error("Failed to fetch generations");
    const data = await res.json();
    return data.generations;
}

export async function saveGeneration(gen: {
    brandId: string | null;  // null for brand-agnostic Manual Lab runs
    /** Campaña de la que cuelga. Hace que la pieza aparezca en la biblioteca
     *  (Contenido) además de dentro de la campaña. */
    campaignId?: string | null;
    toolId: string;
    title: string;
    type: "video" | "image" | "copy";
    status?: string;
    thumbnailUrl?: string;
    outputUrl?: string;
    scenes?: Array<Record<string, unknown>>;
    metadata?: Record<string, unknown>;
    pipelineState?: Record<string, unknown>;
    workStatus?: WorkStatus;
}): Promise<Generation> {
    // El costo de lo que se consumió hasta acá viaja con la corrida. Se manda ANTES de
    // adjudicar porque todavía no existe el id — y se adjudica recién con el id de vuelta.
    const res = await fetch(`${API_BASE}/api/generations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...gen, cost: pendingSummary() }),
    });
    if (!res.ok) throw new Error("Failed to save generation");
    const saved: Generation = await res.json();
    claimFor(saved.id);
    return saved;
}

export async function updateGeneration(genId: string, gen: {
    brandId: string | null;
    toolId: string;
    title: string;
    type: "video" | "image" | "copy";
    status?: string;
    thumbnailUrl?: string;
    outputUrl?: string;
    scenes?: Array<Record<string, unknown>>;
    metadata?: Record<string, unknown>;
    pipelineState?: Record<string, unknown>;
    workStatus?: WorkStatus;
}): Promise<Generation> {
    // `claimFor` devuelve el DELTA consumido desde el último guardado; el backend lo suma
    // a lo que ya tenía. Así el autosave por paso no duplica, y un reload a mitad de
    // pipeline no pisa hacia abajo lo ya registrado.
    const res = await fetch(`${API_BASE}/api/generations/${genId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...gen, cost: claimFor(genId) }),
    });
    if (!res.ok) throw new Error("Failed to update generation");
    return res.json();
}

/** Una toma del plan: qué generar y por qué. */
export interface CampaignShot {
    id: string;
    label: string;
    why: string;
    framing: string;
    prompt: string;
}

/** Los assets que el intérprete eligió del banco de la marca. */
export interface CampaignPlanAssets {
    clothingIds?: string[];
    productIds?: string[];
    avatarId?: string;
    backgroundId?: string;
    moodboardId?: string;
    lookFeelId?: string;
    poseId?: string;
}

export interface CampaignPlan {
    interpretation: string;
    assumptions: string[];
    /** true si el pedido menciona reel / video / animación. */
    needs_video: boolean;
    aspect_ratios: string[];
    assets: CampaignPlanAssets;
    asset_reasons: string[];
    shots: CampaignShot[];
    /** true si el intérprete falló y esto es un plan mínimo de emergencia. */
    degraded?: boolean;
}

/** Lee un brief y devuelve el pedido armado: qué assets usar, en qué formatos y
 *  qué tomas generar. No crea la campaña ni genera nada — solo propone. */
/** Extrae el texto de un brief adjunto (PDF, .txt o .md) para que el intérprete
 *  trabaje sobre eso en vez de hacerte transcribirlo a mano. */
export async function briefFromFile(file: File): Promise<{ filename: string; text: string; chars: number }> {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`${API_BASE}/api/campaigns/brief-from-file`, { method: "POST", body: fd });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "No se pudo leer el archivo");
    }
    return res.json();
}

/** Dirección creativa de una campaña: lo que se leyó del moodboard y de la referencia
 *  de luz ANTES de generar. Los campos de dirección están en inglés (van al prompt);
 *  `summary_es` es para la persona que la aprueba.
 *  Ver openspec/specs/campaigns. */
export interface CampaignDirection {
    ok: boolean;
    reason?: string;
    summary_es?: string;
    palette?: string[];
    photography_style?: string;
    environment?: string;
    pose?: string;
    mood?: string;
    lighting?: string;
    /** De dónde sale la luz: la referencia de Lighting, el moodboard, o ninguna. */
    lighting_source?: "reference" | "moodboard" | "none";
    has_moodboard?: boolean;
    cached?: boolean;
}

/** Lee moodboard + referencia de luz (+ brief) y devuelve la Dirección creativa.
 *  No tira por un fallo del análisis: devuelve `{ok:false, reason}` para avisar y degradar. */
export async function getCampaignDirection(opts: {
    moodboardUrl?: string | null;
    /** Un tablero entero como moodboard: se leen juntas (hasta 8). */
    moodboardUrls?: string[];
    lightingUrl?: string | null;
    brief?: string;
    /** La campaña tiene fondo propio: el análisis no propone entorno. */
    fixedBackground?: boolean;
}): Promise<CampaignDirection> {
    try {
        const res = await fetch(`${API_BASE}/api/campaigns/direction`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                moodboardUrl: opts.moodboardUrl ?? null,
                moodboardUrls: opts.moodboardUrls ?? [],
                lightingUrl: opts.lightingUrl ?? null,
                brief: opts.brief ?? "",
                fixedBackground: !!opts.fixedBackground,
            }),
        });
        if (!res.ok) return { ok: false, reason: `El servidor respondió ${res.status}` };
        return res.json();
    } catch (e) {
        return { ok: false, reason: e instanceof Error ? e.message : "Sin conexión con el backend" };
    }
}

export async function planCampaign(
    brandId: string,
    brief: string,
    hints?: Record<string, unknown>,
): Promise<CampaignPlan> {
    const res = await fetch(`${API_BASE}/api/campaigns/plan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brandId, brief, hints: hints ?? null }),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "No se pudo interpretar el pedido");
    }
    return res.json();
}

export async function deleteGeneration(genId: string): Promise<void> {
    const res = await fetch(`${API_BASE}/api/generations/${genId}`, {
        method: "DELETE",
    });
    if (!res.ok) throw new Error("Failed to delete generation");
}

/** Fetch only Manual Lab (brand-agnostic) generations. */
/** Lab generations for a given brand. `brandId` undefined or "__none__" returns
 *  brand-agnostic ones (Sandbox); a real brand id filters to that brand. */
export async function fetchManualGenerations(brandId?: string | null): Promise<Generation[]> {
    const param = brandId || "__none__";
    const res = await fetch(`${API_BASE}/api/generations?brandId=${encodeURIComponent(param)}`);
    if (!res.ok) throw new Error("Failed to fetch manual generations");
    const data = await res.json();
    return data.generations;
}

// ══════════════════════════════════════════════════════════════
//  Manual Lab — tool suggestion
// ══════════════════════════════════════════════════════════════

export interface ManualLabSuggestion {
    tool_id: string | null;
    reason: string;
}

// ══════════════════════════════════════════════════════════════
//  Asset Detection + Matching (Content Analyzer)
// ══════════════════════════════════════════════════════════════

export interface DetectedAsset {
    id: string;
    description: string;
    scenes: number[];
}

export interface DetectedAssets {
    persons?: DetectedAsset[];
    outfits?: DetectedAsset[];
    products?: DetectedAsset[];
    locations?: DetectedAsset[];
}

export interface AssetMatch {
    detected_id: string;
    description: string;
    scenes: number[];
    suggested_brand_id: string | null;
    confidence: number;
    reason: string;
}

export interface AssetMatches {
    persons?: AssetMatch[];
    outfits?: AssetMatch[];
    products?: AssetMatch[];
    locations?: AssetMatch[];
}

/** Given detected_assets from the analyzer + brand id, ask the backend to suggest brand-kit matches. */
export async function matchDetectedAssets(opts: {
    brandId: string;
    detected: DetectedAssets;
}): Promise<{ matches: AssetMatches }> {
    const res = await fetch(`${API_BASE}/api/analyze/match-assets`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brandId: opts.brandId, detected: opts.detected }),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Match failed" }));
        throw new Error(typeof err.detail === "string" ? err.detail : "Match failed");
    }
    return res.json();
}

/**
 * Enhance a casual Manual Lab prompt via Gemini Vision: returns a polished
 * prompt optimized for the target image/video model, with the reference
 * images actually inspected by Vision.
 */
export async function enhanceManualPrompt(opts: {
    prompt: string;
    refs: Array<{ tag: string; label: string; url: string }>;
    mode: "image" | "video";
    targetModel: ImageModel;
}): Promise<{ enhanced: string; interpretation?: string; degraded?: boolean; degraded_reason?: string }> {
    const res = await fetch(`${API_BASE}/api/manual/enhance-prompt`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            prompt: opts.prompt,
            refs: opts.refs,
            mode: opts.mode,
            targetModel: opts.targetModel,
        }),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Enhance failed" }));
        throw new Error(typeof err.detail === "string" ? err.detail : "Enhance failed");
    }
    return res.json();
}

// ══════════════════════════════════════════════════════════════
//  TTS
// ══════════════════════════════════════════════════════════════

export interface TTSRequest {
    text: string;
    voice_id?: string;
    model_id?: string;
    output_format?: string;
    // Voice settings (ElevenLabs voice_settings)
    stability?: number;           // 0.0–1.0, 0.5 = Natural (default)
    similarity_boost?: number;    // 0.0–1.0, default 0.8
    style?: number;               // 0.0–1.0, 0 = natural (default)
    use_speaker_boost?: boolean;  // default true
    speed?: number;               // 0.7–1.2, default 1.0
}

export interface TTSResult {
    audioUrl: string;   // Object URL for playback
    audioBlob: Blob;    // Raw blob for sending to HeyGen
}

/**
 * Call the backend TTS endpoint and return both an Object URL
 * (for playback) and the raw Blob (for uploading to HeyGen).
 */
export async function generateTTS(req: TTSRequest): Promise<TTSResult> {
    const res = await fetch(`${API_BASE}/api/tts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req),
    });

    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || `TTS failed (${res.status})`);
    }

    const blob = await res.blob();
    const audioUrl = URL.createObjectURL(blob);
    return { audioUrl, audioBlob: blob };
}

/**
 * Generate TTS and upload audio to Fal Storage in one step.
 * Returns the Fal URL ready to pass to HeyGen.
 */
export async function generateTTSAndUpload(req: TTSRequest): Promise<{ fal_url: string }> {
    const res = await fetch(`${API_BASE}/api/tts/generate-and-upload`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || `TTS+Upload failed (${res.status})`);
    }
    return res.json();
}

// ══════════════════════════════════════════════════════════════
//  HeyGen: Talking Photos
// ══════════════════════════════════════════════════════════════

export interface TalkingPhoto {
    id: string;
    name: string;
    preview: string;
}

// ══════════════════════════════════════════════════════════════
//  HeyGen: Lip Sync
// ══════════════════════════════════════════════════════════════

export interface LipSyncResult {
    video_id: string;
    status: string;
}

// ══════════════════════════════════════════════════════════════
//  HeyGen: Video Status
// ══════════════════════════════════════════════════════════════

export interface VideoStatus {
    video_id: string;
    status: "pending" | "waiting" | "processing" | "completed" | "failed" | "unknown";
    video_url: string | null;
    thumbnail_url: string | null;
    duration: number | null;
    error: string | null;
}

// ══════════════════════════════════════════════════════════════
//  Kling V2.6: Image-to-Video (via Fal)
// ══════════════════════════════════════════════════════════════

export interface KlingVideoResult {
    request_id: string;
    status: string;
    video_url?: string;
}

/** Frontend-friendly Kling model ids (must match KLING_MODELS in backend). */
// v2-6-std se quitó: no existe como image-to-video en Fal (404).
export type KlingModel = "v3-pro" | "v3-std" | "v2-6-pro" | "v2-5-turbo";

/**
 * Seedance 2.0 reference-to-video: takes N reference images + prompt, returns
 * a video that integrates elements from all of them. Polled via the same
 * `pollKlingVideo` helper since Fal's queue API is uniform across providers
 * — but the status/result URLs differ, so we provide dedicated pollers.
 */
/**
 * FLUX 3 image-to-video (Black Forest Labs vía Fal).
 * Una sola imagen — si necesitás varias referencias, usá Seedance.
 * 720p $0.17/s · 1080p $0.29/s (verificado 2026-09-25).
 */
export async function createFlux3Video(opts: {
    imageUrl: string;
    prompt?: string;
    duration?: string;
    resolution?: "720p" | "1080p";
}): Promise<{ request_id: string; video_url: string | null }> {
    const res = await fetch(`${API_BASE}/api/flux3/image-to-video`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            image_url: opts.imageUrl,
            prompt: opts.prompt,
            duration: opts.duration || "5",
            resolution: opts.resolution || "720p",
        }),
    });
    if (!res.ok) throw new Error(`FLUX 3 falló: ${await res.text()}`);
    return res.json();
}

/** Espera el resultado de FLUX 3. El backend hace el polling. */
export async function pollFlux3Video(requestId: string): Promise<{
    request_id: string; status: string; video_url: string | null; error: string | null;
}> {
    // De fondo: el backend espera hasta 10 min a Fal, y Cloudflare corta los pedidos a ~100 s.
    return runBackendJob("flux3-result", { request_id: requestId }, "FLUX 3 result falló", 12);
}

export async function createSeedanceReferenceToVideo(opts: {
    prompt: string;
    referenceImageUrls: string[];
    duration?: string;
    aspectRatio?: string;
    resolution?: string;
    /** Optional audio URLs — when provided, Seedance lip-syncs the avatar to the audio. */
    audioUrls?: string[];
    /** Optional reference videos (motion/style refs). */
    referenceVideoUrls?: string[];
}): Promise<{ request_id: string; status: string; video_url?: string }> {
    const res = await fetch(`${API_BASE}/api/seedance/reference-to-video`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            prompt: opts.prompt,
            reference_image_urls: opts.referenceImageUrls,
            duration: opts.duration || "5",
            aspect_ratio: opts.aspectRatio || "9:16",
            resolution: opts.resolution,
            audio_urls: opts.audioUrls,
            reference_video_urls: opts.referenceVideoUrls,
        }),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Seedance failed" }));
        throw new Error(typeof err.detail === "string" ? err.detail : "Seedance failed");
    }
    recordSeedance(opts.duration || "5", opts.resolution || "720p");
    return res.json();
}

export async function checkSeedanceStatus(requestId: string): Promise<KlingStatus> {
    const res = await fetch(`${API_BASE}/api/seedance/status/${encodeURIComponent(requestId)}`);
    if (!res.ok) throw new Error(`Seedance status failed (${res.status})`);
    return res.json();
}

export async function getSeedanceResult(requestId: string): Promise<KlingStatus> {
    const res = await fetch(`${API_BASE}/api/seedance/result/${encodeURIComponent(requestId)}`);
    if (!res.ok) throw new Error(`Seedance result failed (${res.status})`);
    return res.json();
}

/** Poll Seedance until done. Mirrors `pollKlingVideo`. */
export async function pollSeedanceVideo(
    requestId: string,
    intervalMs = 5000,
    maxAttempts = 120,
): Promise<KlingStatus> {
    if (requestId.startsWith("SYNC:")) {
        return { request_id: requestId, status: "completed", video_url: requestId.slice(5), error: null };
    }
    let consecutiveErrors = 0;
    for (let i = 0; i < maxAttempts; i++) {
        let status: KlingStatus;
        try {
            status = await checkSeedanceStatus(requestId);
            consecutiveErrors = 0;
        } catch (e) {
            // A single flaky status poll (transient 5xx / network) shouldn't abort a
            // job that's still running on Fal. Retry; only give up after several in a row.
            consecutiveErrors++;
            if (consecutiveErrors >= 5) throw e;
            await new Promise((r) => setTimeout(r, intervalMs));
            continue;
        }
        if (status.status === "completed") {
            return await getSeedanceResult(requestId);
        }
        if (status.status === "failed") {
            // The failure reason (e.g. content policy) usually lives in the result body.
            if (status.error) return status;
            try {
                const result = await getSeedanceResult(requestId);
                return result.error ? result : status;
            } catch {
                return status;
            }
        }
        await new Promise((r) => setTimeout(r, intervalMs));
    }
    throw new Error("Seedance video generation timed out");
}

// ══════════════════════════════════════════════════════════════
//  Google Veo 3.1 — Image/Text-to-Video con audio nativo.
//  Acepta caras que Seedance bloquea. Genera voz nativa desde el diálogo del prompt.
//  El backend descarga el resultado y lo sirve en /static/renders/ (la Files API pide auth).
// ══════════════════════════════════════════════════════════════

export async function createVeoVideo(opts: {
    prompt: string;
    /** data URL | http(s) | /static/... — omitir para text-to-video */
    image?: string;
    aspectRatio?: string;
    negativePrompt?: string;
    fast?: boolean;
}): Promise<{ operation: string }> {
    const res = await fetch(`${API_BASE}/api/veo/image-to-video`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            prompt: opts.prompt,
            image: opts.image,
            aspect_ratio: opts.aspectRatio || "9:16",
            negative_prompt: opts.negativePrompt,
            fast: opts.fast ?? false,
        }),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Veo failed" }));
        throw new Error(typeof err.detail === "string" ? err.detail : "Veo failed");
    }
    return res.json();
}

/** Poll Veo hasta que el video esté listo (~1-3 min). Devuelve { status, video_url }. */
export async function pollVeoVideo(
    operation: string,
    intervalMs = 8000,
    maxAttempts = 60,
): Promise<{ status: string; video_url?: string; error?: string | null }> {
    let consecutiveErrors = 0;
    for (let i = 0; i < maxAttempts; i++) {
        let data: { status: string; video_url?: string; error?: string | null };
        try {
            const res = await fetch(`${API_BASE}/api/veo/poll`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ operation }),
            });
            if (!res.ok) throw new Error(`Veo poll ${res.status}`);
            data = await res.json();
            consecutiveErrors = 0;
        } catch (e) {
            if (++consecutiveErrors >= 5) throw e;
            await new Promise((r) => setTimeout(r, intervalMs));
            continue;
        }
        if (data.status === "completed" || data.status === "failed") return data;
        await new Promise((r) => setTimeout(r, intervalMs));
    }
    throw new Error("Veo video generation timed out");
}

// ══════════════════════════════════════════════════════════════
//  Upload-to-Fal — convert a data URL into a public Fal Storage URL.
//  Fal/Kling rejects long `data:image/...;base64,...` strings with "URL too long",
//  so any data URL must be re-hosted before being passed as a model input.
// ══════════════════════════════════════════════════════════════

export async function uploadDataUrlToFal(dataUrl: string, filename?: string): Promise<string> {
    if (!dataUrl) throw new Error("uploadDataUrlToFal: empty data URL");
    // If it's already a hosted URL, no-op.
    if (/^https?:\/\//i.test(dataUrl)) return dataUrl;
    const res = await fetch(`${API_BASE}/api/upload-to-fal`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: dataUrl, filename }),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : "") || `Fal upload failed (${res.status})`);
    }
    const j = await res.json();
    return j.url as string;
}

/**
 * Ensure a ref URL is hosted (not a `data:` blob). If it's already an http(s) URL it
 * returns as-is; if it's a data URL it gets re-hosted on Fal. Convenience wrapper used
 * before sending refs to video models.
 */
export async function ensureHostedRefUrl(url: string, filename?: string): Promise<string> {
    if (!url) return url;
    if (/^https?:\/\//i.test(url)) return url;
    if (url.startsWith("data:")) return uploadDataUrlToFal(url, filename);
    // Anything else (relative path, blob:) — return unchanged and let the caller deal with it.
    return url;
}

/**
 * Generate a short video from a static image using Kling.
 * Accepts image URL or can upload an image file.
 */
/** Duraciones (en segundos, como string) que soporta cada modelo de video. Kling V3 Pro
 *  acepta 3–15; el resto (Kling V2.x, Seedance) solo 5 o 10. Ofrecemos un set compacto y
 *  útil para V3 Pro (3–10). Usado por el Lab y Fashion Reel para poblar el selector. */
export function klingDurationOptions(modelId?: string): string[] {
    // V3 (pro y standard) admite duraciones finas; el resto sólo 5 o 10.
    return modelId === "v3-pro" || modelId === "v3-std"
        ? ["3", "4", "5", "6", "7", "8", "10"]
        : ["5", "10"];
}

export async function createKlingVideo(
    imageUrl: string,
    prompt?: string,
    duration: string = "10",
    model?: KlingModel,
): Promise<KlingVideoResult> {
    const formData = new FormData();
    formData.append("image_url", imageUrl);
    if (prompt) formData.append("prompt", prompt);
    formData.append("duration", duration);
    if (model) formData.append("model", model);

    const res = await fetch(`${API_BASE}/api/kling/image-to-video`, {
        method: "POST",
        body: formData,
    });

    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || `Kling video failed (${res.status})`);
    }

    recordKling(duration, model || "v3-pro");
    return res.json();
}

// ── Video Swap (Beeble SwitchX) ─────────────────────────────

export interface VideoSwapResult { job_id: string; status: string; video_url?: string | null; error?: string | null }

export async function createVideoSwap(opts: {
    sourceVideo: File;
    alphaMode: "auto" | "select" | "fill" | "custom";
    prompt?: string;
    referenceImage?: File | null;
    alphaMask?: File | null;
}): Promise<VideoSwapResult> {
    const fd = new FormData();
    fd.append("source_video", opts.sourceVideo);
    fd.append("alpha_mode", opts.alphaMode);
    if (opts.prompt) fd.append("prompt", opts.prompt);
    if (opts.referenceImage) fd.append("reference_image", opts.referenceImage);
    if (opts.alphaMask) fd.append("alpha_mask", opts.alphaMask);
    const res = await fetch(`${API_BASE}/api/video-swap/create`, { method: "POST", body: fd });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || `Video swap failed (${res.status})`);
    }
    return res.json();
}

export async function checkVideoSwapStatus(jobId: string): Promise<VideoSwapResult> {
    const res = await fetch(`${API_BASE}/api/video-swap/status/${encodeURIComponent(jobId)}`);
    if (!res.ok) throw new Error(`Video swap status failed (${res.status})`);
    return res.json();
}

/** Poll a Video Swap job until completed/failed. */
export async function pollVideoSwap(jobId: string, intervalMs = 4000, maxTries = 150): Promise<VideoSwapResult> {
    for (let i = 0; i < maxTries; i++) {
        const r = await checkVideoSwapStatus(jobId);
        if (r.status === "completed" || r.status === "failed") return r;
        await new Promise((res) => setTimeout(res, intervalMs));
    }
    return { job_id: jobId, status: "failed", error: "Timeout esperando el video swap" };
}

/**
 * Kling frame-to-frame: animate from a start image to an end image.
 */
export async function createKlingFrameToFrame(opts: {
    start_image_url: string;
    end_image_url: string;
    prompt?: string;
    duration?: string;
    model?: KlingModel;
}): Promise<KlingVideoResult> {
    const res = await fetch(`${API_BASE}/api/kling/frame-to-frame`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(opts),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || `Kling frame-to-frame failed (${res.status})`);
    }
    recordKling(opts.duration || "5", opts.model || "v3-pro");
    return res.json();
}

export interface KlingStatus {
    request_id: string;
    status: "pending" | "processing" | "completed" | "failed" | "unknown";
    video_url: string | null;
    error: string | null;
}

export async function checkKlingStatus(requestId: string): Promise<KlingStatus> {
    const res = await fetch(`${API_BASE}/api/kling/status/${encodeURIComponent(requestId)}`);
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || `Kling status check failed (${res.status})`);
    }
    return res.json();
}

export async function getKlingResult(requestId: string): Promise<KlingStatus> {
    const res = await fetch(`${API_BASE}/api/kling/result/${encodeURIComponent(requestId)}`);
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || `Kling result failed (${res.status})`);
    }
    return res.json();
}

/**
 * Poll Kling video status until completed or failed.
 */
export async function pollKlingVideo(
    requestId: string,
    onProgress?: (status: KlingStatus) => void,
    intervalMs = 5000,
    maxAttempts = 120,
): Promise<KlingStatus> {
    if (requestId.startsWith("SYNC:")) {
        const result: KlingStatus = {
            request_id: requestId,
            status: "completed",
            video_url: requestId.slice(5),
            error: null,
        };
        onProgress?.(result);
        return result;
    }

    for (let i = 0; i < maxAttempts; i++) {
        const status = await checkKlingStatus(requestId);
        onProgress?.(status);

        if (status.status === "completed") {
            const result = await getKlingResult(requestId);
            onProgress?.(result);
            return result;
        }

        if (status.status === "failed") {
            return status;
        }

        await new Promise((r) => setTimeout(r, intervalMs));
    }
    throw new Error("Kling video generation timed out");
}

// ══════════════════════════════════════════════════════════════
//  Image Generation / Edit (nano-banana-2/edit via Fal)
// ══════════════════════════════════════════════════════════════

export interface ImageGenResult {
    request_id: string;
    status: string;
    image_url?: string;
    /** Qué generó de verdad el backend (modelo, calidad y tamaño de GPT). Se usa para el costo. */
    meta?: ImageCostMeta;
}

/** Sin `meta` del backend (versión vieja): el modelo pedido, con la calidad pedida o medium. */
function fallbackMeta(model: ImageModel, resolution: string, quality?: ImageQuality | null): ImageCostMeta {
    return model === "gpt-image-2"
        ? { model, quality: quality || "medium" }
        : { model, resolution };
}

/** Acepta el modelo suelto (llamadas viejas) o `{model, quality}` (de `imageChoice(config)`).
 *  La calidad se descarta si el modelo no tiene calidades. */
function resolveChoice(
    choice: ImageModel | ImageChoice,
    quality?: ImageQuality | null,
): { model: ImageModel; quality: ImageQuality | null } {
    const c: ImageChoice = typeof choice === "string" ? { model: choice, quality } : choice;
    const q = c.quality ?? quality ?? null;
    return { model: c.model, quality: imageModelInfo(c.model).qualities ? q : null };
}

export interface ImageGenStatus {
    request_id: string;
    status: "pending" | "processing" | "completed" | "failed" | "unknown";
    image_url: string | null;
    error: string | null;
}

/**
 * Submit an image edit/generation job.
 * imageUrls: array of image URLs (avatar, product, background)
 * prompt: what to generate
 * Los modelos disponibles están en `lib/imageModels.ts`.
 */

export async function createImageEdit(
    imageUrls: string[],
    prompt: string,
    aspectRatio: string = "9:16",
    resolution: string = "1K",
    /** Modelo, o `{model, quality}` — usar `imageChoice(config)` desde las tools. */
    choice: ImageModel | ImageChoice = "nano-banana-2",
    /** Máscara para edición LOCAL (data URL PNG, zonas editables transparentes).
     *  Sólo la soporta `gpt-image-2` — Nano Banana no acepta máscara. */
    maskDataUrl?: string | null,
    /** Sólo GPT Image 2. Sin valor, el backend usa medium (high ≈ 4× el costo). */
    qualityArg?: ImageQuality | null,
): Promise<ImageGenResult> {
    const { model, quality } = resolveChoice(choice, qualityArg);
    const formData = new FormData();
    formData.append("prompt", prompt);
    formData.append("image_urls", JSON.stringify(imageUrls));
    formData.append("aspect_ratio", aspectRatio);
    if (maskDataUrl) formData.append("mask_url", maskDataUrl);
    formData.append("resolution", resolution);
    formData.append("model", model);
    if (quality) formData.append("quality", quality);

    const res = await fetch(`${API_BASE}/api/image-gen/edit`, {
        method: "POST",
        body: formData,
    });

    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        const detail = typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail);
        throw new Error(detail || `Image gen failed (${res.status})`);
    }

    const data: ImageGenResult = await res.json();
    recordImage(resolution, 1, data.meta ?? fallbackMeta(model, resolution, quality));
    return data;
}

export async function analyzePoseReference(imageFile: File): Promise<{ pose_description: string }> {
    const formData = new FormData();
    formData.append("image", imageFile);
    const res = await fetch(`${API_BASE}/api/analyze/pose`, { method: "POST", body: formData });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : "Pose analysis failed"));
    }
    return res.json();
}

/** Recorte determinístico desde el top preservando aspect ratio (para garantizar planos
 *  que Nano Banana ignora, ej. americano). keepTop = fracción de alto a conservar (0.65).
 *  Fail-open: devuelve la url original si algo falla. */
export async function cropImageTop(imageUrl: string, keepTop = 0.65): Promise<string> {
    try {
        const res = await fetch(`${API_BASE}/api/image/crop`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ image_url: imageUrl, keep_top: keepTop }),
        });
        if (!res.ok) return imageUrl;
        const d = await res.json();
        return d.url || imageUrl;
    } catch {
        return imageUrl;
    }
}

/** Recorte determinístico desde ABAJO — conserva la fracción inferior (ej. detalle inferior:
 *  de la cintura para abajo). Espeja cropImageTop con anchor:"bottom". */
export async function cropImageBottom(imageUrl: string, keepBottom = 0.6): Promise<string> {
    try {
        const res = await fetch(`${API_BASE}/api/image/crop`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ image_url: imageUrl, keep_top: keepBottom, anchor: "bottom" }),
        });
        if (!res.ok) return imageUrl;
        const d = await res.json();
        return d.url || imageUrl;
    } catch {
        return imageUrl;
    }
}

/** Estima el ENCUADRE de una pose ref midiendo la imagen en el browser, SIN Gemini.
 *  Existe como red de seguridad: `analyzePoseRefDecoys` es fail-open y devuelve
 *  framing:"" cuando Gemini falla o se pasa de cuota. Con "" el caller no aplicaba
 *  ningún recorte y devolvía CUERPO ENTERO — el peor resultado posible cuando el
 *  usuario justamente pasó un encuadre cerrado ("le paso cintura para abajo y me
 *  devuelve el cuerpo entero").
 *
 *  Heurística: recorta el sujeto contra el fondo (la pose ref de e-commerce siempre
 *  viene sobre fondo claro y plano) y mira la relación alto/ancho del bounding box.
 *  Una figura entera es MUCHO más alta que ancha (~2.5:1); un plano medio o un
 *  waist-down real ronda 1.2–1.8:1; un close-up queda casi cuadrado o apaisado.
 *  Devuelve "" si no puede medir con confianza — nunca adivina.
 */
export async function guessFramingFromImage(dataUrl: string): Promise<string> {
    try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const i = new Image();
            i.onload = () => resolve(i);
            i.onerror = () => reject(new Error("load"));
            i.src = dataUrl;
        });
        const W = 160;
        const H = Math.max(1, Math.round((img.height / img.width) * W));
        const cv = document.createElement("canvas");
        cv.width = W; cv.height = H;
        const ctx = cv.getContext("2d", { willReadFrequently: true });
        if (!ctx) return "";
        ctx.drawImage(img, 0, 0, W, H);
        const px = ctx.getImageData(0, 0, W, H).data;
        // Fondo = color de las 4 esquinas (la pose ref viene sobre fondo plano claro).
        const at = (x: number, y: number) => { const o = (y * W + x) * 4; return [px[o], px[o + 1], px[o + 2]]; };
        const corners = [at(0, 0), at(W - 1, 0), at(0, H - 1), at(W - 1, H - 1)];
        const bg = [0, 1, 2].map((c) => corners.reduce((a, k) => a + k[c], 0) / 4);
        let minY = H, maxY = -1, minX = W, maxX = -1;
        for (let y = 0; y < H; y++) {
            for (let x = 0; x < W; x++) {
                const [r, g, b] = at(x, y);
                // distancia al fondo; 38 tolera sombras suaves sin comerse el sujeto
                if (Math.abs(r - bg[0]) + Math.abs(g - bg[1]) + Math.abs(b - bg[2]) > 38) {
                    if (y < minY) minY = y; if (y > maxY) maxY = y;
                    if (x < minX) minX = x; if (x > maxX) maxX = x;
                }
            }
        }
        const h = maxY - minY, w = maxX - minX;
        if (h <= 0 || w <= 0) return "";
        const cover = (h * w) / (W * H);
        if (cover < 0.04) return "";            // no se detectó sujeto: no adivinamos
        const ratio = h / w;
        if (ratio >= 2.2) return "full";        // figura completa, muy esbelta
        if (ratio >= 1.15) return "waist_down"; // medio cuerpo (piernas o torso)
        return "closeup";                        // casi cuadrado / apaisado
    } catch {
        return "";
    }
}

/** Mide el encuadre de una imagen YA GENERADA, para decidir si hace falta recortarla.
 *  Reusa el mismo bounding-box que guessFramingFromImage pero responde otra pregunta:
 *  no "qué encuadre pidió el usuario" sino "qué encuadre entregó el modelo".
 *
 *  Existe porque el prompt YA le pide al modelo reproducir el encuadre de la pose ref.
 *  Cuando obedece (que es el objetivo), aplicarle además el crop determinístico recorta
 *  DOS veces: el usuario pasa una pose de cintura-para-abajo, el modelo entrega
 *  cintura-para-abajo, y el crop se queda con el 60% inferior de ESO — o sea de la
 *  rodilla a los pies, comiéndose la prenda. Reportado con el short mostaza.
 */
export async function measureSubjectRatio(imageUrl: string): Promise<number | null> {
    try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const i = new Image();
            i.crossOrigin = "anonymous";
            i.onload = () => resolve(i);
            i.onerror = () => reject(new Error("load"));
            i.src = imageUrl;
        });
        const W = 160;
        const H = Math.max(1, Math.round((img.height / img.width) * W));
        const cv = document.createElement("canvas");
        cv.width = W; cv.height = H;
        const ctx = cv.getContext("2d", { willReadFrequently: true });
        if (!ctx) return null;
        ctx.drawImage(img, 0, 0, W, H);
        const px = ctx.getImageData(0, 0, W, H).data;
        const at = (x: number, y: number) => { const o = (y * W + x) * 4; return [px[o], px[o + 1], px[o + 2]]; };
        const corners = [at(0, 0), at(W - 1, 0), at(0, H - 1), at(W - 1, H - 1)];
        const bg = [0, 1, 2].map((c) => corners.reduce((a, k) => a + k[c], 0) / 4);
        let minY = H, maxY = -1, minX = W, maxX = -1;
        for (let y = 0; y < H; y++) {
            for (let x = 0; x < W; x++) {
                const [r, g, b] = at(x, y);
                if (Math.abs(r - bg[0]) + Math.abs(g - bg[1]) + Math.abs(b - bg[2]) > 38) {
                    if (y < minY) minY = y; if (y > maxY) maxY = y;
                    if (x < minX) minX = x; if (x > maxX) maxX = x;
                }
            }
        }
        const h = maxY - minY, w = maxX - minX;
        if (h <= 0 || w <= 0) return null;
        if ((h * w) / (W * H) < 0.04) return null;
        return h / w;
    } catch {
        return null;
    }
}

/** Repinta SOLO el fondo a un color exacto (ej. #ededed) sin recortar la persona (sin halo) y
 *  conservando la sombra. Fail-open: devuelve la imagen original si algo falla. */
export async function repaintBgToColor(imageUrl: string, color: string): Promise<string> {
    try {
        const res = await fetch(`${API_BASE}/api/image/repaint-bg`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ image: imageUrl, color }),
        });
        if (!res.ok) return imageUrl;
        const d = await res.json();
        return d.url || imageUrl;
    } catch {
        return imageUrl;
    }
}

/** Pose-transfer para Ecommerce Pack: describe la postura + encuadre Y nombra los decoys
 *  (ropa/pelo/props/fondo) a ignorar de la imagen de pose. Fail-open → {pose:"", ignore:""}.
 *  Acepta un dataUrl (las pose refs del ecom viven como dataUrl en config). */
export async function analyzePoseRefDecoys(dataUrl: string): Promise<{ pose: string; ignore: string; framing: string }> {
    try {
        const blob = await fetch(dataUrl).then((r) => r.blob());
        const formData = new FormData();
        formData.append("image", new File([blob], "pose.png", { type: blob.type || "image/png" }));
        const res = await fetch(`${API_BASE}/api/analyze/pose-ref`, { method: "POST", body: formData });
        if (!res.ok) return { pose: "", ignore: "", framing: "" };
        const d = await res.json();
        return { pose: d.pose || "", ignore: d.ignore || "", framing: (d.framing || "").toLowerCase() };
    } catch {
        return { pose: "", ignore: "", framing: "" };
    }
}

/** Toma un texto libre del usuario (ej. en español "agarra la cartera con energía")
 *  y devuelve un motion prompt curado en inglés, listo para Kling V3 Pro. La idea es
 *  que el usuario pueda tipear en su idioma natural y el sistema lo traduce/ordena. */
export async function curateMotionPrompt(text: string, sceneContext = ""): Promise<{ motion: string }> {
    const res = await fetch(`${API_BASE}/api/curate/motion`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, sceneContext }),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : "Curate failed"));
    }
    return res.json();
}

/** Analiza un video de referencia (URL o file) y devuelve solo motion suggestions —
 *  versión liviana de /api/analyze/video pensada para "inspirar" la animación de
 *  un clip estático en Fashion Reel / UGC. La respuesta queda lista para inyectar
 *  al animationHint del clip. */
export async function analyzeMotionFromVideo(opts: {
    url?: string;
    file?: File;
    imageContext?: string;
}): Promise<{ motion: string; pacing?: string; camera?: string; signature_beat?: string }> {
    const formData = new FormData();
    if (opts.url) formData.append("url", opts.url);
    if (opts.file) formData.append("video", opts.file);
    if (opts.imageContext) formData.append("image_context", opts.imageContext);
    const res = await fetch(`${API_BASE}/api/analyze/motion?async=1`, { method: "POST", body: formData });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : "Motion analysis failed"));
    }
    const { job_id } = await res.json();
    return waitBackendJob(job_id, "Motion analysis failed", 10);
}

export type ReferenceType = "product" | "person" | "scene" | "abstract" | "mixed";
export type SuggestedSlot = "product" | "avatar" | "background" | "moodboard" | "reference";

export async function classifyReferenceImage(imageFile: File): Promise<{
    type: ReferenceType;
    confidence: number;
    description: string;
    suggested_slot: SuggestedSlot;
}> {
    const formData = new FormData();
    formData.append("image", imageFile);
    const res = await fetch(`${API_BASE}/api/analyze/reference`, { method: "POST", body: formData });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : "Classification failed"));
    }
    return res.json();
}

export async function createTextToImage(
    prompt: string,
    aspectRatio: string = "1:1",
    resolution: string = "2K",
    /** Modelo, o `{model, quality}` — usar `imageChoice(config)` desde las tools. */
    choice: ImageModel | ImageChoice = "nano-banana-2",
    /** Sólo GPT Image 2. Sin valor, el backend usa medium. */
    qualityArg?: ImageQuality | null,
): Promise<ImageGenResult> {
    const { model, quality } = resolveChoice(choice, qualityArg);
    const formData = new FormData();
    formData.append("prompt", prompt);
    formData.append("aspect_ratio", aspectRatio);
    formData.append("resolution", resolution);
    formData.append("model", model);
    if (quality) formData.append("quality", quality);

    const res = await fetch(`${API_BASE}/api/image-gen/text-to-image`, {
        method: "POST",
        body: formData,
    });

    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        const detail = typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail);
        throw new Error(detail || `Text-to-image failed (${res.status})`);
    }

    const data: ImageGenResult = await res.json();
    recordImage(resolution, 1, data.meta ?? fallbackMeta(model, resolution, quality));
    return data;
}

export async function checkImageGenStatus(requestId: string): Promise<ImageGenStatus> {
    const res = await fetch(`${API_BASE}/api/image-gen/status/${encodeURIComponent(requestId)}`);
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || `Image gen status check failed (${res.status})`);
    }
    return res.json();
}

export async function getImageGenResult(requestId: string): Promise<ImageGenStatus> {
    const res = await fetch(`${API_BASE}/api/image-gen/result/${encodeURIComponent(requestId)}`);
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || `Image gen result failed (${res.status})`);
    }
    return res.json();
}

/**
 * Poll image gen status until completed or failed.
 */
export async function pollImageGen(
    requestId: string,
    onProgress?: (status: ImageGenStatus) => void,
    intervalMs = 4000,
    maxAttempts = 90,
): Promise<ImageGenStatus> {
    // Resultado sincrónico: el id trae "SYNC:<url>" (con o sin prefijo de provider, ej.
    // "gpt2:SYNC:..."). La URL lleva slashes, así que
    // NO se puede pollear por path (rompe el ruteo → 404); resolvemos acá directo.
    const syncIdx = requestId.indexOf("SYNC:");
    if (syncIdx !== -1) {
        const result: ImageGenStatus = {
            request_id: requestId,
            status: "completed",
            image_url: requestId.slice(syncIdx + "SYNC:".length),
            error: null,
        };
        onProgress?.(result);
        return result;
    }

    for (let i = 0; i < maxAttempts; i++) {
        const status = await checkImageGenStatus(requestId);
        onProgress?.(status);

        if (status.status === "completed") {
            const result = await getImageGenResult(requestId);
            onProgress?.(result);
            return result;
        }

        if (status.status === "failed") {
            return status;
        }

        await new Promise((r) => setTimeout(r, intervalMs));
    }
    throw new Error("Image generation timed out");
}

// ══════════════════════════════════════════════════════════════
//  Fal AI: Lip Sync (v2 Pro)
// ══════════════════════════════════════════════════════════════

export interface FalLipSyncResult {
    request_id: string;
    status: string;
    video_url?: string;
}

/**
 * Create a Fal lip sync job by uploading audio + providing a video URL.
 * Returns a request_id for status polling (or immediate result if sync).
 */
export async function createFalLipSync(
    audioBlob: Blob,
    videoUrl: string,
    syncMode: string = "cut_off",
    title?: string,
): Promise<FalLipSyncResult> {
    const formData = new FormData();
    formData.append("audio", audioBlob, "audio.mp3");
    formData.append("video_url", videoUrl);
    formData.append("sync_mode", syncMode);
    if (title) formData.append("title", title);

    const res = await fetch(`${API_BASE}/api/fal/lipsync`, {
        method: "POST",
        body: formData,
    });

    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || `Fal lip sync failed (${res.status})`);
    }

    return res.json();
}

export interface FalStatus {
    request_id: string;
    status: "pending" | "processing" | "completed" | "failed" | "unknown";
    video_url: string | null;
    logs?: string[];
    error: string | null;
}

export async function checkFalStatus(requestId: string): Promise<FalStatus> {
    const res = await fetch(`${API_BASE}/api/fal/lipsync/${encodeURIComponent(requestId)}/status`);
    if (!res.ok) throw new Error("Failed to check Fal status");
    return res.json();
}

export async function getFalResult(requestId: string): Promise<FalStatus> {
    const res = await fetch(`${API_BASE}/api/fal/lipsync/${encodeURIComponent(requestId)}/result`);
    if (!res.ok) throw new Error("Failed to get Fal result");
    return res.json();
}

/**
 * Poll Fal lip sync status until completed or failed.
 * Calls onProgress with each status update.
 * Returns the final result with video_url.
 */
export async function pollFalLipSync(
    requestId: string,
    onProgress?: (status: FalStatus) => void,
    intervalMs = 5000,
    maxAttempts = 120,
): Promise<FalStatus> {
    // Handle sync results
    if (requestId.startsWith("SYNC:")) {
        const result: FalStatus = {
            request_id: requestId,
            status: "completed",
            video_url: requestId.slice(5),
            error: null,
        };
        onProgress?.(result);
        return result;
    }

    for (let i = 0; i < maxAttempts; i++) {
        const status = await checkFalStatus(requestId);
        onProgress?.(status);

        if (status.status === "completed") {
            // Fetch the actual result with video URL
            const result = await getFalResult(requestId);
            onProgress?.(result);
            return result;
        }

        if (status.status === "failed") {
            return status;
        }

        await new Promise((r) => setTimeout(r, intervalMs));
    }
    throw new Error("Fal lip sync timed out");
}

// ══════════════════════════════════════════════════════════════
//  Talking-character (audio-driven, labios): OmniHuman / Kling Avatar
//  image + audio → video con boca sincronizada. model: "omnihuman" |
//  "kling_avatar_std" | "kling_avatar_pro".
// ══════════════════════════════════════════════════════════════

export async function createTalkingVideo(
    audioBlob: Blob,
    imageUrl: string,
    model: "omnihuman" | "kling_avatar_std" | "kling_avatar_pro" = "omnihuman",
): Promise<{ request_id: string; status: string; video_url?: string; model: string }> {
    const fd = new FormData();
    fd.append("audio", audioBlob, "audio.mp3");
    fd.append("image_url", imageUrl);
    fd.append("model", model);
    const res = await fetch(`${API_BASE}/api/fal/talking`, { method: "POST", body: fd });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || `Talking video failed (${res.status})`);
    }
    return res.json();
}

export async function pollTalkingVideo(
    requestId: string,
    model = "omnihuman",
    intervalMs = 5000,
    maxAttempts = 160,
): Promise<{ video_url: string | null; status: string }> {
    if (requestId.startsWith("SYNC:")) return { status: "completed", video_url: requestId.slice(5) };
    const q = `?model=${encodeURIComponent(model)}`;
    for (let i = 0; i < maxAttempts; i++) {
        const st = await (await fetch(`${API_BASE}/api/fal/talking/${encodeURIComponent(requestId)}/status${q}`)).json();
        if (st.status === "completed") {
            const r = await (await fetch(`${API_BASE}/api/fal/talking/${encodeURIComponent(requestId)}/result${q}`)).json();
            return { status: "completed", video_url: r.video_url };
        }
        if (st.status === "failed") return { status: "failed", video_url: null };
        await new Promise((r) => setTimeout(r, intervalMs));
    }
    throw new Error("Talking video timed out");
}

// ══════════════════════════════════════════════════════════════
//  Música de fondo — Lyria 2 (instrumental). mood: alegre|problematica|neutral
// ══════════════════════════════════════════════════════════════

export async function createMusic(
    mood: string = "neutral",
    custom = "",
    seed?: number,
): Promise<{ request_id: string; status: string; audio_url?: string }> {
    const res = await fetch(`${API_BASE}/api/music/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mood, custom, seed }),
    });
    if (!res.ok) throw new Error(`Music generation failed (${res.status})`);
    return res.json();
}

export async function pollMusic(
    requestId: string,
    intervalMs = 5000,
    maxAttempts = 80,
): Promise<{ audio_url: string | null; status: string }> {
    if (requestId.startsWith("SYNC:")) return { status: "completed", audio_url: requestId.slice(5) };
    for (let i = 0; i < maxAttempts; i++) {
        const st = await (await fetch(`${API_BASE}/api/music/${encodeURIComponent(requestId)}/status`)).json();
        if (st.status === "completed") {
            const r = await (await fetch(`${API_BASE}/api/music/${encodeURIComponent(requestId)}/result`)).json();
            return { status: "completed", audio_url: r.audio_url };
        }
        if (st.status === "failed") return { status: "failed", audio_url: null };
        await new Promise((r) => setTimeout(r, intervalMs));
    }
    throw new Error("Music timed out");
}

// ══════════════════════════════════════════════════════════════
//  Proyectos del editor — timeline.json en una carpeta
//  (openspec/changes/archive/2026-10-09-editor-timeline-project). Claude y la UI editan el mismo archivo.
// ══════════════════════════════════════════════════════════════

export interface EditorProjectSegment {
    id: string;
    src: string;
    in?: number;
    out?: number;
    duration?: number;
    voice?: string;
    /** Segundos de más después de la locución (se rellenan con silencio). */
    extra?: number;
    overlay?: string;
    label?: string;
    [k: string]: unknown;
}

export interface EditorProject {
    version: number;
    title?: string;
    width: number;
    height: number;
    fps?: number;
    background?: string;
    segments: EditorProjectSegment[];
    texts?: unknown[];
    music?: unknown;
    notes?: unknown[];
    theme?: { headline?: string; body?: string; accent?: string };
    [k: string]: unknown;
}

export interface EditorProjectLoad {
    dir: string;
    project: EditorProject;
    mtime: number;
    /** Duración de cada archivo del proyecto (null = imagen, "missing" = no está). */
    media: Record<string, number | null | "missing">;
    notes: string;
}

/** URL de un archivo del proyecto (servido con rangos, para poder saltar). */
export function editorFileUrl(dir: string, rel: string): string {
    return `${API_BASE}/api/editor/file?project=${encodeURIComponent(dir)}&path=${encodeURIComponent(rel)}`;
}

async function editorJson<T>(res: Response, what: string): Promise<T> {
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "" }));
        const e = new Error(err.detail || `${what} (${res.status})`) as Error & { conflict?: boolean };
        e.conflict = res.status === 409;
        throw e;
    }
    return res.json();
}

export async function loadEditorProject(path: string): Promise<EditorProjectLoad> {
    return editorJson(await fetch(`${API_BASE}/api/editor/project?path=${encodeURIComponent(path)}`), "No se pudo abrir el proyecto");
}

export async function editorProjectMtime(path: string): Promise<number> {
    const r = await editorJson<{ mtime: number }>(await fetch(`${API_BASE}/api/editor/project/mtime?path=${encodeURIComponent(path)}`), "No se pudo leer el proyecto");
    return r.mtime;
}

/** Guarda el proyecto. Si Claude lo cambió en disco desde `baseMtime`, falla con `conflict`. */
export async function saveEditorProject(path: string, project: EditorProject, baseMtime: number): Promise<{ mtime: number }> {
    return editorJson(await fetch(`${API_BASE}/api/editor/project`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path, project, base_mtime: baseMtime }),
    }), "No se pudo guardar el proyecto");
}

/** Escribe notas.md en la carpeta del proyecto (las lee Claude). */
export async function saveEditorNotes(path: string, notes: Array<{ t: number; segment: string; text: string; status?: string }>): Promise<void> {
    await editorJson(await fetch(`${API_BASE}/api/editor/notes`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path, notes }),
    }), "No se pudieron guardar las notas");
}

export async function exportEditorProject(p: {
    path: string;
    segments: Array<{ src: string; in: number; duration: number; voice?: string; overlay?: string }>;
    texts?: unknown[];
    theme?: unknown;
    fontFamilies?: string[];
    fontUrls?: string[];
    music?: unknown;
}): Promise<{ file: string; duration: number; qa: { checked: number; issues: Array<ExportQaIssue & { thumbFile?: string }> } | null }> {
    return runBackendJob("editor-export",
        { path: p.path, segments: p.segments, texts: p.texts, theme: p.theme, font_families: p.fontFamilies, font_urls: p.fontUrls, music: p.music },
        "No se pudo exportar");
}

export interface ExportQaIssue {
    textId: string;
    text: string;
    t: number;
    kinds: Array<"face" | "edge" | "unsafe">;
    message: string;
    thumbUrl: string;
}

/** Revisa el export del editor: textos que tapan la cara, cortados o en la franja de UI. */
export async function reviewExport(p: { videoUrl: string; baseUrl: string; texts: unknown[] }): Promise<{ checked: number; issues: ExportQaIssue[] }> {
    return runBackendJob("video-qa", { video_url: p.videoUrl, base_url: p.baseUrl, texts: p.texts }, "No se pudo revisar el export");
}

/** Sube un tema para la pista de música del editor (mp3, wav, m4a, aac, ogg, flac). */
export async function uploadMusic(file: File): Promise<{ url: string; name: string }> {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch(`${API_BASE}/api/music/upload`, { method: "POST", body: form });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "" }));
        throw new Error(err.detail || `No se pudo subir el tema (${res.status})`);
    }
    return res.json();
}

/** Golpes del tema (en segundos del video, desde `start` del tema) para ajustar los cortes al ritmo. */
export async function detectMusicBeats(musicUrl: string, start = 0, length?: number): Promise<{ bpm: number | null; beats: number[] }> {
    const res = await fetch(`${API_BASE}/api/music/beats`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ music_url: musicUrl, start, length: length ?? null }),
    });
    if (!res.ok) throw new Error(`No se pudo leer el ritmo del tema (${res.status})`);
    return res.json();
}

/** Mezcla la música en el video editado: atada al video entero, fade al final, baja bajo la voz. */
export async function mixVideoMusic(p: { videoUrl: string; musicUrl: string; start: number; volume: number; fadeOut: number }): Promise<{ video_url: string; duration: number }> {
    return runBackendJob("video-music",
        { video_url: p.videoUrl, music_url: p.musicUrl, start: p.start, volume: p.volume, fade_out: p.fadeOut },
        "No se pudo mezclar la música");
}

// ══════════════════════════════════════════════════════════════
//  Prompt Templates & Overrides
// ══════════════════════════════════════════════════════════════

export interface PromptTemplate {
    tool_id: string;
    path: string;
    preview: string;
}

export async function fetchPromptTemplates(): Promise<PromptTemplate[]> {
    const res = await fetch(`${API_BASE}/api/prompts/templates`);
    if (!res.ok) throw new Error("Failed to fetch prompt templates");
    const data = await res.json();
    return data.templates;
}

export async function fetchPromptTemplate(toolId: string): Promise<string> {
    const res = await fetch(`${API_BASE}/api/prompts/templates/${toolId}`);
    if (!res.ok) throw new Error("Failed to fetch template");
    const data = await res.json();
    return data.template;
}

export async function fetchBrandPromptOverrides(brandId: string): Promise<Record<string, string>> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/prompts`);
    if (!res.ok) throw new Error("Failed to fetch overrides");
    const data = await res.json();
    return data.overrides;
}

export async function setBrandPromptOverride(brandId: string, toolId: string, template: string): Promise<void> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/prompts/${toolId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ template }),
    });
    if (!res.ok) throw new Error("Failed to save prompt override");
}

export async function deleteBrandPromptOverride(brandId: string, toolId: string): Promise<void> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/prompts/${toolId}`, {
        method: "DELETE",
    });
    if (!res.ok) throw new Error("Failed to delete prompt override");
}

export async function previewPrompt(brandId: string, toolId: string, extraVariables?: Record<string, string>): Promise<string> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/prompts/${toolId}/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ extra_variables: extraVariables || {} }),
    });
    if (!res.ok) throw new Error("Failed to preview prompt");
    const data = await res.json();
    return data.prompt;
}

// ══════════════════════════════════════════════════════════════
//  Action Library
// ══════════════════════════════════════════════════════════════

export interface ActionPreset {
    name: string;
    prompt: string;
}

export interface ActionCategory {
    id: string;
    label: string;
    actions: ActionPreset[];
}

export async function fetchBrandActions(brandId: string): Promise<{ categories: ActionCategory[] }> {
    const res = await fetch(`${API_BASE}/api/brands/${brandId}/actions`);
    if (!res.ok) throw new Error("Failed to fetch brand actions");
    return res.json();
}

// ══════════════════════════════════════════════════════════════
//  Generic Tool Prompt Execution
// ══════════════════════════════════════════════════════════════

export async function generateToolPrompt(
    brandId: string,
    toolId: string,
    userMessage?: string,
    extraVariables?: Record<string, string>,
): Promise<{ result: unknown; raw?: boolean }> {
    const res = await fetch(`${API_BASE}/api/tools/generate-prompt`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            brandId,
            toolId,
            userMessage: userMessage || "",
            extraVariables: extraVariables || {},
        }),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || `Prompt generation failed (${res.status})`);
    }
    return res.json();
}

// ══════════════════════════════════════════════════════════════
//  Video Concat (FFmpeg)
// ══════════════════════════════════════════════════════════════

export interface ConcatResult {
    video_url: string;
    duration: number;
    size_bytes: number;
    num_segments: number;
}

export async function overlayAudio(videoUrl: string, audioUrl: string): Promise<{ video_url: string; duration: number }> {
    const res = await fetch(`${API_BASE}/api/video/overlay-audio`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ video_url: videoUrl, audio_url: audioUrl }),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error(typeof err.detail === "string" ? err.detail : "Audio overlay failed");
    }
    return res.json();
}

export async function concatVideos(
    videoUrls: string[],
    scripts?: Array<{ text: string }>,
    addSubtitles: boolean = true,
    subtitleEngine: "auto" | "remotion" | "ffmpeg" | "none" = "auto",
    backgroundMusicUrl?: string,
    /** Recortes del editor, alineados con videoUrls: {start, end} en segundos del clip, o null. */
    trims?: Array<{ start: number; end: number } | null>,
): Promise<ConcatResult> {
    return runBackendJob("video-concat", {
        video_urls: videoUrls,
        scripts: scripts || null,
        add_subtitles: addSubtitles,
        subtitle_engine: subtitleEngine,
        background_music_url: backgroundMusicUrl || null,
        trims: trims || null,
    }, "No se pudo armar el video");
}

/** Graba la capa de texto del editor sobre un video (Remotion, mismo componente que la
 *  vista previa: components/workspace/TextLayer.tsx). Tarda ~2× la duración del video. */
export async function renderTextOverlay(params: {
    videoUrl: string;
    blocks: unknown[];
    theme: { headline: string; body: string; accent: string; accentInk: string };
    fontFamilies: string[];
    fontUrls: string[];
}): Promise<{ video_url: string; duration: number }> {
    return runBackendJob("text-overlay", {
        video_url: params.videoUrl,
        blocks: params.blocks,
        theme: params.theme,
        font_families: params.fontFamilies,
        font_urls: params.fontUrls,
    }, "No se pudieron grabar los textos");
}

// ══════════════════════════════════════════════════════════════
//  HeyGen Avatar 4 (via Fal) — Talking Head Video
// ══════════════════════════════════════════════════════════════

export async function createHeyGenAvatar4(opts: {
    image_url: string;
    prompt?: string;
    voice?: string;
    audio_url?: string;
    expression?: string;
    talking_style?: string;
    aspect_ratio?: string;
    resolution?: string;
}): Promise<{ request_id: string }> {
    const res = await fetch(`${API_BASE}/api/heygen-avatar4/create`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(opts),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || `HeyGen Avatar4 failed (${res.status})`);
    }
    return res.json();
}

export async function pollHeyGenAvatar4(requestId: string): Promise<{
    status: string;
    video_url?: string;
    error?: string;
}> {
    const POLL_INTERVAL = 5000;
    const MAX_POLLS = 300; // 25 minutes max — HeyGen can be slow in queue

    for (let i = 0; i < MAX_POLLS; i++) {
        const statusRes = await fetch(`${API_BASE}/api/heygen-avatar4/status/${requestId}`);
        if (!statusRes.ok) throw new Error("Failed to check HeyGen Avatar4 status");
        const statusData = await statusRes.json();

        if (statusData.status === "completed") {
            const resultRes = await fetch(`${API_BASE}/api/heygen-avatar4/result/${requestId}`);
            if (!resultRes.ok) throw new Error("Failed to fetch HeyGen Avatar4 result");
            const resultData = await resultRes.json();
            return { status: "completed", video_url: resultData.video_url };
        }

        if (statusData.status === "failed") {
            return { status: "failed", error: statusData.error || "HeyGen Avatar4 failed" };
        }

        // Log progress every 10 polls (~50s)
        if (i % 10 === 0 && i > 0) {
            console.log(`[heygen-avatar4] Still waiting... poll ${i}/${MAX_POLLS}, status: ${statusData.status}`);
        }

        await new Promise((r) => setTimeout(r, POLL_INTERVAL));
    }

    throw new Error("HeyGen Avatar4 timed out after 25 minutes");
}

// ══════════════════════════════════════════════════════════════
//  Sync Lipsync V3 (video + audio → lipsync video, via Fal)
// ══════════════════════════════════════════════════════════════

export async function createSyncLipsync(opts: {
    video_url: string;
    audio_url: string;
    sync_mode?: string;
}): Promise<{ request_id: string }> {
    const res = await fetch(`${API_BASE}/api/synclipsync/create`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(opts),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error((typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail)) || `SyncLipsync failed (${res.status})`);
    }
    return res.json();
}

export async function pollSyncLipsync(requestId: string): Promise<{
    status: string;
    video_url?: string;
    error?: string;
}> {
    const POLL_INTERVAL = 4000;
    const MAX_POLLS = 150; // 10 minutes max

    for (let i = 0; i < MAX_POLLS; i++) {
        const statusRes = await fetch(`${API_BASE}/api/synclipsync/status/${requestId}`);
        if (!statusRes.ok) throw new Error("Failed to check SyncLipsync status");
        const statusData = await statusRes.json();

        if (statusData.status === "completed") {
            const resultRes = await fetch(`${API_BASE}/api/synclipsync/result/${requestId}`);
            if (!resultRes.ok) throw new Error("Failed to fetch SyncLipsync result");
            const resultData = await resultRes.json();
            return { status: "completed", video_url: resultData.video_url };
        }

        if (statusData.status === "failed") {
            return { status: "failed", error: statusData.error || "SyncLipsync failed" };
        }

        await new Promise((r) => setTimeout(r, POLL_INTERVAL));
    }

    throw new Error("SyncLipsync timed out after 10 minutes");
}

// ══════════════════════════════════════════════════════════════
//  System Voices
// ══════════════════════════════════════════════════════════════

export interface SystemVoice {
    id: string;
    name: string;
    language: string;
    gender: string;
}

export async function fetchSystemVoices(): Promise<SystemVoice[]> {
    const res = await fetch(`${API_BASE}/api/voices/system`);
    if (!res.ok) return [];
    const data = await res.json();
    return data.voices || [];
}

/** Preset de iluminación del sistema — disponible para todas las marcas. */
export interface LightingPreset {
    id: string;
    name: string;
    /** Fragmento de prompt que describe esta luz. Es lo que se inyecta al generar. */
    prompt: string;
    imageUrl: string;
}

/** Presets de iluminación globales. Fail-open: si falla, devuelve lista vacía y la
 *  UI simplemente no ofrece presets — no rompe la generación. */
export async function fetchSystemLighting(): Promise<LightingPreset[]> {
    try {
        const res = await fetch(`${API_BASE}/api/system/lighting`);
        if (!res.ok) return [];
        const data = await res.json();
        return data.presets || [];
    } catch {
        return [];
    }
}

export type PoseGender = "mujer" | "hombre";
export type PosePlano = "cuerpo-entero" | "medio" | "inferior" | "detalle";

/** Pose curada de Coevo (maniquí gris): se copia postura y encuadre, nunca la ropa. */
export interface SystemPose {
    id: string;
    gender: PoseGender;
    plano: PosePlano;
    name: string;
    imageUrl: string;
    /** Tomas del Ecommerce Pack donde encaja (ej. `model_medium`). */
    shots: string[];
    /** "madera" = muñeco articulado, a rehacer como maniquí (catalog-poses-quality 1.1). */
    style: "maniqui" | "madera";
}

/** Poses curadas para todas las marcas. Fail-open como la luz: sin poses, no rompe nada. */
export async function fetchSystemPoses(
    filter: { gender?: PoseGender; plano?: PosePlano; shot?: string } = {},
): Promise<SystemPose[]> {
    try {
        const q = new URLSearchParams(
            Object.entries(filter).filter(([, v]) => v) as [string, string][],
        );
        const res = await fetch(`${API_BASE}/api/system/poses?${q}`);
        if (!res.ok) return [];
        const data = await res.json();
        return data.poses || [];
    } catch {
        return [];
    }
}

// ══════════════════════════════════════════════════════════════
//  TikTok / Apify
// ══════════════════════════════════════════════════════════════

export interface TikTokVideo {
    url: string;
    download_url: string;
    thumbnail_url: string;
    author: string;
    description: string;
    likes: number;
    comments: number;
    shares: number;
    plays: number;
    duration: number;
    created_at: string;
}

// ══════════════════════════════════════════════════════════════
//  Instagram Scraper (via Apify)
// ══════════════════════════════════════════════════════════════

export interface InstagramPost {
    url: string;
    type: "carousel" | "image" | "video";
    shortCode: string;
    thumbnail: string;
    slides: Array<{ url: string; originalUrl?: string; local?: boolean; alt?: string }>;
    videoUrl?: string;
    caption: string;
    username: string;
    likesCount: number;
    commentsCount: number;
    timestamp?: string;
    alt?: string;
}

export async function scrapeInstagramPost(url: string): Promise<InstagramPost> {
    const res = await fetch(`${API_BASE}/api/integrations/instagram/scrape`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Failed to scrape Instagram post" }));
        throw new Error(typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail));
    }
    return res.json();
}

export interface InstagramSlideNarrative {
    slide: number;
    role: string;
    describes: string;
    text_seen: string;
    adapted_for_brand?: {
        visual?: string;
        text?: string;
    };
}

export interface InstagramReplicationResult {
    scraped: InstagramPost;
    narrative: InstagramSlideNarrative[];
    brief: string;
    numSlides: number;
    platform: "instagram";
    sourceUsername: string;
    sourceUrl: string;
}

export async function replicateInstagramCarousel(url: string, brandId: string): Promise<InstagramReplicationResult> {
    const res = await fetch(`${API_BASE}/api/integrations/instagram/replicate-analysis`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, brandId }),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Replicate analysis failed" }));
        throw new Error(typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail));
    }
    return res.json();
}

export async function getTikTokTopVideos(profileUrl: string, limit = 10): Promise<TikTokVideo[]> {
    const res = await fetch(`${API_BASE}/api/tiktok/top-videos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile_url: profileUrl, limit }),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error(err.detail || "TikTok profile scrape failed");
    }
    const data = await res.json();
    return data.videos as TikTokVideo[];
}

// ── Entregas (backend/routers/deliveries.py · studio-v2 P.3) ────────────────

export type DeliveryStatus = "en_revision" | "cambios" | "aprobada";
export interface DeliveryItem {
    id: string; url: string; kind: "image" | "video"; label: string; poster?: string | null; rejected?: boolean;
    /** Versión de una sola lámina: en qué ronda cambió y qué lámina reemplazó (las demás pasaron iguales). */
    changed?: number; prev?: string;
    /** Copia para ver en el navegador cuando el original no se puede (ej. ProRes con transparencia). */
    preview?: string | null;
    /** Copias livianas de una imagen: `view` en la grilla, `large` abierta. `url` es el original, para descargar. */
    view?: string; large?: string;
    /** Ancho y alto, para reservarle el lugar antes de que cargue. */
    w?: number; h?: number;
    /** Storyboard (changes/storyboard-y-mesas): número de cuadro, clip, tiempo, qué pasa y su estado. */
    frame?: number; clip?: string | null; time?: string | null; caption?: string | null;
    state?: "ok" | "cambio";
    /** De qué mesa vino la imagen en uso, y las que estuvieron antes en este cuadro. */
    from?: { mesaId: string; mesa: string; itemId: string; by?: string; at?: string };
    variants?: { url: string; kind?: string; at?: string }[];
}
export interface DeliveryComment {
    id: string; itemId: string | null; x: number | null; y: number | null; text: string;
    author: string | null; internal: boolean; round: number; resolvedAt: string | null; createdAt: string | null;
    /** Lo escribió alguien del cliente (si no, Coevo). */
    byClient?: boolean;
    /** Imágenes de referencia adjuntas («así, como esta»). */
    refs?: { url: string; name: string }[];
    /** Tipo de corrección: lo que se repite 3 veces se vuelve regla de la marca (brand-integrations §4). */
    kind?: DeliveryCommentKind | null;
    /** Nota de voz: el texto es su transcripción. */
    audioUrl?: string | null;
}
export type DeliveryCommentKind = "texto" | "color" | "encuadre" | "tono" | "dato" | "imagen" | "otro";
/** Dónde está la pieza en el circuito (brand-integrations §3). */
export type DeliveryPhase = "en_desarrollo" | "por_revisar" | "lista" | "en_postiz" | "publicada" | "pausada" | "descartada";
export interface DeliverySummary {
    id: string; brandId: string; title: string; kind: string; status: DeliveryStatus; round: number;
    /** interna: sólo el equipo · cliente: ya se le mandó (studio-v2 §11). */
    visibility: "interna" | "cliente"; sentAt: string | null;
    /** Agrupación: mes (de la fecha) › campaña (opcional) › etapa (opcional, ej. "01 Fotos"). */
    campaignId: string | null; campaignName: string | null; stage: string | null;
    /** Aprobada: cuántas láminas quedaron (el cliente puede decir «esta no»). */
    approvedItems: number | null;
    items: number; cover: string | null; openComments: number; createdBy: string | null;
    approvedBy: string | null; approvedAt: string | null; createdAt: string | null; updatedAt: string | null;
    /** El ángulo de la estrategia al que responde, y su fase en el circuito. */
    angle?: string | null; phase?: DeliveryPhase; publishState?: string | null;
    scheduledAt?: string | null; publishedAt?: string | null;
    /** Redes donde sale (con Postiz, cada una es un canal de la marca). */
    channels?: Channel[];
}
export const CHANNELS = [
    { id: "instagram", label: "Instagram" }, { id: "tiktok", label: "TikTok" }, { id: "linkedin", label: "LinkedIn" },
    { id: "youtube", label: "YouTube" }, { id: "facebook", label: "Facebook" }, { id: "x", label: "X" }, { id: "threads", label: "Threads" },
] as const;
export type Channel = typeof CHANNELS[number]["id"];
export interface Delivery extends Omit<DeliverySummary, "items"> {
    items: DeliveryItem[]; source: { url: string; name: string } | null; note: string | null;
    template: string | null; comments: DeliveryComment[];
    /** Versiones anteriores (la más vieja primero), para comparar con la actual. */
    history?: Array<{ round: number; items: DeliveryItem[]; note: string | null; sentAt: string | null; at: string }>;
    /** Cómo se hizo y cómo le fue. Sólo llegan en la vista del equipo. */
    ficha?: string | null;
    results?: string | null;
    /** Con qué formato de la marca se hizo. */
    formatId?: string | null;
    /** Los anuncios que salieron de esta entrega, con sus números (pantalla Pauta). */
    ads?: Array<AdRow & { testName: string }>;
}

/** `vista: "cliente"` = sólo lo mandado al cliente y sin comentarios internos. */
export type DeliveryView = "cliente" | undefined;
const vistaQ = (v: DeliveryView) => (v ? `?vista=${v}` : "");

/** Link para bajar lo aprobado (studio-v2 4.4): una entrega, un proyecto («sin» = sin proyecto) o todo, en un zip.
 *  Con `pieza`, o si la entrega tiene una sola, baja el archivo tal cual (mp4, jpg). */
export function approvedZipUrl(brandId: string, opts: { entrega?: string; proyecto?: string; pieza?: string } = {}): string {
    const q = new URLSearchParams();
    if (opts.entrega) q.set("entrega", opts.entrega);
    if (opts.pieza) q.set("pieza", opts.pieza);
    if (opts.proyecto) q.set("proyecto", opts.proyecto);
    const qs = q.toString();
    return backendUrl(`/api/brands/${encodeURIComponent(brandId)}/deliveries/aprobadas${qs ? `?${qs}` : ""}`);
}

export async function listDeliveries(brandId: string, vista?: DeliveryView): Promise<DeliverySummary[]> {
    return editorJson(await fetch(`${API_BASE}/api/brands/${encodeURIComponent(brandId)}/deliveries${vistaQ(vista)}`), "No se pudieron cargar las entregas");
}

export async function getDelivery(id: string, vista?: DeliveryView): Promise<Delivery> {
    return editorJson(await fetch(`${API_BASE}/api/deliveries/${encodeURIComponent(id)}${vistaQ(vista)}`), "No se pudo abrir la entrega");
}

/** Mandar al cliente: desde ahí la ve (sin los comentarios internos). */
export async function sendDelivery(id: string): Promise<Delivery> {
    return editorJson(await fetch(`${API_BASE}/api/deliveries/${encodeURIComponent(id)}/send`, { method: "POST" }), "No se pudo mandar");
}

/** Cloudflare no deja pasar pedidos de más de 100 MB (plan gratis). */
export const MAX_UPLOAD_MB = 95;
export function tooBig(files: File[]): File | undefined {
    return files.find((f) => f.size > MAX_UPLOAD_MB * 1024 * 1024);
}

/** Subida con progreso (fetch no lo da). `onProgress` recibe 0–1. */
export function uploadWithProgress<T>(url: string, form: FormData, what: string, onProgress?: (p: number) => void): Promise<T> {
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", url);
        xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); };
        xhr.onload = () => {
            let body: { detail?: unknown } | null = null;
            try { body = JSON.parse(xhr.responseText); } catch { /* no es JSON */ }
            if (xhr.status >= 200 && xhr.status < 300) return resolve(body as T);
            if (xhr.status === 413) return reject(new Error(`Es muy pesado para subir (máximo ${MAX_UPLOAD_MB} MB por envío). Mandalo por link.`));
            reject(new Error((typeof body?.detail === "string" && body.detail) || `${what} (${xhr.status})`));
        };
        xhr.onerror = () => reject(new Error(`${what}: se cortó la conexión. Probá de nuevo.`));
        xhr.send(form);
    });
}

export async function createDelivery(brandId: string, title: string, files: File[], source?: File | null, onProgress?: (p: number) => void,
    group?: { campaignId?: string | null; stage?: string | null }): Promise<Delivery> {
    const big = tooBig([...files, ...(source ? [source] : [])]);
    if (big) throw new Error(`«${big.name}» pesa más de ${MAX_UPLOAD_MB} MB: subilo comprimido o mandalo por link.`);
    const form = new FormData();
    form.append("title", title);
    form.append("kind", files.some((f) => f.type.startsWith("video/")) && files.length === 1 ? "video" : "carrusel");
    files.forEach((f) => form.append("files", f));
    if (source) form.append("source", source);
    if (group?.campaignId) form.append("campaignId", group.campaignId);
    if (group?.stage) form.append("stage", group.stage);
    return uploadWithProgress(`${API_BASE}/api/brands/${encodeURIComponent(brandId)}/deliveries`, form, "No se pudo subir la entrega", onProgress);
}

/** Un cuadro de storyboard al crearlo: la imagen y, opcionales, a qué clip pertenece, el tiempo y qué pasa. */
export interface StoryboardFrameIn { file: File; clip?: string; time?: string; caption?: string }
/** Storyboard nuevo de una campaña (equipo): los cuadros EN ORDEN. Nace interno; el cliente lo ve recién cuando se manda. */
export async function createStoryboard(brandId: string, campaignId: string, title: string, frames: StoryboardFrameIn[], onProgress?: (p: number) => void): Promise<Delivery> {
    const big = tooBig(frames.map((f) => f.file));
    if (big) throw new Error(`«${big.name}» pesa más de ${MAX_UPLOAD_MB} MB: subilo comprimido.`);
    const form = new FormData();
    form.append("title", title);
    form.append("kind", "storyboard");
    form.append("campaignId", campaignId);
    form.append("frames", JSON.stringify(frames.map((f) => ({ clip: f.clip?.trim() || "", time: f.time?.trim() || "", caption: f.caption?.trim() || "" }))));
    frames.forEach((f) => form.append("files", f.file));
    return uploadWithProgress(`${API_BASE}/api/brands/${encodeURIComponent(brandId)}/deliveries`, form, "No se pudo crear el storyboard", onProgress);
}

/** Sumar cuadros al final de un storyboard que ya existe (siguen la numeración). */
export async function addStoryboardFrames(deliveryId: string, frames: StoryboardFrameIn[], onProgress?: (p: number) => void): Promise<Delivery> {
    const big = tooBig(frames.map((f) => f.file));
    if (big) throw new Error(`«${big.name}» pesa más de ${MAX_UPLOAD_MB} MB: subilo comprimido.`);
    const form = new FormData();
    form.append("frames", JSON.stringify(frames.map((f) => ({ clip: f.clip?.trim() || "", time: f.time?.trim() || "", caption: f.caption?.trim() || "" }))));
    frames.forEach((f) => form.append("files", f.file));
    return uploadWithProgress(`${API_BASE}/api/deliveries/${encodeURIComponent(deliveryId)}/items`, form, "No se pudieron sumar los cuadros", onProgress);
}

/** Nueva versión (equipo): reemplaza las láminas; la anterior queda para comparar. `note` = qué cambiamos (lo ve el cliente). */
/** `replace`: ids de las láminas que cambian (una por archivo); el resto pasa igual a la versión nueva. */
export async function newDeliveryRound(id: string, files: File[], note: string, onProgress?: (p: number) => void, replace?: string[]): Promise<Delivery> {
    const big = tooBig(files);
    if (big) throw new Error(`«${big.name}» pesa más de ${MAX_UPLOAD_MB} MB: subilo comprimido o mandalo por link.`);
    const form = new FormData();
    files.forEach((f) => form.append("files", f));
    if (note.trim()) form.append("note", note.trim());
    if (replace?.length) form.append("replace", replace.join("|"));
    return uploadWithProgress(`${API_BASE}/api/deliveries/${encodeURIComponent(id)}/round`, form, "No se pudo subir la versión nueva", onProgress);
}
/** Sumar láminas a la ronda actual (equipo): otra imagen al lado, o la versión corregida de una. */
export async function addDeliveryItems(id: string, files: File[], onProgress?: (p: number) => void): Promise<Delivery> {
    const big = tooBig(files);
    if (big) throw new Error(`«${big.name}» pesa más de ${MAX_UPLOAD_MB} MB: subilo comprimido o mandalo por link.`);
    const form = new FormData();
    files.forEach((f) => form.append("files", f));
    return uploadWithProgress(`${API_BASE}/api/deliveries/${encodeURIComponent(id)}/items`, form, "No se pudieron sumar las láminas", onProgress);
}
export async function deleteDeliveryItem(id: string, itemId: string): Promise<Delivery> {
    return editorJson(await fetch(`${API_BASE}/api/deliveries/${encodeURIComponent(id)}/items/${encodeURIComponent(itemId)}`, { method: "DELETE" }), "No se pudo sacar la lámina");
}
/** Equipo: un comentario pasa a «lo ve el cliente» (internal=false) o «sólo el equipo» (true). */
export async function setDeliveryCommentInternal(id: string, commentId: string, internal: boolean): Promise<void> {
    await editorJson(await fetch(`${API_BASE}/api/deliveries/${encodeURIComponent(id)}/comments/${encodeURIComponent(commentId)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ internal }),
    }), "No se pudo cambiar quién lo ve");
}
/** Borrar un comentario (y su punto). El cliente sólo puede borrar los suyos. */
export async function deleteDeliveryComment(id: string, commentId: string): Promise<void> {
    await editorJson(await fetch(`${API_BASE}/api/deliveries/${encodeURIComponent(id)}/comments/${encodeURIComponent(commentId)}`, { method: "DELETE" }), "No se pudo borrar el comentario");
}
/** Borrar un proyecto: sus entregas quedan sin proyecto (no se borran). */
export async function deleteProject(campaignId: string): Promise<void> {
    await editorJson(await fetch(`${API_BASE}/api/proyectos/${encodeURIComponent(campaignId)}`, { method: "DELETE" }), "No se pudo borrar el proyecto");
}

export async function setDeliveryStatus(id: string, status: DeliveryStatus): Promise<Delivery> {
    return editorJson(await fetch(`${API_BASE}/api/deliveries/${encodeURIComponent(id)}/status`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }),
    }), "No se pudo cambiar el estado");
}

export async function addDeliveryComment(id: string, c: { text: string; itemId?: string | null; x?: number | null; y?: number | null; asClient?: boolean }): Promise<DeliveryComment> {
    return editorJson(await fetch(`${API_BASE}/api/deliveries/${encodeURIComponent(id)}/comments`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(c),
    }), "No se pudo guardar el comentario");
}

/** Nota de voz: el backend la transcribe y la clasifica; vuelve como comentario. */
export async function addDeliveryVoiceComment(id: string, audio: Blob, c: { itemId?: string | null; x?: number | null; y?: number | null; asClient?: boolean }): Promise<DeliveryComment> {
    const form = new FormData();
    const ext = audio.type.includes("mp4") ? "m4a" : audio.type.includes("ogg") ? "ogg" : "webm";
    form.append("audio", audio, `nota.${ext}`);
    if (c.itemId) form.append("itemId", c.itemId);
    if (c.x != null) form.append("x", String(c.x));
    if (c.y != null) form.append("y", String(c.y));
    form.append("asClient", c.asClient ? "true" : "false");
    return editorJson(await fetch(`${API_BASE}/api/deliveries/${encodeURIComponent(id)}/comments/audio`, { method: "POST", body: form }), "No se pudo guardar la nota de voz");
}

/** Equipo: ángulo, pausa/descarte y fecha prevista. Sólo cambia lo que viene; una fecha no publica nada. */
export async function setDeliveryPlan(id: string, p: { angle?: string; publishState?: "" | "pausada" | "descartada"; scheduledAt?: string | null; channels?: Channel[] }): Promise<Delivery> {
    return editorJson(await fetch(`${API_BASE}/api/deliveries/${encodeURIComponent(id)}/plan`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(p),
    }), "No se pudo guardar el plan");
}

// ── Plan y aprendizaje (brand-integrations §3.5 y §4) ─────────────────────────
export interface PlanItem { id: string; title: string; angle: string | null; channels: Channel[]; scheduledAt: string | null; phase: DeliveryPhase; problems: string[] }
export interface PlanConfirm { items: PlanItem[]; ready: number; scheduled: number; pending: null | "postiz" | "postiz-sin-construir"; postiz: boolean }
/** `preview`: sólo el resumen. Sin Postiz conectado vuelve `pending: "postiz"` y no cambia nada. */
export async function confirmPlan(brandId: string, start: Date, end: Date, preview = false): Promise<PlanConfirm> {
    return editorJson(await fetch(`${API_BASE}/api/brands/${encodeURIComponent(brandId)}/plan/confirm${preview ? "?preview=true" : ""}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ start: start.toISOString(), end: end.toISOString() }),
    }), "No se pudo confirmar");
}
export interface BrandLearning {
    kinds: { kind: string; count: number; examples: { text: string; delivery: string | null; byClient: boolean; image: string | null; x: number | null; y: number | null }[] }[];
    candidates: BrandLearning["kinds"];
    angles: { angle: string | null; pieces: number; approved: number; firstTime: number; rounds: number; covers: { id: string; url: string | null; title: string }[] }[];
    metrics: null;
}
export async function getBrandLearning(brandId: string): Promise<BrandLearning> {
    return editorJson(await fetch(`${API_BASE}/api/brands/${encodeURIComponent(brandId)}/aprendizaje`), "No se pudo cargar el aprendizaje");
}

/** Adjuntar imágenes de referencia a un comentario (hasta 4). */
export async function addDeliveryCommentRefs(id: string, commentId: string, files: File[]): Promise<DeliveryComment> {
    const big = tooBig(files);
    if (big) throw new Error(`«${big.name}» pesa más de ${MAX_UPLOAD_MB} MB.`);
    const form = new FormData();
    files.forEach((f) => form.append("files", f));
    return editorJson(await fetch(`${API_BASE}/api/deliveries/${encodeURIComponent(id)}/comments/${encodeURIComponent(commentId)}/refs`, { method: "POST", body: form }), "No se pudo subir la referencia");
}

export async function toggleDeliveryComment(id: string, commentId: string): Promise<DeliveryComment> {
    return editorJson(await fetch(`${API_BASE}/api/deliveries/${encodeURIComponent(id)}/comments/${encodeURIComponent(commentId)}/resolve`, { method: "POST" }), "No se pudo actualizar el comentario");
}

/** Una corrida terminada de una tool → entrega interna para revisar (changes/modulos 1.1).
 *  Mandarla dos veces devuelve la misma entrega (`already`). */
export async function deliverGeneration(genId: string): Promise<{ deliveryId: string; already: boolean }> {
    return editorJson(await fetch(`${API_BASE}/api/generations/${encodeURIComponent(genId)}/deliver`, { method: "POST" }),
        "No se pudo mandar a Entregas");
}
/** Las piezas aprobadas de una campaña → una entrega interna (modulos C.5). Devuelve las piezas con su `deliveryId`. */
export async function deliverCampaign(campaignId: string, pieceIds: string[]): Promise<{ deliveryId: string; count: number; pieces: CampaignPiece[] }> {
    return editorJson(await fetch(`${API_BASE}/api/campaigns/${encodeURIComponent(campaignId)}/deliver`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pieceIds }),
    }), "No se pudo mandar a Entregas");
}
/** La ficha de la pieza y «Cómo le fue» (equipo). Lo que no se pasa no se toca. */
export async function saveDeliveryFicha(id: string, patch: { ficha?: string; results?: string }): Promise<Delivery> {
    return editorJson(await fetch(`${API_BASE}/api/deliveries/${encodeURIComponent(id)}/ficha`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch),
    }), "No se pudo guardar la ficha");
}
export async function deleteDelivery(id: string): Promise<void> {
    await editorJson(await fetch(`${API_BASE}/api/deliveries/${encodeURIComponent(id)}`, { method: "DELETE" }), "No se pudo borrar la entrega");
}

// ── Previews de tools (Producción, studio-v2) ────────────────────────────────

export interface ToolPreview { toolId: string; brandId: string | null; url: string; kind: "video" | "image"; title: string | null; own: boolean; poster: string | null }

/** La última pieza de cada tool: de esta marca si tiene, si no de otra. */
export async function fetchToolPreviews(brandId?: string): Promise<Record<string, ToolPreview>> {
    const res = await fetch(`${API_BASE}/api/tool-previews${brandId ? `?brandId=${encodeURIComponent(brandId)}` : ""}`);
    if (!res.ok) return {};
    return (await res.json()).previews ?? {};
}

// ── Accesos (backend/routers/users.py · studio-v2 §3) ────────────────────────

export type Role = "admin" | "equipo" | "cliente";
export interface Me {
    email: string | null; name?: string | null; role: Role | null;
    /** null = todas (equipo/admin). */
    brands: Array<{ id: string; name: string; canApprove: boolean; canInvite: boolean }> | null;
    /** Lo gastado este mes en generación y el tope (null = sin tope). */
    spend?: { spent: number; cap: number | null };
}
export interface StudioUser {
    id: string; email: string; name: string | null; role: Role; disabled: boolean; fromEnv: boolean;
    brands: Array<{ id: string; canApprove: boolean; canInvite?: boolean }>;
    /** Tope del mes en USD (null = sin tope) y lo gastado este mes. */
    spendCap: number | null; spentMonth: number;
}
export interface StudioUserIn { email: string; name?: string | null; role: Role; brands: Array<{ id: string; canApprove: boolean; canInvite?: boolean }>; disabled?: boolean; spendCap?: number | null }

// Gasto por persona: cada operación paga se le anota a quien está logueado (services/spend.py).
onSpend((op) => {
    let brandId: string | null = null;
    try { brandId = localStorage.getItem("coevo-active-brand-id"); } catch { /* sin storage */ }
    fetch(`${API_BASE}/api/spend`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...op, brandId }) }).catch(() => {});
});

export async function fetchMe(): Promise<Me> {
    return editorJson(await fetch(`${API_BASE}/api/me`), "No se pudo leer tu usuario");
}
export async function listUsers(): Promise<StudioUser[]> {
    return editorJson(await fetch(`${API_BASE}/api/users`), "No se pudieron cargar los accesos");
}
export async function createUser(u: StudioUserIn): Promise<StudioUser> {
    return editorJson(await fetch(`${API_BASE}/api/users`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(u) }), "No se pudo dar el acceso");
}
export async function updateUser(id: string, u: StudioUserIn): Promise<StudioUser> {
    return editorJson(await fetch(`${API_BASE}/api/users/${encodeURIComponent(id)}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(u) }), "No se pudo guardar");
}

// La gente de una marca: el contacto principal (canInvite) suma y saca a su equipo.
export interface BrandPerson { id: string; email: string; name: string | null; canApprove: boolean; canInvite: boolean; isMe: boolean }

export async function listBrandPeople(brandId: string): Promise<BrandPerson[]> {
    return editorJson(await fetch(`${API_BASE}/api/brands/${encodeURIComponent(brandId)}/people`), "No se pudo cargar tu equipo");
}
export async function addBrandPerson(brandId: string, p: { email: string; name?: string; canApprove: boolean }): Promise<BrandPerson> {
    return editorJson(await fetch(`${API_BASE}/api/brands/${encodeURIComponent(brandId)}/people`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(p) }), "No se pudo sumar");
}
export async function removeBrandPerson(brandId: string, userId: string): Promise<void> {
    await editorJson(await fetch(`${API_BASE}/api/brands/${encodeURIComponent(brandId)}/people/${encodeURIComponent(userId)}`, { method: "DELETE" }), "No se pudo sacar");
}

// ── Reporte del mes (backend/routers/reportes.py · studio-v2 O.9) ─────────────

export interface MonthReport {
    brand: string; month: string;
    production: {
        sent: number; approved: number; firstTry: number; withChanges: number; avgResponseDays: number | null;
        removedSlides: number; clientComments: number; materialSent: number;
        byProject: Array<{ project: string | null; sent: number; approved: number; changes: number }>;
    };
    reading: string; publishedAt: string | null;
    /** Resultados en redes (Postiz). Todavía null. */
    social: null;
}
export async function getReport(brandId: string, month: string): Promise<MonthReport> {
    return editorJson(await fetch(`${API_BASE}/api/brands/${encodeURIComponent(brandId)}/reporte?mes=${month}`), "No se pudo cargar el reporte");
}
export async function saveReport(brandId: string, month: string, body: { reading: string; publish?: boolean }): Promise<{ reading: string; publishedAt: string | null }> {
    return editorJson(await fetch(`${API_BASE}/api/brands/${encodeURIComponent(brandId)}/reporte?mes=${month}`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    }), "No se pudo guardar el reporte");
}

// ── Pauta (backend/routers/pauta.py · brand-integrations §6) ───────────────────

export type AdState = "por_cargar" | "activo" | "pausado";
export type AdChannel = "meta" | "chatgpt" | "linkedin" | "otro";
/** null = sin dato (no es cero). */
export interface AdNumbers {
    spend: number | null; reach: number | null; frequency: number | null; conversations: number | null;
    fatigued: boolean | null; qualified: number | null; calls: number | null;
}
export interface AdRow extends AdNumbers {
    id: string; testId: string; code: string; metaAdId: string | null; state: AdState;
    deliveryId: string | null; title: string | null; kind: string | null; cover: string | null;
    /** Cómo se tiene que llamar el anuncio en Meta para poder cruzarlo después. */
    metaName: string;
    costPerConversation: number | null; costPerCall: number | null; measuredAt: string | null; measuredBy: string | null;
}
export type AdStage = "cerrada" | "sin_empezar" | "mirar" | "en_curso" | "faltan_llamadas" | "seguir" | "cambiar" | "frenar";
export interface AdTest {
    id: string; brandId: string; name: string; channel: AdChannel; dailyUsd: number; days: number; budgetUsd: number; goalCalls: number;
    startsOn: string | null; diversity: "alta" | "media" | "baja" | null; learning: "aprendiendo" | "lista" | "limitada" | null;
    decision: string | null;
    /** Cuenta publicitaria de la marca en Meta: la que paga. Studio no cobra ni gasta. */
    accountId: string | null;
    verdict: { stage: AdStage; day: number | null; decideOn: string | null; handsOffUntil?: string };
    todo: Array<{ kind: string; text: string }>;
    totals: {
        spend: number | null; conversations: number | null; qualified: number | null; calls: number | null;
        costPerConversation: number | null; costPerQualified: number | null; costPerCall: number | null;
        /** Datos que todavía le faltan a algún anuncio que ya gastó: el total es parcial y no hay costo. */
        partial: Array<"conversations" | "qualified" | "calls">;
    };
    measuredAt: string | null; ads: AdRow[];
}
export interface ApprovedPiece { id: string; title: string; kind: string; cover: string | null }
export type AdTestInput = Partial<Pick<AdTest, "name" | "channel" | "dailyUsd" | "days" | "goalCalls" | "startsOn" | "decision" | "accountId">>;
export type AdInput = Partial<AdNumbers> & { code?: string; deliveryId?: string | null; state?: AdState };

const pautaCall = async <T,>(path: string, method: string, body: unknown, error: string): Promise<T> =>
    editorJson(await fetch(`${API_BASE}${path}`, {
        method, ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    }), error);

/** Las pruebas abiertas de todas las marcas (sólo equipo) y las marcas que no tienen ninguna. */
export interface AllPauta { tests: Array<AdTest & { brandName: string }>; idle: Array<{ id: string; name: string }> }
export const getAllPauta = () => pautaCall<AllPauta>("/api/pauta", "GET", undefined, "No se pudo cargar la pauta");
export const getPauta = (brandId: string) =>
    pautaCall<{ tests: AdTest[]; approved: ApprovedPiece[] }>(`/api/brands/${encodeURIComponent(brandId)}/pauta`, "GET", undefined, "No se pudo cargar la pauta");
export const createAdTest = (brandId: string, t: AdTestInput) =>
    pautaCall<AdTest>(`/api/brands/${encodeURIComponent(brandId)}/pauta`, "POST", t, "No se pudo crear la prueba");
export const updateAdTest = (id: string, t: AdTestInput) =>
    pautaCall<AdTest>(`/api/pauta/${encodeURIComponent(id)}`, "PATCH", t, "No se pudo guardar la prueba");
export const deleteAdTest = (id: string) =>
    pautaCall<{ ok: boolean }>(`/api/pauta/${encodeURIComponent(id)}`, "DELETE", undefined, "No se pudo borrar la prueba");
export const addAd = (testId: string, a: AdInput) =>
    pautaCall<AdTest>(`/api/pauta/${encodeURIComponent(testId)}/anuncios`, "POST", a, "No se pudo sumar la pieza");
export const updateAd = (id: string, a: AdInput) =>
    pautaCall<AdTest>(`/api/pauta/anuncios/${encodeURIComponent(id)}`, "PATCH", a, "No se pudieron guardar los números");
export const deleteAd = (id: string) =>
    pautaCall<AdTest>(`/api/pauta/anuncios/${encodeURIComponent(id)}`, "DELETE", undefined, "No se pudo sacar el anuncio");

// ── Importar referencias (backend/routers/importar.py · studio-v2 M.6) ─────────

export type PinterestDest = "moodboard" | "luz" | "locacion" | "pose";

/** Un tablero de Pinterest → moodboard (o luz, locación o pose) con nombre, en la marca o en un proyecto.
 *  Volver a traer el mismo tablero suma sólo los pines nuevos. */
export async function importPinterest(brandId: string, body: { url: string; board?: string; dest: PinterestDest; campaignId?: string | null }): Promise<{ board: string; added: number; skipped: number; failed: number }> {
    return editorJson(await fetch(`${API_BASE}/api/brands/${encodeURIComponent(brandId)}/import/pinterest`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    }), "No se pudo traer el tablero");
}

// ── Semáforo y ficha comercial (backend/routers/semaforo.py · studio-v2 O.7, sólo admin) ──

export interface SemaforoBrand {
    id: string; name: string; logo: string | null; color: "rojo" | "amarillo" | "verde"; reasons: string[];
    waiting: number; changes: number; unsent: number; newMaterial: number;
    approvedThisMonth: number; piecesPerMonth: number | null;
    costUsd: number; fee: number | null; currency: "ARS" | "USD" | null; margin: number | null; hasCommercial: boolean;
}
export interface Semaforo { usdArs: number | null; month: string; brands: SemaforoBrand[] }
export interface Commercial {
    fee: number | null; currency: "ARS" | "USD"; piecesPerMonth: number | null; services: string; since: string | null;
    contactName: string; contactEmail: string; contactPhone: string; billingName: string; billingTaxId: string; billingNotes: string;
}

export async function getSemaforo(): Promise<Semaforo> {
    return editorJson(await fetch(`${API_BASE}/api/semaforo`), "No se pudo cargar el semáforo");
}
export async function setUsdArs(usdArs: number | null): Promise<void> {
    await editorJson(await fetch(`${API_BASE}/api/semaforo/dolar`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usdArs }) }), "No se pudo guardar el dólar");
}
export async function getCommercial(brandId: string): Promise<Commercial> {
    return editorJson(await fetch(`${API_BASE}/api/brands/${encodeURIComponent(brandId)}/comercial`), "No se pudo cargar la ficha");
}
export async function saveCommercial(brandId: string, c: Commercial): Promise<Commercial> {
    return editorJson(await fetch(`${API_BASE}/api/brands/${encodeURIComponent(brandId)}/comercial`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(c) }), "No se pudo guardar la ficha");
}

// ── Agente de marca (backend/services/brand_agent.py · studio-v2 M.3) ─────────

export interface AgentStep { key: string; label: string; status: "pending" | "running" | "done" | "error" | "skipped"; note: string }
export interface AgentRun { status: "idle" | "running" | "done" | "error"; steps: AgentStep[]; error?: string | null; touched?: string[] }

export async function startBrandAgent(brandId: string, src: { web?: string; instagram?: string }): Promise<AgentRun> {
    return editorJson(await fetch(`${API_BASE}/api/brands/${encodeURIComponent(brandId)}/agente`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(src),
    }), "No se pudo arrancar el agente");
}
export async function getBrandAgent(brandId: string): Promise<AgentRun> {
    return editorJson(await fetch(`${API_BASE}/api/brands/${encodeURIComponent(brandId)}/agente`), "No se pudo leer el agente");
}
export async function approveBrandBlock(brandId: string, block: string): Promise<void> {
    await editorJson(await fetch(`${API_BASE}/api/brands/${encodeURIComponent(brandId)}/agente/aprobar/${block}`, { method: "POST" }), "No se pudo aprobar");
}

// ── Material que manda el cliente (backend/routers/inbox.py · studio-v2 §12/§15) ──

export interface InboxFile {
    url: string; name: string; kind: "image" | "video" | "pdf" | "other";
    /** Página de un PDF de marca: de qué PDF salió y qué número de página es. */
    fromPdf?: string; page?: number;
}
export interface InboxItem {
    id: string; brandId: string; campaignId: string | null; files: InboxFile[]; link: string | null; note: string | null;
    author: string | null; status: "nuevo" | "incorporado" | "descartado"; result: string | null; createdAt: string | null;
    /** Lo que propone el agente (services/inbox_agent.py); el equipo confirma o corrige. */
    proposal: InboxProposal | null;
}
export type InboxDest = "moodboard" | "luz" | "locacion" | "pose" | "plano" | "cara" | "prenda" | "producto" | "manual" | "carrusel";
/** La identidad que el agente leyó de un PDF de marca (sólo lo que el PDF dice). */
export interface PdfIdentity {
    contexto?: string; tono?: string[]; nunca?: string[]; estilo?: string; siempre?: string[]; nunca_visual?: string[];
    colores?: Array<{ name: string; hex: string; usage?: string }>; tipografias?: { headline?: string; body?: string };
}
export interface InboxProposal {
    status: "ok" | "error" | "sin_imagenes"; target?: string; why?: string;
    perFile?: Record<string, InboxDest>; discard?: string[]; error?: string;
    identity?: PdfIdentity; identityApplied?: string[];
}

/** Pasa a Marca, como propuesta, la identidad leída del PDF (sólo llena lo vacío). */
export async function applyInboxIdentity(id: string): Promise<{ touched: string[] }> {
    return editorJson(await fetch(`${API_BASE}/api/inbox/${encodeURIComponent(id)}/identidad`, { method: "POST" }), "No se pudo pasar la identidad a Marca");
}

export async function sendMaterial(brandId: string, m: { files: File[]; link?: string; note?: string }, onProgress?: (p: number) => void): Promise<InboxItem> {
    const big = tooBig(m.files);
    if (big) throw new Error(`«${big.name}» pesa más de ${MAX_UPLOAD_MB} MB. Subilo a Drive o WeTransfer y pegá el link.`);
    const total = m.files.reduce((n, f) => n + f.size, 0);
    if (total > MAX_UPLOAD_MB * 1024 * 1024) throw new Error(`Entre todos pesan más de ${MAX_UPLOAD_MB} MB. Mandalos en partes o por link.`);
    const form = new FormData();
    m.files.forEach((f) => form.append("files", f));
    if (m.link) form.append("link", m.link);
    if (m.note) form.append("note", m.note);
    return uploadWithProgress(`${API_BASE}/api/brands/${encodeURIComponent(brandId)}/inbox`, form, "No se pudo mandar", onProgress);
}
export async function listInbox(brandId: string): Promise<InboxItem[]> {
    return editorJson(await fetch(`${API_BASE}/api/brands/${encodeURIComponent(brandId)}/inbox`), "No se pudo cargar el material");
}
export async function incorporateInbox(id: string, body: { target: string; type: InboxDest; perFile?: Record<string, InboxDest>; discard?: string[] }): Promise<InboxItem> {
    return editorJson(await fetch(`${API_BASE}/api/inbox/${encodeURIComponent(id)}/incorporar`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    }), "No se pudo incorporar");
}
export async function proposeInbox(id: string): Promise<InboxItem> {
    return editorJson(await fetch(`${API_BASE}/api/inbox/${encodeURIComponent(id)}/proponer`, { method: "POST" }), "El agente no pudo proponer");
}
/** Guarda el link de lo recibido como referencia de la marca (Archivos) y lo da por resuelto. */
export async function saveInboxLink(id: string): Promise<InboxItem> {
    return editorJson(await fetch(`${API_BASE}/api/inbox/${encodeURIComponent(id)}/guardar-link`, { method: "POST" }), "No se pudo guardar el link");
}

export async function discardInbox(id: string): Promise<InboxItem> {
    return editorJson(await fetch(`${API_BASE}/api/inbox/${encodeURIComponent(id)}/descartar`, { method: "POST" }), "No se pudo descartar");
}

export async function setDeliveryGroup(id: string, g: { campaignId: string | null; stage: string | null; title?: string }): Promise<Delivery> {
    return editorJson(await fetch(`${API_BASE}/api/deliveries/${encodeURIComponent(id)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(g),
    }), "No se pudo guardar");
}
/** «Esta no» / «esta sí» en una lámina, antes de aprobar. */
/** Storyboard: aprobar un cuadro ("ok"), pedirle un cambio ("cambio") o volverlo a sin revisar (null). */
export async function setDeliveryFrameState(id: string, itemId: string, state: "ok" | "cambio" | null, vista?: DeliveryView): Promise<Delivery> {
    return editorJson(await fetch(`${API_BASE}/api/deliveries/${encodeURIComponent(id)}/items/${encodeURIComponent(itemId)}/state${vista ? `?vista=${vista}` : ""}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ state }),
    }), "No se pudo cambiar el cuadro");
}

export async function toggleDeliveryItem(id: string, itemId: string, vista?: DeliveryView): Promise<Delivery> {
    return editorJson(await fetch(`${API_BASE}/api/deliveries/${encodeURIComponent(id)}/items/${encodeURIComponent(itemId)}/toggle${vista ? `?vista=${vista}` : ""}`, { method: "POST" }), "No se pudo cambiar");
}

// ── Videos online (backend/routers/proyectos.py): subir clips → proyecto del editor ──

export interface ServerVideo { id: string; path: string; title: string; segments: number; cover: string | null; updatedAt: string }

export async function listServerVideos(brandId: string): Promise<ServerVideo[]> {
    return editorJson(await fetch(`${API_BASE}/api/brands/${encodeURIComponent(brandId)}/videos`), "No se pudieron cargar los videos");
}
export async function createServerVideo(brandId: string, title: string, size: { width: number; height: number }): Promise<{ id: string; path: string }> {
    const form = new FormData();
    form.append("title", title); form.append("width", String(size.width)); form.append("height", String(size.height));
    return editorJson(await fetch(`${API_BASE}/api/brands/${encodeURIComponent(brandId)}/videos`, { method: "POST", body: form }), "No se pudo crear el video");
}
/** Sube un clip (de a uno: Cloudflare corta en 100 MB por pedido). */
export async function addServerVideoClip(brandId: string, id: string, file: File, onProgress?: (p: number) => void): Promise<void> {
    if (file.size > MAX_UPLOAD_MB * 1024 * 1024) throw new Error(`«${file.name}» pesa más de ${MAX_UPLOAD_MB} MB: comprimilo antes de subirlo.`);
    const form = new FormData();
    form.append("file", file);
    await uploadWithProgress(`${API_BASE}/api/brands/${encodeURIComponent(brandId)}/videos/${encodeURIComponent(id)}/clips`, form, "No se pudo subir el clip", onProgress);
}

// ── Inicio del equipo (backend/routers/inicio.py) ─────────────────────────────
export interface InicioTask {
    kind: "cambios" | "material" | "esperando" | "sin_mandar"; urgency: number;
    brandId: string; brandName: string; title: string; detail: string; href: string; cover: string | null;
}
export interface InicioBrand {
    id: string; name: string; logo: string | null; group: "clientes" | "nuestras" | "prospectos"; plan?: boolean; loaded?: boolean; covers: string[];
    pieces: number; approvedThisMonth: number; waiting: number; changes: number; newMaterial: number;
    next: { title: string; at: string } | null; lastActivity: string | null;
}
export interface Inicio { today: InicioTask[]; todayTotal: number; brands: InicioBrand[] }
/** Con `brandId`, sólo lo que le toca a esa marca. */
export async function getInicio(brandId?: string): Promise<Inicio> {
    return editorJson(await fetch(`${API_BASE}/api/inicio${brandId ? `?marca=${encodeURIComponent(brandId)}` : ""}`), "No se pudo cargar el inicio");
}


// ── Mesas de una campaña (backend/routers/mesas.py · openspec/changes/storyboard-y-mesas, paso 3) ──

export interface MesaItem { id: string; url: string; kind: "image" | "video"; star: boolean; sent: { deliveryId: string; title?: string; frame: number; at?: string } | null }
export interface MesaTanda { id: string; prompt: string; author: string | null; via: "mano" | "claude" | "subida"; engine: string | null; createdAt: string | null; items: MesaItem[] }
export interface MesaSummary {
    id: string; brandId: string; campaignId: string; name: string; kind: "elemento" | "escena";
    items: number; covers: string[]; authors: string[]; updatedAt: string | null; createdAt: string | null;
}
export interface Mesa extends MesaSummary { campaignName: string | null; tandas: MesaTanda[] }

export async function listMesas(campaignId: string): Promise<MesaSummary[]> {
    return editorJson(await fetch(`${API_BASE}/api/campaigns/${encodeURIComponent(campaignId)}/mesas`), "No se pudieron cargar las mesas");
}
export async function createMesa(campaignId: string, name: string, kind: "elemento" | "escena"): Promise<Mesa> {
    return editorJson(await fetch(`${API_BASE}/api/campaigns/${encodeURIComponent(campaignId)}/mesas`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, kind }),
    }), "No se pudo crear la mesa");
}
export async function getMesa(id: string): Promise<Mesa> {
    return editorJson(await fetch(`${API_BASE}/api/mesas/${encodeURIComponent(id)}`), "No se pudo cargar la mesa");
}
export async function deleteMesa(id: string): Promise<void> {
    await editorJson(await fetch(`${API_BASE}/api/mesas/${encodeURIComponent(id)}`, { method: "DELETE" }), "No se pudo borrar la mesa");
}
/** Una tanda: el pedido y sus imágenes. `files` para subir; `urls` para lo que ya generó Studio. */
export async function addMesaTanda(id: string, t: { prompt: string; via: MesaTanda["via"]; engine?: string | null; files?: File[]; urls?: string[] },
    onProgress?: (p: number) => void): Promise<Mesa> {
    const big = tooBig(t.files ?? []);
    if (big) throw new Error(`«${big.name}» pesa más de ${MAX_UPLOAD_MB} MB.`);
    const form = new FormData();
    form.append("prompt", t.prompt); form.append("via", t.via);
    if (t.engine) form.append("engine", t.engine);
    if (t.urls?.length) form.append("urls", t.urls.join("\n"));
    (t.files ?? []).forEach((f) => form.append("files", f));
    return uploadWithProgress(`${API_BASE}/api/mesas/${encodeURIComponent(id)}/tandas`, form, "No se pudo guardar la tanda", onProgress);
}
export async function deleteMesaTanda(tandaId: string): Promise<Mesa> {
    return editorJson(await fetch(`${API_BASE}/api/mesa-tandas/${encodeURIComponent(tandaId)}`, { method: "DELETE" }), "No se pudo borrar la tanda");
}
export async function toggleMesaStar(itemId: string): Promise<Mesa> {
    return editorJson(await fetch(`${API_BASE}/api/mesa-items/${encodeURIComponent(itemId)}/star`, { method: "POST" }), "No se pudo marcar");
}
/** Pone la imagen en un cuadro del storyboard; la que estaba queda como variante de ese cuadro. */
export async function sendMesaItemToStoryboard(itemId: string, deliveryId: string, frame: number): Promise<{ ok: boolean; mesa: Mesa }> {
    return editorJson(await fetch(`${API_BASE}/api/mesa-items/${encodeURIComponent(itemId)}/storyboard`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ deliveryId, frame }),
    }), "No se pudo mandar al storyboard");
}

// ── Tableros de referencias (backend/routers/tableros.py · openspec/changes/tableros, paso 2) ──

export interface TableroItem {
    id: string; url: string; thumb: string; width: number | null; height: number | null;
    what: string | null; source: string | null; link: string | null; license: string | null; why: string | null;
    addedBy: string | null; createdAt: string | null;
}
export interface TableroSummary {
    id: string; brandId: string; name: string; purpose: string | null; owner: string;
    /** emails o "equipo" */
    shared: string[]; brands: string[]; items: number; covers: string[];
    mine: boolean; canEdit: boolean; updatedAt: string | null; createdAt: string | null;
}
export interface Tablero extends TableroSummary { itemsList: TableroItem[] }
export type TableroFicha = Partial<Pick<TableroItem, "what" | "source" | "link" | "license" | "why">>;

export async function listTableros(brandId: string): Promise<TableroSummary[]> {
    return editorJson(await fetch(`${API_BASE}/api/brands/${encodeURIComponent(brandId)}/tableros`), "No se pudieron cargar los tableros");
}
export async function createTablero(brandId: string, name: string, purpose?: string): Promise<Tablero> {
    return editorJson(await fetch(`${API_BASE}/api/brands/${encodeURIComponent(brandId)}/tableros`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, purpose }),
    }), "No se pudo crear el tablero");
}
export async function getTablero(id: string): Promise<Tablero> {
    return editorJson(await fetch(`${API_BASE}/api/tableros/${encodeURIComponent(id)}`), "No se pudo cargar el tablero");
}
export async function updateTablero(id: string, patch: { name?: string; purpose?: string; shared?: string[]; brands?: string[] }): Promise<Tablero> {
    return editorJson(await fetch(`${API_BASE}/api/tableros/${encodeURIComponent(id)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch),
    }), "No se pudo guardar el tablero");
}
export async function deleteTablero(id: string): Promise<void> {
    await editorJson(await fetch(`${API_BASE}/api/tableros/${encodeURIComponent(id)}`, { method: "DELETE" }), "No se pudo borrar el tablero");
}
export async function addTableroItems(id: string, files: File[], onProgress?: (p: number) => void): Promise<Tablero> {
    const big = tooBig(files);
    if (big) throw new Error(`«${big.name}» pesa más de ${MAX_UPLOAD_MB} MB.`);
    const form = new FormData();
    files.forEach((f) => form.append("files", f));
    return uploadWithProgress(`${API_BASE}/api/tableros/${encodeURIComponent(id)}/items`, form, "No se pudieron subir las imágenes", onProgress);
}
export async function updateTableroItem(itemId: string, ficha: TableroFicha): Promise<TableroItem> {
    return editorJson(await fetch(`${API_BASE}/api/tablero-items/${encodeURIComponent(itemId)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(ficha),
    }), "No se pudo guardar la ficha");
}
export async function deleteTableroItem(itemId: string): Promise<void> {
    await editorJson(await fetch(`${API_BASE}/api/tablero-items/${encodeURIComponent(itemId)}`, { method: "DELETE" }), "No se pudo sacar la imagen");
}

// ── Cerebro de la marca, contexto y estrategia del mes (changes/panel-y-cerebro) ─────────────
export interface BrainSection { title: string; kind: "texto" | "lista" | "colores"; text?: string | null; items?: string[] | null; colors?: Array<{ hex: string; name: string }> | null; note?: string | null }
export interface BrainContent { title: string; hint: string | null; lead: string | null; sections: BrainSection[] }
export interface BrainPart extends BrainContent { key: string; hidden: boolean; version: number; approved: boolean; approvedBy: string | null; updatedBy: string | null; updatedAt: string | null }
/** `saved: false` = propuesto desde la ficha; se guarda con la primera edición. */
export interface Brain { saved: boolean; parts: BrainPart[]; learned: string[] }
export interface BrainVersion { version: number; author: string | null; at: string; content: BrainContent }
export interface ContextChange { part: string; section?: string | null; op: string; old?: string | null; text: string; state: "pendiente" | "guardado" | "no" | "ya" }
export interface BrandContextNote { id: string; text: string; link: string | null; changes: ContextChange[]; author: string | null; createdAt: string }
export interface Pillar { name: string; purpose?: string | null; examples: string[] }
export interface BrandIdea { id: string; day: string; title: string; kind: string | null; goal: string | null; pillar: string | null; owner: string | null; nextStep: string | null; notes: string | null; image: DeliveryItem | null; delivery: DeliverySummary | null }
export type IdeaInput = Partial<Omit<BrandIdea, "id" | "delivery" | "image">> & { deliveryId?: string | null };
/** `themes`: lunes de la semana (AAAA-MM-DD) → tema. */
export interface MonthStrategy { month: string; focus: string | null; themes: Record<string, string>; closing: string | null; pillars: Pillar[]; ahead: Array<{ when: string; what: string }>; ideas: BrandIdea[] }

const brandUrl = (brandId: string, path: string) => `${API_BASE}/api/brands/${encodeURIComponent(brandId)}/${path}`;
const sendJson = (url: string, method: string, body: unknown) =>
    fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export async function getBrain(brandId: string): Promise<Brain> {
    return editorJson(await fetch(brandUrl(brandId, "cerebro")), "No se pudo cargar la marca");
}
export async function saveBrainPart(brandId: string, key: string, version: number, c: BrainContent): Promise<Brain> {
    return editorJson(await sendJson(brandUrl(brandId, `cerebro/partes/${encodeURIComponent(key)}`), "PUT", { ...c, version }), "No se pudo guardar");
}
export async function addBrainPart(brandId: string, title: string): Promise<Brain & { added: string }> {
    return editorJson(await sendJson(brandUrl(brandId, "cerebro/partes"), "POST", { title }), "No se pudo sumar la parte");
}
export async function orderBrain(brandId: string, keys: string[], hidden: string[]): Promise<Brain> {
    return editorJson(await sendJson(brandUrl(brandId, "cerebro/orden"), "PUT", { keys, hidden }), "No se pudo ordenar");
}
export async function approveBrainPart(brandId: string, key: string, version: number, approved: boolean): Promise<Brain> {
    return editorJson(await sendJson(brandUrl(brandId, `cerebro/partes/${encodeURIComponent(key)}/aprobar`), "POST", { approved, version }), "No se pudo aprobar");
}
export async function brainHistory(brandId: string, key: string): Promise<BrainVersion[]> {
    return editorJson(await fetch(brandUrl(brandId, `cerebro/partes/${encodeURIComponent(key)}/historial`)), "No se pudo cargar el historial");
}
export async function restoreBrainPart(brandId: string, key: string, version: number): Promise<Brain> {
    return editorJson(await sendJson(brandUrl(brandId, `cerebro/partes/${encodeURIComponent(key)}/volver`), "POST", { version }), "No se pudo volver a esa versión");
}
export async function listContext(brandId: string): Promise<BrandContextNote[]> {
    return editorJson(await fetch(brandUrl(brandId, "contexto")), "No se pudo cargar el contexto");
}
export async function giveContext(brandId: string, text: string, link: string): Promise<BrandContextNote> {
    return editorJson(await sendJson(brandUrl(brandId, "contexto"), "POST", { text, link: link || null }), "No se pudo leer el contexto");
}
export async function contextFromAudio(brandId: string, audio: Blob): Promise<string> {
    const form = new FormData();
    form.append("audio", audio, "nota.webm");
    return (await editorJson<{ text: string }>(await fetch(brandUrl(brandId, "contexto/audio"), { method: "POST", body: form }), "No se pudo transcribir")).text;
}
export async function decideContext(brandId: string, id: string, index: number, ok: boolean): Promise<BrandContextNote> {
    return editorJson(await sendJson(brandUrl(brandId, `contexto/${id}/decidir`), "POST", { index, ok }), "No se pudo guardar");
}
export async function getMonthStrategy(brandId: string, month: string): Promise<MonthStrategy> {
    return editorJson(await fetch(brandUrl(brandId, `estrategia/${month}`)), "No se pudo cargar la estrategia");
}
export async function saveMonthStrategy(brandId: string, month: string, c: { focus?: string; themes?: Record<string, string>; closing?: string }): Promise<MonthStrategy> {
    return editorJson(await sendJson(brandUrl(brandId, `estrategia/${month}`), "PATCH", c), "No se pudo guardar");
}
export async function savePillars(brandId: string, month: string, pillars: Pillar[]): Promise<MonthStrategy> {
    return editorJson(await sendJson(brandUrl(brandId, `estrategia/${month}/pilares`), "PUT", { pillars }), "No se pudieron guardar los pilares");
}
export async function saveIdea(brandId: string, id: string | null, c: IdeaInput): Promise<BrandIdea> {
    return editorJson(await sendJson(brandUrl(brandId, id ? `ideas/${id}` : "ideas"), id ? "PATCH" : "POST", c), "No se pudo guardar la idea");
}
/** La imagen de una idea, mientras no hay pieza. `null` la saca. */
export async function setIdeaImage(brandId: string, id: string, file: File | null): Promise<BrandIdea> {
    const url = brandUrl(brandId, `ideas/${id}/imagen`);
    if (!file) return editorJson(await fetch(url, { method: "DELETE" }), "No se pudo sacar la imagen");
    if (tooBig([file])) throw new Error(`«${file.name}» pesa más de ${MAX_UPLOAD_MB} MB: subila más liviana.`);
    const form = new FormData();
    form.append("file", file);
    return editorJson(await fetch(url, { method: "PUT", body: form }), "No se pudo subir la imagen");
}
// ── Formatos: la memoria visual de la marca (changes/panel-y-cerebro 4.1)
export interface BrandFormat {
    id: string; brandId: string; brandName: string | null; name: string; purpose: string | null; needs: string[]; recipe: string | null; link: string | null;
    examples: DeliveryItem[]; shared: boolean; version: number; archived: boolean; updatedBy: string | null; updatedAt: string | null;
    /** Las entregas hechas con este formato, con cómo les fue. */
    pieces: Array<DeliverySummary & { results: string | null }>;
}
export interface FormatInput { name?: string; purpose?: string; needs?: string[]; recipe?: string; link?: string; shared?: boolean }
export async function listFormats(brandId: string): Promise<{ own: BrandFormat[]; others: BrandFormat[] }> {
    return editorJson(await fetch(brandUrl(brandId, "formatos")), "No se pudieron cargar los formatos");
}
export async function addFormat(brandId: string, c: FormatInput & { deliveryId?: string }): Promise<BrandFormat> {
    return editorJson(await sendJson(brandUrl(brandId, "formatos"), "POST", c), "No se pudo guardar el formato");
}
/** `examples`: los ids que quedan, en orden. */
export async function saveFormat(brandId: string, id: string, version: number, c: FormatInput & { examples?: string[] }): Promise<BrandFormat> {
    return editorJson(await sendJson(brandUrl(brandId, `formatos/${id}`), "PATCH", { ...c, version }), "No se pudo guardar el formato");
}
export async function addFormatExamples(brandId: string, id: string, files: File[]): Promise<BrandFormat> {
    const big = tooBig(files);
    if (big) throw new Error(`«${big.name}» pesa más de ${MAX_UPLOAD_MB} MB: subilo comprimido.`);
    const form = new FormData();
    files.forEach((f) => form.append("files", f));
    return uploadWithProgress(brandUrl(brandId, `formatos/${id}/ejemplos`), form, "No se pudo subir el ejemplo");
}
export async function archiveFormat(brandId: string, id: string, archived: boolean): Promise<BrandFormat> {
    return editorJson(await fetch(brandUrl(brandId, `formatos/${id}/archivar?archived=${archived}`), { method: "POST" }), "No se pudo archivar");
}
export async function copyFormat(brandId: string, id: string): Promise<BrandFormat> {
    return editorJson(await fetch(brandUrl(brandId, `formatos/copiar/${id}`), { method: "POST" }), "No se pudo sumar el formato");
}
export async function setDeliveryFormat(deliveryId: string, formatId: string | null): Promise<void> {
    await editorJson(await sendJson(`${API_BASE}/api/deliveries/${encodeURIComponent(deliveryId)}/formato`, "PUT", { formatId }), "No se pudo guardar el formato");
}
// ── Referencias: lo que guardamos de afuera, con qué le miramos (changes/panel-y-cerebro 4.1.e)
export interface BrandReference {
    id: string; brandId: string; what: string; why: string | null; source: string | null; link: string | null; item: DeliveryItem;
    /** La carpeta; «Sin ordenar» si nadie le puso una. Las imágenes sueltas (`brand.moodboards`) usan su `board`. */
    folder: string;
    /** `formatName` viene vacío si el formato se archivó. */
    formatId: string | null; formatName: string | null; version: number; archived: boolean; updatedBy: string | null; createdAt: string | null;
}
export interface ReferenceInput { what: string; why: string; source: string; link: string; formatId: string; folder: string }
export async function listReferences(brandId: string): Promise<BrandReference[]> {
    return editorJson(await fetch(brandUrl(brandId, "referencias")), "No se pudieron cargar las referencias");
}
export async function addReference(brandId: string, file: File, c: ReferenceInput): Promise<BrandReference> {
    if (tooBig([file])) throw new Error(`«${file.name}» pesa más de ${MAX_UPLOAD_MB} MB: subilo comprimido.`);
    const form = new FormData();
    form.append("files", file);
    Object.entries(c).forEach(([k, v]) => form.append(k, v));
    return uploadWithProgress(brandUrl(brandId, "referencias"), form, "No se pudo subir la referencia");
}
export async function saveReference(brandId: string, id: string, version: number, c: Partial<ReferenceInput> & { archived?: boolean }): Promise<BrandReference> {
    return editorJson(await sendJson(brandUrl(brandId, `referencias/${id}`), "PATCH", { ...c, version }), "No se pudo guardar la referencia");
}
export async function moveReferences(brandId: string, body: { refs: string[]; images: string[]; folder: string }): Promise<{ folder: string; moved: number }> {
    return editorJson(await sendJson(brandUrl(brandId, "referencias/mover"), "POST", body), "No se pudo mover");
}
export async function renameReferenceFolder(brandId: string, old: string, name: string): Promise<{ folder: string }> {
    return editorJson(await sendJson(brandUrl(brandId, "referencias/carpeta"), "POST", { old, new: name }), "No se pudo cambiar el nombre");
}
// ── Perfil: cómo va quedando el Instagram de la marca (changes/panel-y-cerebro 4.1.i)
export type ProfileState = "falta_hacerla" | "en_desarrollo" | "por_aprobar" | "aprobada" | "programada" | "publicada";
export interface ProfileCell {
    /** pieza: una entrega · idea: de Estrategia, sin pieza · posteo: publicado por afuera de Studio. */
    type: "pieza" | "idea" | "posteo"; id: string; state: ProfileState; title: string; day: string | null; at: string | null;
    item: DeliveryItem | null; pieces: number; text: string | null; link: string | null; kind: string | null;
    /** Sólo en un posteo: la pieza de Entregas que es. */
    delivery: { id: string; title: string } | null;
}
/** `upcoming` y `published`, pegadas, son la grilla en el orden de Instagram. */
export interface Profile { upcoming: ProfileCell[]; published: ProfileCell[]; undated: ProfileCell[] }
export async function getProfile(brandId: string): Promise<Profile> {
    return editorJson(await fetch(brandUrl(brandId, "perfil")), "No se pudo cargar el perfil");
}
export async function addProfilePost(brandId: string, file: File, c: { postedAt: string; text: string; link: string }): Promise<{ id: string }> {
    if (tooBig([file])) throw new Error(`«${file.name}» pesa más de ${MAX_UPLOAD_MB} MB: subilo comprimido.`);
    const form = new FormData();
    form.append("files", file);
    Object.entries(c).forEach(([k, v]) => form.append(k, v));
    return uploadWithProgress(brandUrl(brandId, "perfil/posteos"), form, "No se pudo sumar");
}
export async function removeProfilePost(brandId: string, id: string): Promise<void> {
    await editorJson(await fetch(brandUrl(brandId, `perfil/posteos/${id}`), { method: "DELETE" }), "No se pudo sacar");
}
/** «Este posteo es esta pieza»; con null, se deshace. */
export async function linkProfilePost(brandId: string, id: string, deliveryId: string | null): Promise<void> {
    await editorJson(await sendJson(brandUrl(brandId, `perfil/posteos/${id}/pieza`), "PUT", { deliveryId }), "No se pudo guardar");
}
/** El día de una pieza y si ya salió. No publica nada. */
export async function placeProfilePiece(brandId: string, deliveryId: string, c: { day: string; published: boolean }): Promise<void> {
    await editorJson(await sendJson(brandUrl(brandId, `perfil/piezas/${deliveryId}`), "PUT", c), "No se pudo guardar");
}
export async function archiveIdea(brandId: string, id: string): Promise<void> {
    await editorJson(await fetch(brandUrl(brandId, `ideas/${id}/archivar`), { method: "POST" }), "No se pudo archivar");
}
