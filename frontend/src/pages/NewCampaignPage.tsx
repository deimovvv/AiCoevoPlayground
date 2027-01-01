/**
 * NewCampaignPage — donde nace una campaña.
 * ────────────────────────────────────────────────────
 * PANEL + LIENZO, no formulario.
 *
 * Era un formulario con bloques numerados que te hacía scrollear hasta el final
 * para encontrar el botón, y al crear te sacaba a otra pantalla. Reportado:
 * "esta UI no le encuentro mucho sentido".
 *
 * Ahora: controles a la izquierda, lienzo a la derecha, y el botón de generar
 * SIEMPRE visible abajo del panel con el contador de piezas y el costo. Nunca
 * salís de esta pantalla. (Forma tomada de Genera Space, ver decisions-log 2026-09;
 * lo que NO copiamos es su flujo — ellos son foto fija de moda, nosotros video
 * en español con calce.)
 *
 * Lo que se conserva de la versión anterior, que sí funcionaba:
 *   · el brief se interpreta solo mientras escribís (planCampaign)
 *   · se puede adjuntar el PDF del cliente en vez de transcribirlo
 *   · los assets salen del banco de la marca, no te los vuelve a pedir
 *
 * EL ACENTO ES UNA SOLA VARIABLE (`--color-action`): lo elegido, lo urgente y la
 * acción principal. Nada más.
 */

import { useState, useEffect, useRef, useMemo } from "react";
import { SelectorPanel, SelectorTrigger } from "../components/workspace/SelectorPanel";
import { EditOverlay } from "../components/workspace/EditOverlay";
import { PinterestBoards, type BoardImage } from "../components/workspace/PinterestBoards";
import { fetchSystemLighting, systemAssetUrl, type LightingPreset } from "../lib/api";
import { useNavigate, useSearchParams } from "react-router";
import { ArrowLeft, Loader2, Paperclip } from "lucide-react";
import { Lightbox } from "../components/Lightbox";
import { useBrand } from "../lib/BrandContext";
import { usePanel } from "../lib/panel";
import {
  createCampaign,
  updateCampaign,
  uploadCampaignInputs,
  deleteCampaignInput,
  campaignInputUrl,
  type CampaignInput,
  createImageEdit,
  createTextToImage,
  pollImageGen,
  type CampaignPiece,
  type Campaign,
  createKlingVideo,
  pollKlingVideo,
  saveGeneration,
  curateMotionPrompt,
  avatarImageUrl, productImageUrl, clothingImageUrl, backgroundImageUrl,
  moodboardImageUrl, lookAndFeelImageUrl, poseImageUrl,
  planCampaign, type CampaignPlan,
  getCampaignDirection, type CampaignDirection,
  briefFromFile,
  deliverCampaign,
  getCampaign,
} from "../lib/api";
import { PieceVerdict } from "../components/workspace/PieceVerdict";
import { imagesUsd, formatUsd } from "../lib/pricing";

const AR_OPTIONS = ["9:16", "4:5", "1:1", "16:9"];
const RES_OPTIONS = ["1K", "2K", "4K"];

/** Papel claro. Explícito y no tokenizado: esta pantalla no sigue el tema oscuro. */
// Esta pantalla tenía su propia paleta clara hardcodeada (#faf8f6) y era la única
// en blanco de toda la app — además de quedar afuera de cualquier cambio de tema.
// Ahora toma los mismos tokens que el resto: se ve bien en oscuro y en claro.
const C = {
  paper: "var(--color-surface-0)",
  paper2: "var(--color-surface-1)",
  ink: "var(--color-fg)",
  ink2: "var(--color-fg-secondary)",
  ink3: "var(--color-fg-muted)",
  // `hair` es el borde de CONTROLES (textarea, slots de asset): tiene que verse.
  // Antes apuntaba a edge-subtle (8%) y el textarea del brief era invisible sobre
  // el fondo negro. `hairSoft` queda para separadores, donde sí debe ser tenue.
  hair: "var(--color-edge)",
  hairSoft: "var(--color-edge-subtle)",
  accent: "var(--color-action)",
  accentFg: "var(--color-action-fg)",
  err: "var(--color-danger, #b4453f)",
};

const SERIF = '"Iowan Old Style","Palatino Linotype",Palatino,"Book Antiqua",Georgia,serif';

type AssetItem = { id: string; name: string; thumb?: string };


/**
 * Tira de miniaturas. Todo a la vista: sin acordeón, sin "Elegir".
 * Lo seleccionado lleva un marco fino por fuera, nunca un relleno de color.
 */
function Picker({ label, hint, items, multi, selectedId, selectedIds, onSingle, onToggle,
                 ownItems, onUpload, onRemoveOwn, uploading, onZoom }: {
  label: string;
  hint?: string;
  items: AssetItem[];
  multi?: boolean;
  selectedId?: string | null;
  selectedIds?: string[];
  onSingle?: (id: string | null) => void;
  onToggle?: (id: string) => void;
  /** Material subido a ESTA campaña (no al Brand Kit). Se muestra aparte porque no
   *  se selecciona: por estar cargado acá, ya entra como referencia. */
  ownItems?: { key: string; name: string; thumb: string }[];
  /** Si viene, el picker muestra un "+" para subir material propio de la campaña. */
  onUpload?: (files: FileList | null) => void;
  onRemoveOwn?: (key: string) => void;
  uploading?: boolean;
  /** Ver en grande. Seleccionar sigue siendo el click normal; esto es aparte. */
  onZoom?: (url: string, caption: string) => void;
}) {
  // Se muestran las primeras; el resto se despliega en el lugar, sin cambiar de pantalla.
  const [showAll, setShowAll] = useState(false);
  const upRef = useRef<HTMLInputElement>(null);
  // Antes: `if (items.length === 0) return null`. Ahora el panel sigue existiendo aunque
  // la marca no tenga assets de ese tipo — si no, no habría dónde subir los propios.
  if (items.length === 0 && !onUpload) return null;
  const VISIBLE = 6;
  const shown = showAll ? items : items.slice(0, VISIBLE);
  const rest = items.length - shown.length;

  return (
    <div>
      <p className="flex items-baseline gap-2 mb-[9px]">
        <b className="text-[10px] font-semibold tracking-[.14em] uppercase">{label}</b>
        {hint && <span className="text-[10.5px] tracking-[.04em]" style={{ color: C.ink3 }}>{hint}</span>}
      </p>
      <div className="flex gap-1.5 flex-wrap">
        {shown.map((it) => {
          const on = multi ? (selectedIds || []).includes(it.id) : selectedId === it.id;
          return (
            <div key={it.id} className="relative group/thumb">
            <button
              type="button"
              title={it.name}
              onClick={() => (multi ? onToggle?.(it.id) : onSingle?.(on ? null : it.id))}
              className="w-[50px] h-[64px] rounded-[2px] overflow-hidden cursor-pointer transition-shadow"
              style={{
                background: C.paper2,
                boxShadow: on
                  ? `0 0 0 1px ${C.accent}, 0 0 0 4px ${C.paper}, 0 0 0 5px ${C.accent}`
                  : `inset 0 0 0 1px ${C.hairSoft}`,
              }}
            >
              {it.thumb
                ? <img src={it.thumb} alt={it.name} className="w-full h-full object-cover" />
                : <span className="text-[8px] px-1 block leading-tight pt-2" style={{ color: C.ink3 }}>{it.name}</span>}
            </button>
            {/* Lupa: agranda sin seleccionar. El click en el thumb sigue eligiendo. */}
            {onZoom && it.thumb && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onZoom(it.thumb!, it.name); }}
                title="Ver en grande"
                className="absolute bottom-0.5 right-0.5 w-[16px] h-[16px] rounded-[2px] text-[9px] leading-none cursor-zoom-in opacity-0 group-hover/thumb:opacity-100 transition-opacity flex items-center justify-center"
                style={{ background: "rgba(0,0,0,.65)", color: "#fff" }}
              >⤢</button>
            )}
            </div>
          );
        })}
        {rest > 0 && (
          <button
            type="button"
            onClick={() => setShowAll(true)}
            className="w-[50px] h-[64px] rounded-[2px] text-[10.5px] cursor-pointer"
            style={{ color: C.ink3, boxShadow: `inset 0 0 0 1px ${C.hair}` }}
          >
            +{rest}
          </button>
        )}
        {/* Material propio de la campaña: ya cargado. No se tilda — por estar acá, entra. */}
        {(ownItems || []).map((o) => (
          <div key={o.key} className="relative group/own w-[50px] h-[64px]">
            <div
              className="w-full h-full rounded-[2px] overflow-hidden"
              title={`${o.name} · subido a esta campaña`}
              style={{ boxShadow: `0 0 0 1px ${C.accent}, 0 0 0 4px ${C.paper}, 0 0 0 5px ${C.accent}` }}
            >
              <img src={o.thumb} alt={o.name} className="w-full h-full object-cover cursor-zoom-in"
                   onClick={() => onZoom?.(o.thumb, o.name)} />
            </div>
            {onRemoveOwn && (
              <button
                type="button"
                onClick={() => onRemoveOwn(o.key)}
                title="Sacar de la campaña"
                className="absolute -top-1 -right-1 w-[14px] h-[14px] rounded-full text-[9px] leading-none cursor-pointer opacity-0 group-hover/own:opacity-100 transition-opacity"
                style={{ background: C.paper, color: C.ink3, boxShadow: `0 0 0 1px ${C.hair}` }}
              >×</button>
            )}
          </div>
        ))}
        {onUpload && (
          <>
            <button
              type="button"
              onClick={() => upRef.current?.click()}
              disabled={uploading}
              title="Subir material a esta campaña (no se guarda en el Brand Kit)"
              className="w-[50px] h-[64px] rounded-[2px] text-[15px] cursor-pointer disabled:opacity-50"
              style={{ color: C.ink3, boxShadow: `inset 0 0 0 1px dashed ${C.hair}`, border: `1px dashed ${C.hair}` }}
            >{uploading ? "…" : "+"}</button>
            <input
              ref={upRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => { onUpload(e.target.files); e.target.value = ""; }}
            />
          </>
        )}
      </div>
      {onUpload && (
        <p className="text-[9.5px] mt-1.5 leading-snug" style={{ color: C.ink3 }}>
          El <b>+</b> sube material solo para esta campaña — queda registrado con ella, no en el Brand Kit.
        </p>
      )}
    </div>
  );
}

/** Controles: subrayado, no pastilla. Nada grita. */
/**
 * Selector de opciones como CHIPS — mismo lenguaje que el `ChipRow` del Lab.
 *
 * Antes marcaba lo activo con un subrayado de 1.5px y un cambio de peso. Sobre
 * fondo negro eso es frágil: el subrayado se pierde y las opciones inactivas
 * (en fg-muted) casi no se leen. Ahora el activo se distingue por CONTRASTE DE
 * FONDO (blanco sobre negro), que no depende de que el ojo pesque una línea fina.
 */
/** Título del selector según el campo que lo abrió. */
const MAX_PIECES_PER_RUN = 8; // cap de costo por tanda

const PICKER_TITLES: Record<string, string> = {
  clothing: "Prendas", products: "Productos", avatar: "Modelo",
  background: "Fondo", moodboard: "Moodboard", lookFeel: "Look & feel",
  lighting: "Iluminación", pose: "Poses",
};

/**
 * Pestañas de ORIGEN por campo (ref: Genera usa Presets / Generated / Pinterest).
 * Sólo se muestran donde tienen sentido: un moodboard de la marca no viene de
 * un banco de presets del sistema.
 */
const BRAND_AND_PINTEREST = [
  { id: "presets", label: "De la marca" },
  { id: "pinterest", label: "Pinterest" },
];
/** Con el panel nuevo, las carpetas de Referencias van primero: son el moodboard de la marca (vengan o no de Pinterest). */
const FOLDERS_FIRST = [{ id: "pinterest", label: "Carpetas" }, { id: "presets", label: "De la marca" }];
// Pinterest sólo donde suma (Gonzalo, 2026-11-14): el tablero entero como moodboard y una imagen
// como pose. La luz y el fondo los saca la Dirección leyendo el moodboard.
const PICKER_TABS: Record<string, Array<{ id: string; label: string }>> = {
  moodboard: BRAND_AND_PINTEREST,
  lighting: [
    { id: "presets", label: "Presets" },
    { id: "mine", label: "De la marca" },
  ],
  pose: BRAND_AND_PINTEREST,
};

/** Lo que vino de un tablero de Pinterest va en su pestaña; en «De la marca», lo demás. */
const fromPinterest = (it: { source?: string }) => !!it.source && /pinterest\.|pin\.it/.test(it.source);

/** Rol de cada imagen de referencia. Define QUÉ se toma de ella y qué se ignora. */
type RefRole = "avatar" | "product" | "clothing" | "background" | "pose" | "moodboard" | "lookfeel" | "reference";

/**
 * Qué hace el generador con cada tipo de referencia. Es la pieza que faltaba: sin esto
 * todas las imágenes llegaban iguales y el modelo decidía solo — y no respetaba el fondo.
 *
 * La distinción clave (planteada por el usuario):
 *   - FONDO     → literal. Ese fondo, exacto. Para eso se pasa.
 *   - MOODBOARD → el mood del CONJUNTO. Un moodboard tiene muchas refs; no se copia
 *                 ninguna, se lee la dirección general.
 *   - LOOK & FEEL / ILUMINACIÓN → aparte: solo color y grade / solo la luz.
 *   - POSE      → solo postura y encuadre.
 */
const ROLE_INSTRUCTION: Record<RefRole, string> = {
  avatar:
    "IDENTITY — the person in the output is EXACTLY this individual: same face, features, skin tone, hair, age and build. Take ONLY the identity; ignore this image's clothing, pose, background and lighting.",
  product:
    "PRODUCT — reproduce this product faithfully: exact shape, color, material, proportions and details. It is the product being sold.",
  clothing:
    "GARMENT — the model wears THIS exact garment: same color, fabric, cut, fit and details. Take only the garment.",
  background:
    "BACKGROUND — use THIS EXACT background, literally. Same setting, same surfaces, same colors, same composition of the space. Do NOT reinterpret, restyle, simplify or replace it with a similar one: place the subject INSIDE this very background, lit consistently with it.",
  pose:
    "POSE — reproduce ONLY this body posture and camera framing/crop. Ignore this image's person, clothing, colors, background and lighting completely.",
  moodboard:
    "MOODBOARD — this is a board of MANY references read TOGETHER as one direction. Take the overall mood: atmosphere, attitude, energy, styling sensibility, palette tendency. Do NOT copy any single image from it, do NOT reproduce its layout, and do NOT take its people, products or backgrounds literally.",
  // Antes decía "solo color y grade". La prueba de Invent (2026-09-29) mostró que de
  // una referencia de "look" lo que se transfiere es la LUZ; el grade casi no suma.
  // Solo se manda como imagen si la Dirección creativa falló (degradación).
  lookfeel:
    "LIGHTING — match ONLY this image's light: source, direction, hardness, temperature, contrast and shadows. Do NOT take its composition, subject, location, props or colour grade.",
  reference:
    "REFERENCE — general visual reference. Use it as inspiration, not literally.",
};

/** Bloque de texto que le dice al generador qué es cada imagen, en orden. */
function describeRefs(refs: Array<{ role: RefRole; name: string }>): string {
  if (!refs.length) return "";
  return "\n\nREFERENCE IMAGES (in order):\n" +
    refs.map((r, i) => `- Image ${i + 1} (${r.name}): ${ROLE_INSTRUCTION[r.role] || ROLE_INSTRUCTION.reference}`).join("\n");
}

/**
 * La Dirección creativa como texto para el generador, aplicando la REGLA DE
 * PRECEDENCIA: el input específico le gana al moodboard en su dominio. Con fondo,
 * no va el entorno del moodboard; con pose, no va su pose. La luz la decide el
 * caller (preset o referencia), así que acá no entra.
 * Ver openspec/specs/campaigns.
 */
function directionPrompt(d: CampaignDirection, has: { background: boolean; pose: boolean }): string {
  if (!d.ok || !d.has_moodboard) return "";
  const lines = [
    d.mood && `Mood: ${d.mood}`,
    // Con fondo, la paleta del moodboard es la de SU set y pelea con el fondo elegido.
    !has.background && d.palette?.length && `Palette tendency: ${d.palette.join(", ")}`,
    d.photography_style && `Photographic style: ${d.photography_style}`,
    !has.background && d.environment && `Environment: ${d.environment}`,
    !has.pose && d.pose && `Pose attitude: ${d.pose}`,
  ].filter(Boolean);
  if (!lines.length) return "";
  return "\n\nCREATIVE DIRECTION (read from the campaign moodboard — follow its world, do not copy any single reference):\n" +
    lines.map((l) => `- ${l}`).join("\n") +
    (has.background || has.pose
      ? "\nWhere a reference image below defines the background or the pose, that image wins over this direction."
      : "");
}

/** Lo que entendió de las referencias, visible ANTES de generar (el paso de creative
 *  strategy). Si falló, lo dice: un fallo callado se lee como "no respeta el moodboard". */
function DirectionCard({ status, d, onRetry }: {
  status: "loading" | "ready" | "failed";
  d: CampaignDirection | null;
  onRetry: () => void;
}) {
  return (
    <section className="px-8 pt-7 pb-5 max-w-[680px]" aria-live="polite">
      <div className="text-[9.5px] uppercase tracking-[.1em] mb-2.5 flex items-center gap-2" style={{ color: C.ink3 }}>
        Dirección creativa
        {status === "loading" && <Loader2 size={11} className="animate-spin" />}
      </div>
      {status === "loading" && (
        <p className="text-[12.5px]" style={{ color: C.ink3 }}>Leyendo el moodboard y las referencias…</p>
      )}
      {status === "failed" && (
        <p className="text-[12.5px] leading-relaxed" style={{ color: C.err }}>
          No se pudo leer el moodboard{d?.reason ? ` (${d.reason})` : ""}. Si generás igual, va como imagen con
          su instrucción, que es menos fiel.{" "}
          <button type="button" onClick={onRetry} className="underline cursor-pointer">Reintentar</button>
        </p>
      )}
      {status === "ready" && d?.ok && (
        <>
          {d.summary_es && (
            <p className="text-[15px] leading-relaxed mb-4" style={{ fontFamily: SERIF, color: C.ink }}>{d.summary_es}</p>
          )}
          {!!d.palette?.length && (
            <div className="flex gap-1.5 mb-4" title="Paleta del moodboard">
              {d.palette.map((hex) => (
                <span key={hex} className="w-6 h-6 rounded-[2px]" style={{ background: hex, boxShadow: `inset 0 0 0 1px ${C.hair}` }} title={hex} />
              ))}
            </div>
          )}
          <dl className="grid grid-cols-[110px_1fr] gap-x-4 gap-y-2 text-[12px]" style={{ borderTop: `1px solid ${C.hair}`, paddingTop: 12 }}>
            {[
              ["Estilo", d.photography_style],
              ["Entorno", d.environment],
              ["Pose", d.pose],
              ["Luz", d.lighting],
            ].filter(([, v]) => v).map(([k, v]) => (
              <div key={k} className="contents">
                <dt style={{ color: C.ink3 }}>{k}</dt>
                <dd className="leading-snug" style={{ color: C.ink2 }}>{v}</dd>
              </div>
            ))}
          </dl>
          <p className="text-[10.5px] mt-3" style={{ color: C.ink3 }}>
            Se aplica como texto: la imagen del moodboard no se le manda al generador, así no la copia.
            {d.lighting_source === "reference" && " La luz sale de tu referencia de iluminación."}
          </p>
        </>
      )}
    </section>
  );
}

/** File → data URL. Los blob: URL solo existen en este navegador; el backend no los baja. */
const fileToDataUrl = (f: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(new Error("no se pudo leer el archivo"));
    r.readAsDataURL(f);
  });

function Options({ label, options, value, values, onPick, onToggle, inline, render }: {
  label: string;
  options: Array<string | number>;
  value?: string | number;
  values?: Array<string | number>;
  onPick?: (v: never) => void;
  onToggle?: (v: never) => void;
  /** `inline`: label al lado de los chips, para la barra horizontal sobre el canvas. */
  inline?: boolean;
  /** Formato del texto del chip. Por defecto, el valor tal cual. */
  render?: (v: string | number) => string;
}) {
  return (
    <div className={inline ? "flex items-center gap-2 shrink-0" : undefined}>
      <p className={`text-[10px] font-semibold tracking-[.14em] uppercase ${inline ? "shrink-0" : "mb-2"}`} style={{ color: C.ink2 }}>{label}</p>
      <div className="flex flex-wrap gap-1">
        {options.map((o) => {
          const on = values ? values.includes(o) : value === o;
          return (
            <button
              key={String(o)}
              type="button"
              onClick={() => (onToggle ? onToggle(o as never) : onPick?.(o as never))}
              className="h-7 px-2.5 rounded-[var(--radius-sm)] text-[11.5px] font-medium tabular-nums transition-colors cursor-pointer border"
              style={{
                color: on ? C.accentFg : C.ink2,
                background: on ? C.accent : C.paper2,
                borderColor: on ? C.accent : C.hair,
              }}
            >
              {render ? render(o) : o}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function NewCampaignPage() {
  const navigate = useNavigate();
  const { activeBrand, refreshBrands } = useBrand();
  const panel = usePanel();

  const [name, setName] = useState("");
  const [brief, setBrief] = useState("");
  // Interpretación de lo que escribiste. El brief ya decía qué prenda, sobre quién, con qué
  // fondo y en qué formato — y el formulario te lo volvía a preguntar en tres
  // bloques. Ahora se completan solos al terminar de escribir, y quedan editables.
  const [plan, setPlan] = useState<CampaignPlan | null>(null);
  /** Imagen(es) en grande. `items` + `index` para navegar con ← / →. */
  const [zoom, setZoom] = useState<{ items: Array<{ url: string; caption?: string }>; index: number } | null>(null);
  /** Piezas generadas — se dibujan en el canvas de esta misma pantalla.
   *  Antes `submit` creaba la campaña y navegaba a /campaigns/:id: generabas y te
   *  sacaba de la pantalla, sin poder seguir tocando el brief ni regenerar. */
  const [pieces, setPieces] = useState<CampaignPiece[]>([]);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  /** Id de la campaña una vez creada. Se crea al primer Generar y después se reusa. */
  const [campaignId, setCampaignId] = useState<string | null>(null);
  /** Pieza abierta en el editor (overlay). `null` = ninguna. */
  const [editing, setEditing] = useState<CampaignPiece | null>(null);
  /** Ids de piezas que están animándose ahora mismo. */
  const [animating, setAnimating] = useState<Set<string>>(new Set());
  /** Mandar las aprobadas a Entregas (modulos C.5). */
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<{ ok: boolean; text: string; deliveryId?: string } | null>(null);
  const [reading, setReading] = useState(false);
  /** Campos que tocó el usuario a mano: la interpretación no los pisa. */
  const touched = useRef<Set<string>>(new Set());
  /** El brief con que se reabrió una campaña: no se vuelve a interpretar (C.4). */
  const hydratedBrief = useRef<string | null>(null);
  /** Qué campo abrió el selector. `null` = cerrado.
   *  Antes era un booleano y el panel mostraba TODOS los pickers juntos:
   *  tocabas "Iluminación" y veías también prendas, productos, modelos… */
  type PickerKind = "clothing" | "products" | "avatar" | "background" | "moodboard" | "lookFeel" | "lighting" | "pose";
  const [picker, setPicker] = useState<PickerKind | null>(null);
  /** Origen de los items dentro del selector: del sistema, de la marca, o externos. */
  const [pickerTab, setPickerTab] = useState<"presets" | "mine" | "pinterest">("presets");
  // Al cambiar de campo, volver a la primera pestaña: si dejaste "Pinterest" abierto
  // en Iluminación y después abrís Poses, verías el vacío de Pinterest sin pedirlo.
  useEffect(() => { setPickerTab(panel && picker === "moodboard" ? "pinterest" : "presets"); }, [picker, panel]);
  // El brief casi siempre llega como PDF del cliente. Antes había que leerlo y
  // transcribirlo a mano: "Adjuntar algo" era texto decorativo, no hacía nada.
  const [attached, setAttached] = useState<{ name: string; chars: number } | null>(null);
  const [attachErr, setAttachErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [avatarId, setAvatarId] = useState<string | null>(null);
  const [productIds, setProductIds] = useState<string[]>([]);
  const [clothingIds, setClothingIds] = useState<string[]>([]);
  /** Inputs PROPIOS de esta campaña (prendas/modelos/refs que no están en el Brand Kit).
   *  La campaña se crea recién al generar (ver `submit`), así que hasta entonces los
   *  archivos viven acá en memoria con una URL local de preview, y se suben al backend
   *  junto con la creación. Después de eso, cada upload va directo. */
  const [pendingInputs, setPendingInputs] = useState<
    { key: string; file: File; type: CampaignInput["type"]; name: string; preview: string }[]
  >([]);
  const [savedInputs, setSavedInputs] = useState<CampaignInput[]>([]);
  const [uploadingInput, setUploadingInput] = useState(false);

  /** Los inputs propios de un tipo, pendientes y ya subidos, listos para el Picker. */
  const ownOf = (type: CampaignInput["type"]) => [
    ...savedInputs.filter((i) => i.type === type)
      .map((i) => ({ key: i.id, name: i.name, thumb: campaignInputUrl(i.url) })),
    ...pendingInputs.filter((i) => i.type === type)
      .map((i) => ({ key: i.key, name: i.name, thumb: i.preview })),
  ];

  /** Saca un input propio. Si ya estaba subido, lo borra del backend. */
  const removeOwn = async (key: string) => {
    const pend = pendingInputs.find((i) => i.key === key);
    if (pend) {
      URL.revokeObjectURL(pend.preview);
      setPendingInputs((prev) => prev.filter((i) => i.key !== key));
      return;
    }
    if (!campaignId) return;
    try {
      await deleteCampaignInput(campaignId, key);
      setSavedInputs((prev) => prev.filter((i) => i.id !== key));
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo sacar el input");
    }
  };

  /** Agrega archivos como inputs de la campaña. Si la campaña ya existe, los sube
   *  al toque; si no, quedan pendientes y se suben al crearla. */
  const addInputs = async (files: FileList | null, type: CampaignInput["type"]) => {
    const list = Array.from(files || []).filter((f) => f.type.startsWith("image/"));
    if (!list.length) return;
    if (campaignId) {
      setUploadingInput(true);
      try {
        const saved = await uploadCampaignInputs(campaignId, list, type);
        setSavedInputs((prev) => [...prev, ...saved]);
      } catch (e) {
        setError(e instanceof Error ? e.message : "No se pudieron subir los inputs");
      } finally {
        setUploadingInput(false);
      }
      return;
    }
    setPendingInputs((prev) => [
      ...prev,
      ...list.map((f) => ({
        key: `${f.name}-${f.size}-${Math.random().toString(36).slice(2, 7)}`,
        file: f,
        type,
        name: f.name.replace(/\.[^.]+$/, "").slice(0, 80),
        preview: URL.createObjectURL(f),
      })),
    ]);
  };
  const [backgroundId, setBackgroundId] = useState<string | null>(null);
  const [moodboardId, setMoodboardId] = useState<string | null>(null);
  /** Un tablero entero como moodboard (Pinterest): se lee junto. Excluye a `moodboardId`. */
  const [moodBoard, setMoodBoard] = useState<string | null>(null);
  const [lookFeelId, setLookFeelId] = useState<string | null>(null);
  /** Iluminación — preset del SISTEMA, compartido por todas las marcas
   *  (`/api/system/lighting`). No vive en el brand kit. */
  const [lightingId, setLightingId] = useState<string | null>(null);
  const [lighting, setLighting] = useState<LightingPreset[]>([]);
  useEffect(() => { fetchSystemLighting().then(setLighting).catch(() => setLighting([])); }, []);
  const [poseId, setPoseId] = useState<string | null>(null);
  const [variationsPerShot, setVariationsPerShot] = useState(2);
  const [aspectRatios, setAspectRatios] = useState<string[]>(["9:16"]);
  const [resolution, setResolution] = useState("2K");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);


  const b = activeBrand;
  const toggle = (setter: React.Dispatch<React.SetStateAction<string[]>>) => (id: string) =>
    setter((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  // Cuánto va a costar, con los precios reales y ANTES de crear nada.
  const pieceCount = Math.max(1, aspectRatios.length) * variationsPerShot;
  const estimate = imagesUsd(pieceCount, resolution);

  // Se dispara sola al dejar de escribir. Sin botón: se lee mientras
  // trabajás, no en un paso aparte.
  useEffect(() => {
    const text = brief.trim();
    if (!b || text.length < 15) { setPlan(null); return; }
    if (text === hydratedBrief.current) return;   // campaña reabierta: ya se leyó cuando se hizo
    const t = setTimeout(async () => {
      setReading(true);
      try {
        const p = await planCampaign(b.id, text);
        setPlan(p);
        // Solo completa lo que no tocaste a mano.
        const a = p.assets || {};
        if (!touched.current.has("clothing") && a.clothingIds?.length) setClothingIds(a.clothingIds);
        if (!touched.current.has("products") && a.productIds?.length) setProductIds(a.productIds);
        if (!touched.current.has("avatar") && a.avatarId) setAvatarId(a.avatarId);
        if (!touched.current.has("background") && a.backgroundId) setBackgroundId(a.backgroundId);
        if (!touched.current.has("moodboard") && a.moodboardId) setMoodboardId(a.moodboardId);
        if (!touched.current.has("lookFeel") && a.lookFeelId) setLookFeelId(a.lookFeelId);
        if (!touched.current.has("pose") && a.poseId) setPoseId(a.poseId);
        if (!touched.current.has("ratios") && p.aspect_ratios?.length) setAspectRatios(p.aspect_ratios);
      } catch {
        // Si la interpretación falla, el formulario sigue funcionando a mano.
      } finally {
        setReading(false);
      }
    }, 900);
    return () => clearTimeout(t);
  }, [brief, b?.id]);

  // ── Abrir una campaña guardada acá mismo (modulos C.4) ──────────────────────
  // `?id=` carga lo elegido, las piezas y su veredicto: se sigue aprobando y mandando otro día.
  // Lo cargado cuenta como «tocado»: la lectura del brief no lo pisa (y no se vuelve a leer).
  const [params] = useSearchParams();
  const openId = params.get("id");
  const [opening, setOpening] = useState(!!openId);
  useEffect(() => {
    if (!openId) return;
    let alive = true;
    getCampaign(openId).then((c) => {
      if (!alive) return;
      ["clothing", "products", "avatar", "background", "moodboard", "lookFeel", "pose", "ratios", "lighting"].forEach((k) => touched.current.add(k));
      hydratedBrief.current = (c.brief || "").trim();
      setCampaignId(c.id); setName(c.name || ""); setBrief(c.brief || "");
      setAvatarId(c.avatarId ?? null); setProductIds(c.productIds || []); setClothingIds(c.clothingIds || []);
      setBackgroundId(c.backgroundId ?? null); setMoodboardId(c.moodboardId ?? null); setMoodBoard(c.moodBoard ?? null);
      setLookFeelId(c.lookFeelId ?? null); setPoseId(c.poseId ?? null); setLightingId(c.lightingId ?? null);
      if (c.lightingId) setLightSource("preset"); else if (c.lookFeelId) setLightSource("image");
      setVariationsPerShot(c.variationsPerShot || 1);
      if (c.aspectRatios?.length) setAspectRatios(c.aspectRatios);
      if (c.resolution) setResolution(c.resolution);
      setPieces(c.pieces || []); setSavedInputs(c.inputs || []);
    }).catch((e) => setError(e instanceof Error ? e.message : "No se pudo abrir la campaña"))
      .finally(() => alive && setOpening(false));
    return () => { alive = false; };
  }, [openId]);

  // ── Dirección creativa ─────────────────────────────────────────────────────
  // Lee el moodboard y la referencia de luz ANTES de generar y lo muestra. Funciona
  // sin brief. Ver openspec/specs/campaigns.

  /** Quién manda en la luz: lo último que eligió el usuario. Un preset y una imagen
   *  de referencia se excluyen — antes convivían con el moodboard y nadie ganaba. */
  const [lightSource, setLightSource] = useState<"preset" | "image" | null>(null);
  const ownHas = (t: CampaignInput["type"]) =>
    savedInputs.some((i) => i.type === t) || pendingInputs.some((i) => i.type === t);
  const effectiveLight: "preset" | "image" | null =
    lightSource ?? (lookFeelId || ownHas("lookfeel") ? "image" : lightingId ? "preset" : null);
  /** Hay fondo propio: es el set, y nada del moodboard puede pisarlo. */
  const hasBackground = !!backgroundId || ownHas("background");

  /** Referencia de una sola imagen (moodboard o luz): del Brand Kit o propia de la
   *  campaña. `key` identifica la imagen sin depender de su URL (las pendientes no
   *  tienen URL todavía). */
  type OneRef = { key: string; url: string | null; file: File | null } | null;
  const pickOne = (brandUrl: string | null | undefined, brandKey: string | null,
                   type: CampaignInput["type"]): OneRef => {
    if (brandUrl && brandKey) return { key: `brand:${brandKey}`, url: brandUrl, file: null };
    const sv = [...savedInputs].reverse().find((i) => i.type === type);
    if (sv) return { key: `own:${sv.id}`, url: sv.url, file: null };
    const pd = [...pendingInputs].reverse().find((i) => i.type === type);
    if (pd) return { key: `pend:${pd.key}`, url: null, file: pd.file };
    return null;
  };
  const brandMood = (b?.moodboards || []).find((m) => m.id === moodboardId);
  /** Las imágenes del tablero elegido como moodboard (las primeras 8: el resto no cambia la lectura). */
  const boardImages = moodBoard ? (b?.moodboards || []).filter((m) => m.board === moodBoard).slice(0, 8) : [];
  const moodRef: OneRef = boardImages.length
    ? { key: `board:${moodBoard}`, url: boardImages[0].imageUrl, file: null }
    : pickOne(brandMood?.imageUrl, brandMood?.id ?? null, "moodboard");
  const brandLight = (b?.lookAndFeel || []).find((l) => l.id === lookFeelId);
  const lightRef = effectiveLight === "image" ? pickOne(brandLight?.imageUrl, brandLight?.id ?? null, "lookfeel") : null;

  // El brief suma contexto, pero no se re-analiza en cada tecla.
  const [briefForDir, setBriefForDir] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setBriefForDir(brief.trim()), 1200);
    return () => clearTimeout(t);
  }, [brief]);

  const [direction, setDirection] = useState<CampaignDirection | null>(null);
  const [dirStatus, setDirStatus] = useState<"idle" | "loading" | "ready" | "failed">("idle");
  const dirReq = useRef<{ key: string; promise: Promise<CampaignDirection | null> } | null>(null);
  const dirKey = JSON.stringify([moodRef?.key ?? null, lightRef?.key ?? null, briefForDir, hasBackground]);

  /** Pide la dirección (o devuelve la que ya está en vuelo para estas mismas refs).
   *  Generar la espera, así nunca se genera con una dirección vieja. */
  const ensureDirection = (force = false): Promise<CampaignDirection | null> => {
    if (!moodRef && !lightRef) {
      dirReq.current = null;
      setDirection(null);
      setDirStatus("idle");
      return Promise.resolve(null);
    }
    if (!force && dirReq.current?.key === dirKey) return dirReq.current.promise;
    const key = dirKey;
    setDirStatus("loading");
    const promise = (async () => {
      const toUrl = async (r: OneRef) => (r ? r.url ?? (r.file ? await fileToDataUrl(r.file) : null) : null);
      const d = await getCampaignDirection({
        moodboardUrl: boardImages.length ? null : await toUrl(moodRef),
        moodboardUrls: boardImages.map((m) => m.imageUrl),
        lightingUrl: await toUrl(lightRef),
        brief: briefForDir,
        fixedBackground: hasBackground,
      });
      // Solo pinta si sigue siendo la combinación vigente.
      if (dirReq.current?.key === key) {
        setDirection(d);
        setDirStatus(d.ok ? "ready" : "failed");
      }
      return d;
    })();
    dirReq.current = { key, promise };
    return promise;
  };
  useEffect(() => {
    void ensureDirection();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirKey]);

  /** Marca el campo como tocado a mano y aplica el cambio. La interpretación
   *  automática respeta todo lo que hayas elegido vos. */
  /** Lo que quedó seleccionado del banco de la marca — venga de la interpretación
   *  del brief o de haberlo elegido a mano. Es lo que se muestra en el bloque 02. */
  const chosen = useMemo(() => {
    if (!b) return [];
    const out: Array<{ kind: string; id: string; name: string; thumb?: string }> = [];
    (b.clothing || []).filter((c) => clothingIds.includes(c.id))
      .forEach((c) => out.push({ kind: "Prenda", id: c.id, name: c.name, thumb: c.imageUrl ? clothingImageUrl(c.imageUrl) : undefined }));
    (b.products || []).filter((x) => productIds.includes(x.id))
      .forEach((x) => out.push({ kind: "Producto", id: x.id, name: x.name, thumb: x.imageUrl ? productImageUrl(x.imageUrl) : undefined }));
    const av = (b.avatars || []).find((a) => a.id === avatarId);
    if (av) out.push({ kind: "Modelo", id: av.id, name: av.name, thumb: av.imageUrl ? avatarImageUrl(av.imageUrl) : undefined });
    const bg = (b.backgrounds || []).find((x) => x.id === backgroundId);
    if (bg) out.push({ kind: "Fondo", id: bg.id, name: bg.name, thumb: bg.imageUrl ? backgroundImageUrl(bg.imageUrl) : undefined });
    const mb = (b.moodboards || []).find((x) => x.id === moodboardId);
    if (mb) out.push({ kind: "Moodboard", id: mb.id, name: mb.name, thumb: mb.imageUrl ? moodboardImageUrl(mb.imageUrl) : undefined });
    const board = moodBoard ? (b.moodboards || []).filter((m) => m.board === moodBoard) : [];
    if (board.length) out.push({ kind: "Moodboard", id: `board:${moodBoard}`, name: `Tablero «${moodBoard}» · ${board.length}`, thumb: moodboardImageUrl(board[0].imageUrl) });
    const lf = (b.lookAndFeel || []).find((x) => x.id === lookFeelId);
    if (lf) out.push({ kind: "Look & feel", id: lf.id, name: lf.name, thumb: lf.imageUrl ? lookAndFeelImageUrl(lf.imageUrl) : undefined });
    const po = (b.poses || []).find((x) => x.id === poseId);
    if (po) out.push({ kind: "Pose", id: po.id, name: po.name, thumb: po.imageUrl ? poseImageUrl(po.imageUrl) : undefined });
    // Los inputs propios de la campaña cuentan como assets elegidos: no se tildan,
    // pero entran a la generación igual, así que tienen que verse en el resumen.
    const OWN_KIND: Record<string, string> = {
      clothing: "Prenda", avatar: "Modelo", product: "Producto", background: "Fondo",
      pose: "Pose", moodboard: "Moodboard", lookfeel: "Look & feel", reference: "Referencia",
    };
    savedInputs.forEach((i) => out.push({
      kind: `${OWN_KIND[i.type] || "Referencia"} · campaña`, id: i.id, name: i.name,
      thumb: campaignInputUrl(i.url),
    }));
    pendingInputs.forEach((i) => out.push({
      kind: `${OWN_KIND[i.type] || "Referencia"} · campaña`, id: i.key, name: i.name,
      thumb: i.preview,
    }));
    return out;
  }, [b, clothingIds, productIds, avatarId, backgroundId, moodboardId, moodBoard, lookFeelId, poseId,
      savedInputs, pendingInputs]);

  const handleAttach = async (f: File | null | undefined) => {
    if (!f) return;
    setAttachErr(null);
    try {
      const r = await briefFromFile(f);
      // Se suma a lo que ya escribiste, no lo pisa.
      setBrief((prev) => (prev.trim() ? `${prev.trim()}\n\n${r.text}` : r.text));
      setAttached({ name: r.filename, chars: r.chars });
    } catch (e) {
      setAttachErr(e instanceof Error ? e.message : "No se pudo leer el archivo");
    }
  };

  const mark = <T,>(key: string, setter: (v: T) => void) => (v: T) => {
    touched.current.add(key);
    setter(v);
  };

  // OJO: este return va DESPUÉS de todos los hooks. Arriba de ellos, React saltea
  // useEffect/useMemo/useRef cuando no hay marca, la cantidad de hooks cambia entre
  // renders y la pantalla queda en blanco. Es la regla que avisa CLAUDE.md.
  if (!activeBrand || !b) {
    return <div className="p-10 text-center text-fg-muted text-[14px]">Elegí una marca en el switcher para crear una campaña.</div>;
  }

  /** Reemplaza una pieza tras editarla. Persiste en la campaña si ya existe. */
  const replacePiece = (id: string, patch: Partial<CampaignPiece>) => {
    setPieces((prev) => {
      const next = prev.map((pc) => (pc.id === id ? { ...pc, ...patch } : pc));
      if (campaignId) updateCampaign(campaignId, { pieces: next }).catch(() => { /* la UI ya está actualizada */ });
      return next;
    });
  };

  /** Las aprobadas que todavía no están en una entrega. */
  const toDeliver = pieces.filter((pc) => pc.verdict === "ok" && pc.url && !pc.deliveryId);
  const sendApproved = async () => {
    if (!campaignId || !toDeliver.length || sending) return;
    setSending(true); setSent(null);
    try {
      const r = await deliverCampaign(campaignId, toDeliver.map((pc) => pc.id));
      // El backend devuelve las piezas con `deliveryId`: se toma sólo eso, para no pisar lo que cambió acá.
      const sentIds = new Map(r.pieces.filter((p) => p.deliveryId).map((p) => [p.id, p.deliveryId as string]));
      setPieces((prev) => prev.map((pc) => (sentIds.has(pc.id) ? { ...pc, deliveryId: sentIds.get(pc.id) } : pc)));
      setSent({ ok: true, text: `${r.count} ${r.count === 1 ? "pieza fue" : "piezas fueron"} a Entregas, para revisar antes de mandarlas.`, deliveryId: r.deliveryId });
    } catch (e) {
      setSent({ ok: false, text: e instanceof Error ? e.message : "No se pudo mandar a Entregas" });
    } finally {
      setSending(false);
    }
  };

  /**
   * Anima una pieza con Kling. El motion prompt lo sugiere Gemini a partir del
   * prompt de la pieza — si falla, cae a un movimiento suave genérico en vez de
   * bloquear la animación.
   */
  const animatePiece = async (pc: CampaignPiece) => {
    if (!pc.url || animating.has(pc.id)) return;
    setAnimating((prev) => new Set(prev).add(pc.id));
    try {
      let motion = "Slow, subtle camera push-in. Natural micro-movement. Keep the subject stable.";
      try {
        const c = await curateMotionPrompt("", pc.prompt || "");
        if (c.motion) motion = c.motion;
      } catch { /* el default alcanza */ }
      const job = await createKlingVideo(pc.url, motion, "5");
      // Kling a veces resuelve en la misma respuesta; si no, se poolea por request_id.
      const url = job.video_url || (await pollKlingVideo(job.request_id)).video_url;
      if (url) replacePiece(pc.id, { type: "video", url });
    } catch (e) {
      console.error("[campaign] animación falló:", e);
      setError(e instanceof Error ? e.message : "No se pudo animar la pieza");
    } finally {
      setAnimating((prev) => { const n = new Set(prev); n.delete(pc.id); return n; });
    }
  };

  /** Referencias visuales que viajan al generador. Cap de 8 — límite de Fal. */
  /**
   * Arma las referencias CON SU ROL. Antes devolvía un array plano de URLs y el prompt
   * solo explicaba qué hacer con modelo, producto y prenda — fondo, moodboard, look &
   * feel y pose llegaban al generador como "una imagen más", sin instrucción. Por eso
   * el fondo no se respetaba: el modelo no tenía forma de saber que era EL fondo.
   * (Además la pose del Brand Kit ni siquiera se mandaba.)
   *
   * Cada rol lleva la instrucción de qué tomar de esa imagen y qué ignorar — el mismo
   * patrón que usa Ecommerce Pack, que es el que funciona.
   */
  type Ref = { url: string; role: RefRole; name: string };
  const buildRefs = async (dir: CampaignDirection | null): Promise<Ref[]> => {
    // Moodboard y luz llegan como TEXTO (la dirección). Solo van como imagen si el
    // análisis falló — degradación, avisada en la tarjeta. La luz por imagen solo
    // cuando la fuente vigente es una imagen (si es un preset, el preset manda).
    const sendMood = !dir?.ok;
    const sendLight = !dir?.ok && effectiveLight === "image";
    const skip = (role: RefRole) =>
      (role === "moodboard" && !sendMood) || (role === "lookfeel" && !sendLight);
    const refs: Ref[] = [];
    const push = (url: string | undefined | null, role: RefRole, name: string) => {
      if (url && !skip(role)) refs.push({ url, role, name });
    };

    // Orden = prioridad. Si hay que recortar por el cap de 8, se pierde lo de abajo.
    const avatar = (b.avatars || []).find((a) => a.id === avatarId);
    push(avatar?.imageUrl, "avatar", avatar?.name || "modelo");
    (b.products || []).filter((x) => productIds.includes(x.id)).forEach((x) => {
      push(x.imageUrl, "product", x.name);
      (x.images || []).forEach((im) => push(im.imageUrl, "product", `${x.name} (otra vista)`));
    });
    (b.clothing || []).filter((c) => clothingIds.includes(c.id)).forEach((c) => push(c.imageUrl, "clothing", c.name));
    const bg = (b.backgrounds || []).find((x) => x.id === backgroundId);
    push(bg?.imageUrl, "background", bg?.name || "fondo");
    const po = (b.poses || []).find((x) => x.id === poseId);
    push(po?.imageUrl, "pose", po?.name || "pose");
    const mb = (b.moodboards || []).find((m) => m.id === moodboardId);
    push(mb?.imageUrl, "moodboard", mb?.name || "moodboard");
    // Tablero: si no se pudo leer, viaja su primera imagen (no las 8: se comerían el cap).
    if (boardImages[0]) push(boardImages[0].imageUrl, "moodboard", `tablero ${moodBoard}`);
    const lf = (b.lookAndFeel || []).find((l) => l.id === lookFeelId);
    push(lf?.imageUrl, "lookfeel", lf?.name || "look & feel");

    // Inputs propios de la campaña, cada uno con SU rol.
    savedInputs.forEach((i) => push(i.url, i.type as RefRole, i.name));
    // Los pendientes tienen un blob: URL que solo existe en ESTE navegador — el backend
    // no lo puede bajar. Se mandan como data URL, que sí viaja.
    for (const pi of pendingInputs) {
      if (skip(pi.type as RefRole)) continue;
      push(await fileToDataUrl(pi.file), pi.type as RefRole, pi.name);
    }
    return refs.slice(0, 8);
  };

  /**
   * Genera SIN salir de la pantalla: las piezas se dibujan en el canvas de al lado.
   * La campaña se crea en la primera corrida y después se reusa, así regenerar no
   * deja campañas huérfanas.
   */
  const submit = async () => {
    setSaving(true); setError(null);
    try {
      let id = campaignId;
      if (!id) {
        const c = await createCampaign({
          brandId: b.id,
          // Si no le pusieron nombre, la primera línea del brief sirve mejor que
          // "Campaña sin nombre" — que es lo que se veía en todas las campañas viejas.
          name: name.trim() || brief.trim().split("\n")[0].slice(0, 60) || "Campaña sin nombre",
          brief: brief.trim(),
          avatarId, productIds, clothingIds, backgroundId, moodboardId, lookFeelId, poseId, lightingId, moodBoard,
          shotPlan: "ai",
          variationsPerShot,
          aspectRatios: aspectRatios.length ? aspectRatios : ["9:16"],
          resolution,
        });
        id = c.id;
        setCampaignId(id);
      } else {
        // Reabierta o regenerada: guardar lo elegido ahora, así la próxima vez abre igual.
        updateCampaign(id, {
          ...(name.trim() ? { name: name.trim() } : {}),
          brief: brief.trim(), avatarId, productIds, clothingIds, backgroundId, moodboardId, lookFeelId, poseId,
          lightingId, moodBoard, variationsPerShot, aspectRatios, resolution,
        } as Partial<Campaign>).catch(() => { /* lo elegido igual se usa en esta corrida */ });
      }

      // Los inputs propios que se cargaron ANTES de que la campaña existiera se
      // suben ahora, para que queden registrados con qué se genero.
      if (pendingInputs.length && id) {
        try {
          const byType = new Map<CampaignInput["type"], File[]>();
          for (const pi of pendingInputs) {
            byType.set(pi.type, [...(byType.get(pi.type) || []), pi.file]);
          }
          for (const [type, files] of byType) {
            const saved = await uploadCampaignInputs(id, files, type);
            setSavedInputs((prev) => [...prev, ...saved]);
          }
          pendingInputs.forEach((pi) => URL.revokeObjectURL(pi.preview));
          setPendingInputs([]);
        } catch (e) {
          // No frenamos la generación por esto: el material igual se usa como ref
          // en esta corrida; lo que se pierde es el registro histórico.
          console.error("[campaña] no se pudieron guardar los inputs:", e);
        }
      }

      const dir = await ensureDirection();
      const refs = await buildRefs(dir);
      // Un moodboard leído cuenta como insumo aunque no viaje como imagen.
      if (refs.length === 0 && !b.brandContext && !dir?.ok) {
        setError("Elegí al menos un asset (producto, modelo, moodboard…) o cargá brand context.");
        setSaving(false);
        return;
      }

      const ctx = (b.brandContext || "").slice(0, 400);
      const prodNames = (b.products || []).filter((x) => productIds.includes(x.id)).map((x) => x.name).join(", ");
      const clothingNames = (b.clothing || []).filter((c) => clothingIds.includes(c.id)).map((c) => c.name).join(", ");
      const light = lighting.find((l) => l.id === lightingId);
      const basePrompt =
        `Professional advertising campaign photograph for the brand ${b.name}. ` +
        // Prueba 2026-10-12: el fondo solo al final (en la lista de refs) perdió las 3
        // tiradas contra el mundo del moodboard. Nombrado arriba, manda.
        `${hasBackground ? "SETTING: the scene takes place in the EXACT location shown in the BACKGROUND reference image — same space, architecture, surfaces, colours, tones and ambient light. Do NOT brighten, whiten, simplify or restyle it, and do NOT move the scene to a studio. " : ""}` +
        `${avatarId ? "Use the EXACT model from the identity reference (same face, hair, skin). " : ""}` +
        `${prodNames ? `Feature the product(s): ${prodNames}, reproduced faithfully from the reference. ` : ""}` +
        `${clothingNames ? `The model wears: ${clothingNames}, matched to the reference. ` : ""}` +
        `${ctx} ` +
        // El preset de iluminación inyecta SU fragmento de prompt — es lo que hace
        // que el banco de luces sirva y no sea sólo una miniatura.
        // Un solo dueño de la luz: el preset, o la luz leída de la referencia, o la
        // del moodboard. Nunca dos a la vez (antes eran tres órdenes peleando).
        // Con fondo, la luz del MOODBOARD no va: la escena se ilumina como el fondo.
        // Una luz elegida a propósito (preset o referencia) sí va.
        `${effectiveLight === "preset" && light ? `Lighting: ${light.prompt}. `
          : dir?.ok && dir.lighting && !(hasBackground && dir.lighting_source === "moodboard") ? `Lighting: ${dir.lighting} ` : ""}` +
        `High-end editorial commercial quality, sharp, photorealistic. No text, no watermark, no logo overlay.` +
        (dir ? directionPrompt(dir, {
          background: !!backgroundId || ownHas("background"),
          pose: !!poseId || ownHas("pose"),
        }) : "") +
        describeRefs(refs);

      const ars = aspectRatios.length ? aspectRatios : ["9:16"];
      const shots = plan?.shots?.length
        ? plan.shots
        : Array.from({ length: variationsPerShot }, (_, i) => ({
            id: `var_${i}`, label: `Variante ${i + 1}`, why: "", framing: "", prompt: "",
          }));
      const jobs: Array<{ ar: string; shot: typeof shots[number] }> = [];
      shots.forEach((shot) => ars.forEach((ar) => jobs.push({ ar, shot })));
      const capped = jobs.slice(0, MAX_PIECES_PER_RUN);

      setProgress({ done: 0, total: capped.length });
      const fresh: CampaignPiece[] = [];
      for (let i = 0; i < capped.length; i++) {
        const { ar, shot } = capped[i];
        const shotPrompt = shot.prompt ? `${basePrompt} SHOT: ${shot.prompt}` : basePrompt;
        try {
          const job = refs.length
            ? await createImageEdit(refs.map((r) => r.url), shotPrompt, ar, resolution)
            : await createTextToImage(shotPrompt, ar, resolution);
          const r = await pollImageGen(job.request_id);
          fresh.push({ id: `pc_${pieces.length + i}_${ar}_${i}`, url: r.image_url || "", type: "image", aspectRatio: ar, prompt: shotPrompt, label: shot.label || undefined, status: r.image_url ? "done" : "failed" });
        } catch (e) {
          console.error("[campaign] pieza falló:", e);
          fresh.push({ id: `pc_${pieces.length + i}_${ar}_${i}`, url: "", type: "image", aspectRatio: ar, prompt: shotPrompt, label: shot.label || undefined, status: "failed" });
        }
        setProgress((pr) => ({ ...pr, done: pr.done + 1 }));
        setPieces((prev) => [...prev, fresh[fresh.length - 1]]);
      }

      // Persistir en la campaña. Si falla, las piezas siguen visibles en memoria.
      try { await updateCampaign(id, { pieces: [...pieces, ...fresh], status: "review" }); } catch { /* noop */ }

      // Y guardarlas TAMBIÉN como generations, tagueadas con la campaña: así la
      // biblioteca (Contenido) las ve. Antes vivían sólo dentro de `campaign.pieces`
      // y nunca aparecían ahí — dos almacenes que no se cruzaban.
      for (const pc of fresh) {
        if (!pc.url) continue;
        try {
          await saveGeneration({
            brandId: b.id,
            campaignId: id,
            toolId: "campaign",
            title: pc.label || name.trim() || "Pieza de campaña",
            type: pc.type === "video" ? "video" : "image",
            status: "completed",
            thumbnailUrl: pc.url,
            outputUrl: pc.url,
            metadata: { prompt: pc.prompt, aspectRatio: pc.aspectRatio, campaignName: name.trim() },
          });
        } catch { /* la pieza ya está en la campaña; el índice puede reintentarse */ }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo generar");
    } finally {
      setSaving(false);
    }
  };

  /** Un control del panel: rótulo + miniatura de lo elegido + acción.
   *  La miniatura importa — en los acordeones viejos no veías qué habías elegido
   *  sin abrirlos. */
  /** Fila de selección. Antes era un componente PROPIO que replicaba a mano el
   *  SelectorTrigger del Lab ("mismas medidas que el del Lab", decía el comentario) —
   *  justo la duplicación que workspace-template.md §4 advierte que hay que evitar.
   *  Su única ventaja real, el stack de miniaturas para multi-select, se movió al
   *  componente compartido, así que ahora las tres pantallas usan el mismo. */
  const Control = ({ label, items, onOpen, empty }: {
    label: string;
    items: Array<{ id: string; name: string; thumb?: string }>;
    onOpen: () => void;
    empty: string;
  }) => (
    <SelectorTrigger
      label={label}
      value={items.length === 0 ? empty
           : items.length === 1 ? items[0].name
           : `${items.length} elegidos`}
      thumbs={items.map((it) => it.thumb).filter(Boolean) as string[]}
      onClick={onOpen}
    />
  );

  /** Los assets elegidos de un tipo, del Brand Kit Y propios de la campaña.
   *  Los propios llevan el sufijo "· campaña" en `kind` (para distinguirlos en la
   *  lista), así que la comparación no puede ser exacta o no aparecerían en su
   *  control. */
  const byKind = (kind: string) =>
    chosen.filter((c) => c.kind === kind || c.kind === `${kind} · campaña`);

  return (
    /* Misma estructura que el Lab: header arriba a todo el ancho, y debajo el
       panel + área de trabajo. Antes esta pantalla no tenía header —el título
       vivía dentro del panel— y por eso se leía como otra app. */
    <div className="h-full flex flex-col overflow-hidden" style={{ background: "var(--color-canvas)", color: C.ink }}>

      <header className="border-b border-edge px-5 py-3 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate("/dashboard/campanas")}
                  className="w-7 h-7 rounded-md bg-[var(--color-action-subtle)] flex items-center justify-center cursor-pointer hover:bg-[var(--color-surface-2)] transition-colors"
                  title="Volver a Campañas">
            <ArrowLeft size={14} className="text-[var(--color-action)]" />
          </button>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nueva campaña"
            className="bg-transparent outline-none text-[14px] font-semibold text-fg leading-none min-w-0 w-full sm:min-w-[180px]"
          />
        </div>
        <div className="flex items-center gap-3 text-[11px] text-fg-muted">
          {/* Planos y otras referencias del proyecto todavía se cargan en el tablero. */}
          {campaignId && (
            <button onClick={() => navigate(`/dashboard/tablero/${encodeURIComponent(campaignId)}`)}
                    className="hover:text-fg underline-offset-2 hover:underline cursor-pointer">Tablero</button>
          )}
          <span className="uppercase tracking-[.09em] hidden sm:inline">{b.name}</span>
        </div>
      </header>

      {/* En celular, panel y lienzo uno debajo del otro (antes el panel de 420 px se cortaba). */}
      <div className="flex-1 flex flex-col md:flex-row overflow-y-auto md:overflow-hidden">

      {/* ── PANEL ─────────────────────────────────────────────────── */}
      <aside className="w-full md:w-[420px] shrink-0 flex flex-col md:h-full" style={{ background: "var(--color-surface-0)", borderRight: `1px solid ${C.hair}` }}>

        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">

          {/* El brief — lo primero y lo único obligatorio */}
          <div className="px-1 pb-1">
            <div className="flex items-baseline gap-2 border-b pb-1.5 mb-2.5" style={{ borderColor: "var(--color-edge-subtle)" }}>
              <span className="text-[11px] font-semibold tracking-tight" style={{ color: C.ink }}>El brief</span>
            </div>
            <textarea
              autoFocus
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
              rows={5}
              placeholder="Qué hay que hacer. O adjuntá el PDF del cliente."
              className="w-full bg-transparent outline-none resize-none rounded-[5px] p-2.5"
              style={{ fontFamily: SERIF, fontSize: 14, lineHeight: 1.5, color: C.ink, border: `1px solid ${C.hair}` }}
            />
            <div className="flex items-center gap-2.5 mt-1.5 flex-wrap">
              <input ref={fileRef} type="file" accept=".pdf,.txt,.md" className="hidden"
                     onChange={(e) => { handleAttach(e.target.files?.[0]); e.target.value = ""; }} />
              <button onClick={() => fileRef.current?.click()}
                      className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer" style={{ color: C.ink3 }}>
                <Paperclip size={10} /> {attached ? "Otro archivo" : "Adjuntar"}
              </button>
              {reading && (
                <span className="inline-flex items-center gap-1 text-[11px]" style={{ color: C.ink3 }}>
                  <Loader2 size={9} className="animate-spin" /> leyendo…
                </span>
              )}
              {attached && <span className="text-[11px] truncate" style={{ color: C.ink2 }}>{attached.name}</span>}
            </div>
            {attachErr && <p className="text-[11px] mt-1" style={{ color: C.err }}>{attachErr}</p>}
          </div>

          <div className="h-px mx-1 my-2" style={{ background: C.hair }} />

          {/* Los assets — salen del banco de la marca */}
          <Control label="Prendas"    items={byKind("Prenda")}    onOpen={() => setPicker("clothing")} empty="del banco de la marca" />
          <Control label="Productos"  items={byKind("Producto")}  onOpen={() => setPicker("products")} empty="ninguno" />
          <Control label="Modelo"     items={byKind("Modelo")}    onOpen={() => setPicker("avatar")} empty="ninguno" />
          <Control label="Fondo"      items={byKind("Fondo")}     onOpen={() => setPicker("background")} empty="estudio" />
          <Control label="Moodboard"  items={byKind("Moodboard")} onOpen={() => setPicker("moodboard")} empty="ninguno" />
          {/* Iluminación — preset del sistema, no del brand kit. Por eso `items` sale
              de `lighting` y no de `byKind()`. */}
          <Control
            label="Iluminación"
            items={effectiveLight === "image"
              ? byKind("Look & feel")
              : lightingId ? lighting.filter((l) => l.id === lightingId).map((l) => ({ id: l.id, name: l.name, thumb: systemAssetUrl(l.imageUrl) })) : []}
            onOpen={() => setPicker("lighting")}
            empty={moodRef ? "la del moodboard" : "automática"}
          />
          {/* Pose y Look & feel tenían su Picker escrito pero NINGÚN control que lo
              abriera, así que eran inalcanzables desde la UI. La pose importa: define
              postura Y encuadre, y es el input que más se pasa suelto. */}
          <Control label="Pose"        items={byKind("Pose")}        onOpen={() => setPicker("pose")} empty="libre" />

        </div>

        {/* Parámetros de corrida — formato / resolución / variantes. Van acá, pegados
            al botón: lo que define CÓMO sale la pieza vive donde la disparás. */}
        <div className="px-5 pt-3 pb-1 space-y-2.5">
          <Options label="Formato" options={AR_OPTIONS} values={aspectRatios}
                   onToggle={(ar) => { touched.current.add("ratios"); setAspectRatios((prev) => (prev.includes(ar) ? prev.filter((x) => x !== ar) : [...prev, ar])); }} />
          <Options label="Resolución" options={RES_OPTIONS} value={resolution} onPick={setResolution} />
          <Options label="Variantes" options={[1, 2, 3, 4]} value={variationsPerShot} onPick={setVariationsPerShot}
                   render={(v) => `${v}×`} />
        </div>

        {/* El botón de generar: SIEMPRE visible, con lo que va a salir y lo que cuesta.
            Antes había que scrollear hasta el final del formulario para encontrarlo. */}
        <div className="px-5 pt-3 pb-4" style={{ borderTop: `1px solid ${C.hairSoft}` }}>
          {error && <p className="text-[11.5px] mb-2" style={{ color: C.err }}>{error}</p>}
          {/* Se apaga sin brief, igual que el Lab se apaga sin prompt: el botón
              refleja si REALMENTE se puede generar, no solo si está guardando.
              Antes se podía apretar con el formulario vacío. */}
          <button
            onClick={submit}
            disabled={saving || !brief.trim()}
            className="w-full h-11 rounded-[var(--radius-sm)] text-[13px] font-semibold transition-colors flex items-center justify-center gap-2"
            style={
              saving || !brief.trim()
                ? { background: "var(--color-surface-2)", color: "var(--color-fg-faint)", cursor: "not-allowed" }
                : { background: C.accent, color: C.accentFg, cursor: "pointer" }
            }
          >
            {saving
              ? <><Loader2 size={13} className="animate-spin" /> {progress.total ? `${progress.done}/${progress.total}` : "Creando…"}</>
              : <>{pieces.length > 0 ? "Generar más" : "Generar"} · {plan?.shots?.length ? plan.shots.length * Math.max(1, aspectRatios.length) : pieceCount} piezas</>}
          </button>
          <div className="text-[10.5px] text-center mt-2" style={{ color: C.ink2 }}>
            ≈ {formatUsd(estimate)} · {resolution}
          </div>
        </div>
      </aside>

      {/* ── LIENZO ────────────────────────────────────────────────── */}
      {/* ── Columna del MEDIO: banco de assets ───────────────────────────
           Antes los pickers REEMPLAZABAN el lienzo ("se abren ACÁ, en el lienzo"):
           mientras elegías prendas perdías de vista el plan de tomas. Ahora es la
           columna del medio del workspace de 3 columnas — empuja el lienzo, que
           sigue visible. Mismo patrón que el Lab (ver components/workspace). */}
      {/* Un picker por vez — el que abrió el campo. Con pestañas de ORIGEN
           (Presets del sistema / De la marca / Pinterest), como en Genera. */}
      <SelectorPanel
        open={picker !== null}
        title={picker ? PICKER_TITLES[picker] : ""}
        onClose={() => setPicker(null)}
        width={340}
        tabs={panel && picker === "moodboard" ? FOLDERS_FIRST : picker ? PICKER_TABS[picker] : undefined}
        activeTab={pickerTab}
        onTabChange={(id) => setPickerTab(id as typeof pickerTab)}
      >
        {picker === "clothing" && (
          <Picker label="Prendas" hint={String((b.clothing || []).length)} multi
                  items={(b.clothing || []).map((c) => ({ id: c.id, name: c.name, thumb: c.imageUrl ? clothingImageUrl(c.imageUrl) : undefined }))}
                  selectedIds={clothingIds} onToggle={mark("clothing", toggle(setClothingIds))}
                  ownItems={ownOf("clothing")} onUpload={(f) => addInputs(f, "clothing")}
                  onRemoveOwn={removeOwn} uploading={uploadingInput}
                  onZoom={(url, caption) => setZoom({ items: [{ url, caption }], index: 0 })} />
        )}
        {picker === "products" && (
          <Picker label="Productos" hint={String((b.products || []).length)} multi
                  items={(b.products || []).map((x) => ({ id: x.id, name: x.name, thumb: x.imageUrl ? productImageUrl(x.imageUrl) : undefined }))}
                  selectedIds={productIds} onToggle={mark("products", toggle(setProductIds))}
                  ownItems={ownOf("product")} onUpload={(f) => addInputs(f, "product")}
                  onRemoveOwn={removeOwn} uploading={uploadingInput}
                  onZoom={(url, caption) => setZoom({ items: [{ url, caption }], index: 0 })} />
        )}
        {picker === "avatar" && (
          <Picker label="Modelo" hint={String((b.avatars || []).length)}
                  items={(b.avatars || []).map((a) => ({ id: a.id, name: a.name, thumb: a.imageUrl ? avatarImageUrl(a.imageUrl) : undefined }))}
                  selectedId={avatarId} onSingle={mark("avatar", setAvatarId)}
                  ownItems={ownOf("avatar")} onUpload={(f) => addInputs(f, "avatar")}
                  onRemoveOwn={removeOwn} uploading={uploadingInput}
                  onZoom={(url, caption) => setZoom({ items: [{ url, caption }], index: 0 })} />
        )}
        {picker === "background" && (
          <Picker label="Fondo" hint="opcional"
                  items={(b.backgrounds || []).map((x) => ({ id: x.id, name: x.name, thumb: x.imageUrl ? backgroundImageUrl(x.imageUrl) : undefined }))}
                  selectedId={backgroundId} onSingle={mark("background", setBackgroundId)}
                  ownItems={ownOf("background")} onUpload={(f) => addInputs(f, "background")}
                  onRemoveOwn={removeOwn} uploading={uploadingInput}
                  onZoom={(url, caption) => setZoom({ items: [{ url, caption }], index: 0 })} />
        )}
        {picker === "moodboard" && pickerTab === "pinterest" && (
          <PinterestBoards brandId={b.id} dest="moodboard" items={b.moodboards || []} thumb={moodboardImageUrl}
                  mode="board" selectedBoard={moodBoard} onImported={refreshBrands}
                  onPickBoard={mark("moodboard", (name: string | null) => { setMoodBoard(name); if (name) setMoodboardId(null); })} />
        )}
        {picker === "moodboard" && pickerTab !== "pinterest" && (
          <Picker label="Moodboard" hint="dirección"
                  items={(b.moodboards || []).filter((m) => !fromPinterest(m)).map((m) => ({ id: m.id, name: m.name, thumb: m.imageUrl ? moodboardImageUrl(m.imageUrl) : undefined }))}
                  selectedId={moodboardId} onSingle={mark("moodboard", (id: string | null) => { setMoodboardId(id); if (id) setMoodBoard(null); })}
                  ownItems={ownOf("moodboard")} onUpload={(f) => addInputs(f, "moodboard")}
                  onRemoveOwn={removeOwn} uploading={uploadingInput}
                  onZoom={(url, caption) => setZoom({ items: [{ url, caption }], index: 0 })} />
        )}
        {/* Iluminación = un solo dueño de la luz: un preset del sistema O una imagen de
            referencia (lo que antes era "Look & feel"). Elegir uno deselecciona el otro.
            La imagen aporta SOLO la luz — se lee en la Dirección creativa. */}
        {picker === "lighting" && (
          pickerTab === "presets" ? (
            <Picker label="Iluminación" hint={`${lighting.length} presets`}
                    items={lighting.map((l) => ({ id: l.id, name: l.name, thumb: systemAssetUrl(l.imageUrl) }))}
                    selectedId={effectiveLight === "preset" ? lightingId : null}
                    onSingle={mark("lighting", (id: string | null) => {
                      setLightingId(id);
                      if (id) { setLightSource("preset"); setLookFeelId(null); } else setLightSource(null);
                    })}
                    onZoom={(url, caption) => setZoom({ items: [{ url, caption }], index: 0 })} />
          ) : (
            <Picker label="Referencia de luz" hint="solo aporta la luz"
                    items={(b.lookAndFeel || []).map((l) => ({ id: l.id, name: l.name, thumb: l.imageUrl ? lookAndFeelImageUrl(l.imageUrl) : undefined }))}
                    selectedId={effectiveLight === "image" ? lookFeelId : null}
                    onSingle={mark("lookFeel", (id: string | null) => {
                      setLookFeelId(id);
                      if (id) { setLightSource("image"); setLightingId(null); } else setLightSource(null);
                    })}
                    ownItems={ownOf("lookfeel")}
                    onUpload={(f) => { addInputs(f, "lookfeel"); setLightSource("image"); setLightingId(null); }}
                    onRemoveOwn={removeOwn} uploading={uploadingInput}
                    onZoom={(url, caption) => setZoom({ items: [{ url, caption }], index: 0 })} />
          )
        )}
        {picker === "pose" && (
          pickerTab === "pinterest" ? (
            <PinterestBoards brandId={b.id} dest="pose" items={(b.poses || []) as BoardImage[]} thumb={poseImageUrl}
                    mode="image" selectedId={poseId} onPickImage={mark("pose", setPoseId)} onImported={refreshBrands} />
          ) : (
            <Picker label="Poses" hint="estrictas"
                    items={(b.poses || []).filter((x) => !fromPinterest(x)).map((x) => ({ id: x.id, name: x.name, thumb: x.imageUrl ? poseImageUrl(x.imageUrl) : undefined }))}
                    selectedId={poseId} onSingle={mark("pose", setPoseId)}
                    ownItems={ownOf("pose")} onUpload={(f) => addInputs(f, "pose")}
                    onRemoveOwn={removeOwn} uploading={uploadingInput}
                  onZoom={(url, caption) => setZoom({ items: [{ url, caption }], index: 0 })} />
          )
        )}
      </SelectorPanel>

      {zoom && (
        <Lightbox
          items={zoom.items}
          index={zoom.index}
          onClose={() => setZoom(null)}
          onNavigate={(next) => setZoom((z) => (z ? { ...z, index: next } : z))}
        />
      )}

      {/* Columna derecha: SOLO el área de trabajo.
          Los parámetros de corrida (formato / resolución / variantes) estaban acá
          arriba siguiendo el patrón RUN SETTINGS de Invent. Se movieron al panel
          izquierdo (2026-09-25): arriba del lienzo se leían como parte del canvas y
          quedaban lejos del botón que dispara la corrida. Mismo cambio que el Lab. */}
      <div className="flex-1 flex flex-col min-w-0">
      <main
        className="flex-1 min-h-[70vh] md:min-h-0 overflow-y-auto relative"
        style={{ background: "radial-gradient(ellipse 50% 30% at 50% 0%, var(--color-surface-0), var(--color-canvas) 80%)" }}
      >
        {/* Dirección creativa: qué se leyó del moodboard y la luz, ANTES de generar. */}
        {dirStatus !== "idle" && (
          <DirectionCard status={dirStatus} d={direction} onRetry={() => { void ensureDirection(true); }} />
        )}
        {opening ? (
          <div className="h-full flex items-center justify-center text-[12px]" style={{ color: C.ink3 }}>
            <Loader2 size={14} className="animate-spin mr-2" /> Abriendo la campaña…
          </div>
        ) : pieces.length > 0 || progress.total > 0 ? (
          /* Con piezas, mandan las piezas: antes el plan las tapaba y no se podían aprobar (C.4). */
          <div className="p-6">
            <div className="flex items-baseline justify-between mb-4">
              <span className="text-[11px] uppercase tracking-[.12em]" style={{ color: C.ink2 }}>
                {pieces.length} {pieces.length === 1 ? "pieza" : "piezas"}
              </span>
              {saving && progress.total > 0 ? (
                <span className="text-[11px] tabular-nums" style={{ color: C.ink3 }}>
                  generando {progress.done}/{progress.total}
                </span>
              ) : (
                <button type="button" onClick={sendApproved} disabled={!toDeliver.length || sending || !campaignId}
                        className="h-8 px-3 rounded-[var(--radius-sm)] text-[12px] font-medium cursor-pointer disabled:opacity-40 flex items-center gap-1.5"
                        style={{ background: C.accent, color: C.accentFg }}>
                  {sending && <Loader2 size={12} className="animate-spin" />}
                  {toDeliver.length ? `Mandar ${toDeliver.length} ${toDeliver.length === 1 ? "aprobada" : "aprobadas"} a Entregas` : "Aprobá piezas para mandarlas a Entregas"}
                </button>
              )}
            </div>
            {sent && (
              <p className="text-[11.5px] -mt-2 mb-3" style={{ color: sent.ok ? C.ink3 : C.err }}>
                {sent.text}{" "}
                {sent.deliveryId && (
                  <button type="button" onClick={() => navigate(`/dashboard/entregas?id=${encodeURIComponent(sent.deliveryId!)}`)}
                          className="underline cursor-pointer" style={{ color: C.ink }}>Abrir la entrega</button>
                )}
              </p>
            )}
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-2">
              {pieces.map((pc) => (
                <figure key={pc.id} className="rounded-[var(--radius-sm)] overflow-hidden"
                        style={{ background: C.paper2, border: `1px solid ${pc.verdict === "ok" ? C.ink : C.hair}`, opacity: pc.verdict === "no" ? 0.55 : 1 }}>
                  <div className="group relative">
                  {pc.url && pc.type === "video" ? (
                    <video src={pc.url} controls loop muted playsInline className="w-full h-full object-cover"
                           style={{ aspectRatio: pc.aspectRatio.replace(":", "/") }} />
                  ) : pc.url ? (
                    <img src={pc.url} alt={pc.label || ""} className="w-full h-full object-cover cursor-zoom-in"
                         onClick={() => {
                           const imgs = pieces.filter((x) => x.url && x.type !== "video");
                           setZoom({ items: imgs.map((x) => ({ url: x.url, caption: x.label })), index: imgs.findIndex((x) => x.id === pc.id) });
                         }}
                         style={{ aspectRatio: pc.aspectRatio.replace(":", "/") }} />
                  ) : (
                    <div className="flex items-center justify-center text-[11px]"
                         style={{ aspectRatio: pc.aspectRatio.replace(":", "/"), color: C.err }}>
                      falló
                    </div>
                  )}

                  {/* Acciones — aparecen en hover sobre la pieza. Editar abre el mismo
                      ImageEditPanel que usan las tools; Animar manda a Kling. */}
                  {pc.url && pc.type !== "video" && (
                    <div className="absolute top-1.5 right-1.5 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button
                        onClick={() => setEditing(pc)}
                        title="Editar esta pieza"
                        className="h-6 px-2 rounded text-[10px] font-medium backdrop-blur cursor-pointer"
                        style={{ background: "rgba(0,0,0,.6)", color: "#fff" }}
                      >
                        Editar
                      </button>
                      <button
                        onClick={() => animatePiece(pc)}
                        disabled={animating.has(pc.id)}
                        title="Animar esta pieza con Kling"
                        className="h-6 px-2 rounded text-[10px] font-medium backdrop-blur cursor-pointer disabled:opacity-60"
                        style={{ background: "rgba(0,0,0,.6)", color: "#fff" }}
                      >
                        {animating.has(pc.id) ? "Animando…" : "Animar"}
                      </button>
                    </div>
                  )}

                  {animating.has(pc.id) && (
                    <div className="absolute inset-0 flex items-center justify-center text-[11px] text-white"
                         style={{ background: "rgba(0,0,0,.55)" }}>
                      <Loader2 size={14} className="animate-spin mr-1.5" /> Animando…
                    </div>
                  )}

                  {pc.label && (
                    <figcaption className="absolute inset-x-0 bottom-0 px-2 py-1 text-[10px] text-white/90 truncate pointer-events-none"
                                style={{ background: "linear-gradient(to top, rgba(0,0,0,.8), transparent)" }}>
                      {pc.label}
                    </figcaption>
                  )}
                  </div>
                  {pc.url && (
                    <PieceVerdict verdict={pc.verdict} reason={pc.rejectReason} delivered={!!pc.deliveryId}
                                  onChange={(v) => replacePiece(pc.id, v)} />
                  )}
                </figure>
              ))}
              {/* Placeholders de lo que falta en esta tanda */}
              {saving && Array.from({ length: Math.max(0, progress.total - pieces.length) }).map((_, i) => (
                <div key={`ph${i}`} className="rounded-[var(--radius-sm)] animate-pulse"
                     style={{ aspectRatio: "4/5", background: C.paper2, border: `1px solid ${C.hair}` }} />
              ))}
            </div>
          </div>
        ) : plan ? (
          /* Lo que entendió del brief: el plan de tomas */
          <div className="p-8 max-w-[680px]">
            <p className="text-[15px] leading-relaxed mb-6" style={{ fontFamily: SERIF, color: C.ink }}>
              {plan.interpretation}
            </p>

            <div className="text-[9.5px] uppercase tracking-[.1em] mb-2.5" style={{ color: C.ink3 }}>
              {plan.shots.length} tomas
            </div>
            <div style={{ borderTop: `1px solid ${C.hair}` }}>
              {plan.shots.map((sh, i) => (
                <div key={sh.id} className="flex gap-3.5 py-2.5" style={{ borderBottom: `1px solid ${C.hair}` }}>
                  <span className="text-[10px] font-mono tabular-nums w-4 shrink-0 pt-0.5" style={{ color: C.ink3 }}>{i + 1}</span>
                  <div className="min-w-0">
                    <div className="text-[13px]" style={{ color: C.ink }}>{sh.label}</div>
                    {sh.why && <div className="text-[11.5px] mt-0.5" style={{ color: C.ink3 }}>{sh.why}</div>}
                  </div>
                </div>
              ))}
            </div>

            {plan.needs_video && (
              <p className="text-[11.5px] mt-4" style={{ color: C.ink3 }}>
                Mencionaste video. Por ahora salen las imágenes; el reel se arma después desde Fashion Reel.
              </p>
            )}

            {plan.assumptions.length > 0 && (
              <div className="mt-6">
                <div className="flex items-baseline gap-2 border-b pb-1.5 mb-2.5" style={{ borderColor: "var(--color-edge-subtle)" }}>
                  <span className="text-[11px] font-semibold tracking-tight" style={{ color: C.ink }}>Asumimos</span>
                </div>
                {plan.assumptions.slice(0, 4).map((a, i) => (
                  <p key={i} className="text-[11.5px] leading-snug mb-1" style={{ color: C.ink3 }}>· {a}</p>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* En reposo */
          <div className="h-full flex items-center justify-center">
            <p className="text-[13px] max-w-[300px] text-center leading-relaxed" style={{ color: C.ink3 }}>
              {reading
                ? "Leyendo el brief…"
                : "Escribí el brief a la izquierda y acá vas a ver qué entendimos y qué tomas se van a generar."}
            </p>
          </div>
        )}
      </main>
      </div>
      </div>

      {/* Editor de pieza — overlay. Reusa el ImageEditPanel de las tools, así el
          editar de campañas y el de las tools se comportan igual. */}
      {editing && (
        <EditOverlay
          imageUrl={editing.url}
          aspectRatio={editing.aspectRatio}
          resolution={resolution}
          title={editing.label || "Editar pieza"}
          onImageUpdated={(url) => { replacePiece(editing.id, { url }); setEditing(null); }}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
