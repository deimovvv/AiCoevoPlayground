import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ArrowLeft, Download, Loader2, Maximize2, Sparkles, Star, Trash2, Upload, X } from "lucide-react";
import { useConfirm } from "../lib/useConfirm";
import { useMe } from "../lib/useMe";
import { ImageModelPicker } from "../components/workspace/ImageModelPicker";
import { DEFAULT_IMAGE_MODEL, DEFAULT_IMAGE_QUALITY, imageModelInfo, type ImageModel, type ImageQuality } from "../lib/imageModels";
import { formatCost, imagesUsd } from "../lib/pricing";
import {
    addMesaTanda, backendUrl, createImageEdit, createTextToImage, deleteMesa, deleteMesaTanda, getDelivery, getMesa, listDeliveries,
    pollImageGen, sendMesaItemToStoryboard, toggleMesaStar,
    type DeliverySummary, type Mesa, type MesaItem,
} from "../lib/api";

/**
 * Una mesa de la campaña (openspec/changes/storyboard-y-mesas, paso 3): lo que en otras herramientas es
 * un canvas. Va de pedido a pedido, como el Lab: a la izquierda se genera (o se sube) y a la derecha quedan
 * las tandas, la más nueva arriba, cada una con su pedido, quién, cómo y con qué motor. Ese encabezado es
 * el registro de la mesa: lo que pide una persona y lo que hace Claude por el conector caen en el mismo lugar.
 *
 * El storyboard no se ve acá. Mandar una imagen a un cuadro es una acción sobre la imagen («→ storyboard»).
 */

const mono = "font-mono text-[10px] uppercase tracking-[0.06em]";
const who = (a: string | null) => (a ?? "").split("@")[0] || "alguien";
const VIA: Record<string, string> = { mano: "a mano", claude: "Claude", subida: "subida" };
const ASPECTS = ["16:9", "9:16", "4:5", "1:1"];
const MAX_REFS = 4;

function when(iso: string | null): string {
    if (!iso) return "";
    const d = new Date(iso), now = new Date();
    const time = d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    return d.toDateString() === now.toDateString() ? `hoy ${time}` : d.toLocaleDateString("es-AR", { day: "numeric", month: "short" });
}

type Filter = "todas" | "elegidas" | "mias";

export function MesaPage() {
    const { mesaId = "" } = useParams();
    const navigate = useNavigate();
    const me = useMe();
    const [mesa, setMesa] = useState<Mesa | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState<string | null>(null);        // texto de lo que está haciendo
    const [prompt, setPrompt] = useState("");
    const [refs, setRefs] = useState<string[]>([]);               // urls de imágenes de la mesa usadas como referencia
    const [model, setModel] = useState<ImageModel>(DEFAULT_IMAGE_MODEL);
    const [quality, setQuality] = useState<ImageQuality>(DEFAULT_IMAGE_QUALITY);
    const [aspect, setAspect] = useState("16:9");
    const [count, setCount] = useState(3);
    const [filter, setFilter] = useState<Filter>("todas");
    const [big, setBig] = useState<MesaItem | null>(null);
    const [picking, setPicking] = useState<string | null>(null);  // imagen a la que se le está eligiendo el cuadro
    const [boards, setBoards] = useState<DeliverySummary[] | null>(null);
    const [frames, setFrames] = useState<Record<string, number[]>>({});
    const [sentTo, setSentTo] = useState<{ deliveryId: string; frame: number } | null>(null);
    const fileRef = useRef<HTMLInputElement>(null);
    const [dialog, ask] = useConfirm();

    useEffect(() => {
        let alive = true;
        getMesa(mesaId).then((m) => alive && setMesa(m)).catch((e) => alive && setError(e.message));
        return () => { alive = false; };
    }, [mesaId]);

    useEffect(() => {
        if (!big) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setBig(null); };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [big]);

    const run = useCallback(async (label: string, fn: () => Promise<void>) => {
        setBusy(label); setError(null);
        try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
    }, []);

    const tandas = useMemo(() => {
        if (!mesa) return [];
        const mine = (me.email ?? "local").toLowerCase();
        return mesa.tandas
            .filter((t) => filter !== "mias" || (t.author ?? "").toLowerCase() === mine)
            .map((t) => ({ ...t, items: filter === "elegidas" ? t.items.filter((i) => i.star) : t.items }))
            .filter((t) => t.items.length > 0);
    }, [mesa, filter, me.email]);

    const generate = () => {
        if (!mesa || !prompt.trim()) return;
        run(`Generando ${count}…`, async () => {
            const refUrls = refs.map((u) => backendUrl(u));
            const jobs = await Promise.all(Array.from({ length: count }, () =>
                refUrls.length
                    ? createImageEdit(refUrls, prompt.trim(), aspect, "2K", { model, quality })
                    : createTextToImage(prompt.trim(), aspect, "2K", { model, quality })));
            const done = await Promise.all(jobs.map((j) => pollImageGen(j.request_id)));
            const urls = done.map((r) => (r.status === "completed" ? r.image_url : null)).filter((u): u is string => !!u);
            if (!urls.length) throw new Error(done[0]?.error || "No salió ninguna imagen");
            setBusy("Guardando en la mesa…");
            setMesa(await addMesaTanda(mesa.id, { prompt: prompt.trim(), via: "mano", engine: imageModelInfo(model).label, urls }));
            setFilter("todas");
        });
    };

    const upload = (list: FileList | null) => {
        if (!mesa || !list?.length) return;
        const files = Array.from(list).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        run("Subiendo…", async () => {
            setMesa(await addMesaTanda(mesa.id, { prompt: prompt.trim(), via: "subida", files }));
            setFilter("todas");
        });
    };

    const openPicker = (itemId: string) => {
        setPicking(itemId);
        if (boards || !mesa) return;
        listDeliveries(mesa.brandId)
            .then(async (all) => {
                const sb = all.filter((d) => d.kind === "storyboard" && (!d.campaignId || d.campaignId === mesa.campaignId));
                setBoards(sb);
                const full = await Promise.all(sb.map((d) => getDelivery(d.id)));
                setFrames(Object.fromEntries(full.map((d) => [d.id, d.items.map((i) => i.frame).filter((n): n is number => typeof n === "number")])));
            })
            .catch((e) => setError(e.message));
    };

    const send = (itemId: string, deliveryId: string, frame: number) =>
        run("Mandando al storyboard…", async () => {
            const r = await sendMesaItemToStoryboard(itemId, deliveryId, frame);
            setMesa(r.mesa); setPicking(null); setSentTo({ deliveryId, frame });
        });

    if (!mesa) {
        return <div className="h-full flex items-center justify-center text-[13px] text-fg-faint">{error ?? <Loader2 size={16} className="animate-spin" />}</div>;
    }
    const cost = formatCost(imagesUsd(count, "2K"));

    return (
        <div className="h-full flex min-h-0">
            {dialog}
            {big && (
                <div className="fixed inset-0 z-[80] flex flex-col bg-black/90" role="dialog" aria-label="Imagen grande" onClick={() => setBig(null)}>
                    <div className="h-12 shrink-0 flex items-center gap-3 px-4 text-white text-[13px]">
                        <span className="flex-1" />
                        <a href={backendUrl(big.url)} download onClick={(e) => e.stopPropagation()} className="flex items-center gap-1.5 text-white/80 hover:text-white no-underline"><Download size={13} /> Descargar</a>
                        <button onClick={() => setBig(null)} aria-label="Cerrar" className="w-8 h-8 flex items-center justify-center cursor-pointer"><X size={16} /></button>
                    </div>
                    <div className="flex-1 min-h-0 flex items-center justify-center p-4">
                        {big.kind === "video"
                            ? <video src={backendUrl(big.url)} controls autoPlay className="max-h-full max-w-full" onClick={(e) => e.stopPropagation()} />
                            : <img src={backendUrl(big.url)} alt="" className="max-h-full max-w-full object-contain" onClick={(e) => e.stopPropagation()} />}
                    </div>
                </div>
            )}

            {/* ── Generar ── */}
            <aside className="w-[340px] shrink-0 border-r border-edge bg-surface-1 overflow-y-auto p-4 flex flex-col gap-4">
                <Link to={`/dashboard/campaigns/${mesa.campaignId}/mesas`} className="text-[12px] text-fg-muted hover:text-fg no-underline inline-flex items-center gap-1">
                    <ArrowLeft size={12} /> {mesa.campaignName ?? "Campaña"}
                </Link>
                <div>
                    <h1 className="text-[22px] text-fg leading-tight">{mesa.name}</h1>
                    <p className="mt-1 text-[12px] text-fg-muted">
                        {mesa.kind} · {mesa.items} {mesa.items === 1 ? "imagen" : "imágenes"}{mesa.authors.length > 0 && ` · ${mesa.authors.map(who).join(", ")}`}
                    </p>
                </div>

                <div>
                    <p className={`${mono} text-fg-faint mb-1.5`}>Referencias · {refs.length}/{MAX_REFS}</p>
                    {refs.length === 0 ? (
                        <p className="text-[12px] text-fg-faint leading-relaxed">Sin referencias: genera sólo con el texto. Para sumar una, tocá «referencia» sobre una imagen de la mesa.</p>
                    ) : (
                        <div className="grid grid-cols-4 gap-1.5">
                            {refs.map((u) => (
                                <span key={u} className="relative">
                                    <img src={backendUrl(u)} alt="" className="w-full aspect-square object-cover rounded-[5px] border border-edge" />
                                    <button onClick={() => setRefs((r) => r.filter((x) => x !== u))} aria-label="Quitar referencia"
                                        className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-fg text-[var(--color-canvas)] flex items-center justify-center cursor-pointer"><X size={10} /></button>
                                </span>
                            ))}
                        </div>
                    )}
                </div>

                <div>
                    <p className={`${mono} text-fg-faint mb-1.5`}>Qué querés</p>
                    <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={5} placeholder="Medio caminando, gira la cabeza a cámara…"
                        className="w-full bg-[var(--color-control-bg)] border border-edge rounded-[var(--radius-md)] px-3 py-2.5 text-[13px] text-fg placeholder:text-fg-faint outline-none focus:border-fg/40 resize-none" />
                </div>

                <ImageModelPicker model={model} quality={quality} onModelChange={setModel} onQualityChange={setQuality} label="Motor" />

                <div className="flex items-center gap-3">
                    <div className="flex rounded-[var(--radius-sm)] border border-edge overflow-hidden text-[12px]">
                        {ASPECTS.map((a) => (
                            <button key={a} onClick={() => setAspect(a)}
                                className={`h-7 px-2 cursor-pointer border-r border-edge last:border-0 ${aspect === a ? "bg-fg text-[var(--color-canvas)]" : "text-fg-muted hover:text-fg"}`}>{a}</button>
                        ))}
                    </div>
                    <div className="flex rounded-[var(--radius-sm)] border border-edge overflow-hidden text-[12px] ml-auto" title="Cuántas opciones">
                        {[1, 2, 3, 4].map((n) => (
                            <button key={n} onClick={() => setCount(n)}
                                className={`h-7 w-7 cursor-pointer border-r border-edge last:border-0 ${count === n ? "bg-fg text-[var(--color-canvas)]" : "text-fg-muted hover:text-fg"}`}>{n}</button>
                        ))}
                    </div>
                </div>

                <div>
                    <button onClick={generate} disabled={!!busy || !prompt.trim()}
                        className="w-full h-10 flex items-center justify-center gap-2 rounded-[var(--radius-md)] bg-fg text-[var(--color-canvas)] text-[13px] font-medium cursor-pointer disabled:opacity-50">
                        {busy ? <><Loader2 size={13} className="animate-spin" /> {busy}</> : <><Sparkles size={13} /> Generar {count} {count === 1 ? "opción" : "opciones"}</>}
                    </button>
                    <p className="mt-1.5 text-[11px] text-fg-faint text-center" title="Estimado — precios en pricing.ts">{count} img · {cost.label} por intento</p>
                </div>

                <div className="border-t border-edge pt-3">
                    <button onClick={() => fileRef.current?.click()} disabled={!!busy}
                        className="w-full h-8 flex items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border border-edge text-[12px] text-fg-muted hover:text-fg cursor-pointer disabled:opacity-50">
                        <Upload size={12} /> Subir imágenes como una tanda
                    </button>
                    <input ref={fileRef} type="file" multiple hidden accept="image/*,video/*" onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />
                    <p className="mt-2 text-[11px] text-fg-faint leading-relaxed">Lo que le pidas a tu Claude para esta mesa cae acá igual, con su pedido.</p>
                </div>

                <button onClick={async () => {
                    if (await ask({ title: `¿Borrar la mesa «${mesa.name}»?`, body: `Se borran sus ${mesa.items} imágenes. Lo que ya está en un storyboard no se toca. No se puede deshacer.`, confirm: "Borrar la mesa", danger: true }))
                        run("Borrando…", async () => { await deleteMesa(mesa.id); navigate(`/dashboard/campaigns/${mesa.campaignId}/mesas`); });
                }} className="mt-auto self-start flex items-center gap-1.5 text-[11px] text-fg-faint hover:text-[var(--color-error)] cursor-pointer"><Trash2 size={11} /> Borrar la mesa</button>
            </aside>

            {/* ── Tandas ── */}
            <main className="flex-1 min-w-0 overflow-y-auto px-5 md:px-6 py-4">
                <div className="flex items-center gap-1.5 mb-4">
                    {([["todas", "Todas"], ["elegidas", "★ Elegidas"], ["mias", "Las mías"]] as [Filter, string][]).map(([f, label]) => (
                        <button key={f} onClick={() => setFilter(f)}
                            className={`h-7 px-3 rounded-full border text-[12px] cursor-pointer ${filter === f ? "bg-fg text-[var(--color-canvas)] border-fg" : "border-edge bg-surface-1 text-fg-muted hover:text-fg"}`}>{label}</button>
                    ))}
                    {sentTo && (
                        <Link to={`/dashboard/entregas?id=${sentTo.deliveryId}`} className="ml-auto text-[12px] text-fg no-underline hover:underline">
                            Quedó en el #{sentTo.frame} · ver el storyboard →
                        </Link>
                    )}
                </div>
                {error && <p className="mb-4 text-[12px] text-[var(--color-error)] flex items-center gap-2">{error} <button onClick={() => setError(null)} className="cursor-pointer"><X size={12} /></button></p>}

                {tandas.length === 0 && (
                    <p className="py-16 text-center text-[13px] text-fg-faint">
                        {mesa.tandas.length === 0 ? "La mesa está vacía. Escribí qué querés y generá, o subí imágenes." : "Nada con ese filtro."}
                    </p>
                )}

                {tandas.map((t) => (
                    <section key={t.id} className="group/t mb-7">
                        <div className="flex items-baseline gap-3 mb-2">
                            <p className="flex-1 min-w-0 text-[14px] text-fg leading-snug">{t.prompt ? `«${t.prompt}»` : <span className="text-fg-faint">Sin pedido escrito</span>}</p>
                            <span className={`${mono} text-fg-faint whitespace-nowrap`}>{who(t.author)} · {VIA[t.via] ?? t.via}{t.engine ? ` · ${t.engine}` : ""} · {when(t.createdAt)}</span>
                            <button title="Borrar esta tanda" aria-label="Borrar la tanda"
                                onClick={async () => { if (await ask({ title: "¿Borrar esta tanda?", body: "Se borran sus imágenes de la mesa.", confirm: "Borrar", danger: true })) run("Borrando…", async () => setMesa(await deleteMesaTanda(t.id))); }}
                                className="text-fg-faint hover:text-[var(--color-error)] cursor-pointer md:opacity-0 group-hover/t:opacity-100 focus:opacity-100"><Trash2 size={12} /></button>
                        </div>
                        <div className="grid gap-2.5 grid-cols-[repeat(auto-fill,minmax(240px,1fr))]">
                            {t.items.map((it) => (
                                <div key={it.id} className="group relative rounded-[var(--radius-md)] overflow-hidden border border-edge bg-surface-1">
                                    <button onClick={() => setBig(it)} aria-label="Ver grande" className="block w-full cursor-zoom-in">
                                        {it.kind === "video"
                                            ? <video src={backendUrl(it.url)} muted preload="metadata" className="w-full aspect-video object-cover bg-[var(--color-surface-2)]" />
                                            : <img src={backendUrl(it.url)} alt="" loading="lazy" className="w-full aspect-video object-cover bg-[var(--color-surface-2)]" />}
                                    </button>
                                    <button onClick={() => run("…", async () => setMesa(await toggleMesaStar(it.id)))} aria-label={it.star ? "Quitar de elegidas" : "Elegir"} aria-pressed={it.star}
                                        className={`absolute top-1.5 right-1.5 w-7 h-7 rounded-full border flex items-center justify-center cursor-pointer bg-[var(--color-surface-1)]/90 ${it.star ? "border-[#e6c46b] text-[#d39b1e]" : "border-edge text-fg-faint hover:text-fg"}`}>
                                        <Star size={13} fill={it.star ? "currentColor" : "none"} />
                                    </button>
                                    {it.sent && (
                                        <Link to={`/dashboard/entregas?id=${it.sent.deliveryId}`} title={it.sent.title}
                                            className={`${mono} absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-[3px] bg-[#131416] text-white no-underline`}>En el storyboard · #{it.sent.frame}</Link>
                                    )}
                                    {picking === it.id ? (
                                        <div className="p-2.5 border-t border-edge">
                                            <div className="flex items-center mb-1.5">
                                                <p className="flex-1 text-[11px] text-fg-muted">¿A qué cuadro?</p>
                                                <button onClick={() => setPicking(null)} aria-label="Cancelar" className="text-fg-faint hover:text-fg cursor-pointer"><X size={12} /></button>
                                            </div>
                                            {!boards ? <Loader2 size={12} className="animate-spin text-fg-faint" />
                                                : boards.length === 0 ? <p className="text-[11px] text-fg-faint leading-relaxed">Esta campaña todavía no tiene storyboard. Se crea en la campaña, con «Nuevo storyboard».</p>
                                                : boards.map((b) => (
                                                    <div key={b.id} className="mb-1.5 last:mb-0">
                                                        {boards.length > 1 && <p className="text-[11px] text-fg truncate mb-1">{b.title}</p>}
                                                        <div className="flex flex-wrap gap-1">
                                                            {(frames[b.id] ?? []).map((n) => (
                                                                <button key={n} disabled={!!busy} onClick={() => send(it.id, b.id, n)}
                                                                    className="h-6 px-1.5 rounded-[4px] border border-edge text-[11px] tabular-nums text-fg hover:bg-fg hover:text-[var(--color-canvas)] cursor-pointer disabled:opacity-50">#{n}</button>
                                                            ))}
                                                        </div>
                                                    </div>
                                                ))}
                                        </div>
                                    ) : (
                                        <div className="px-2 py-1.5 flex items-center gap-1 text-[11px] text-fg-muted">
                                            <button onClick={() => openPicker(it.id)} className="h-6 px-1.5 rounded-[4px] hover:bg-[var(--color-surface-2)] hover:text-fg cursor-pointer">→ storyboard</button>
                                            {it.kind === "image" && (
                                                <button onClick={() => setRefs((r) => r.includes(it.url) ? r.filter((x) => x !== it.url) : r.length >= MAX_REFS ? r : [...r, it.url])}
                                                    className={`h-6 px-1.5 rounded-[4px] cursor-pointer ${refs.includes(it.url) ? "bg-fg text-[var(--color-canvas)]" : "hover:bg-[var(--color-surface-2)] hover:text-fg"}`}>referencia</button>
                                            )}
                                            <span className="flex-1" />
                                            <button onClick={() => setBig(it)} aria-label="Ver grande" className="w-6 h-6 flex items-center justify-center rounded-[4px] hover:bg-[var(--color-surface-2)] hover:text-fg cursor-pointer"><Maximize2 size={11} /></button>
                                            <a href={backendUrl(it.url)} download aria-label="Descargar" className="w-6 h-6 flex items-center justify-center rounded-[4px] hover:bg-[var(--color-surface-2)] hover:text-fg text-fg-muted"><Download size={11} /></a>
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    </section>
                ))}
            </main>
        </div>
    );
}
