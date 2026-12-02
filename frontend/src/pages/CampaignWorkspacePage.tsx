import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ArrowLeft, Clapperboard, Plus, X } from "lucide-react";
import { useConfirm } from "../lib/useConfirm";
import { NuevoStoryboardPanel } from "../components/workspace/NuevoStoryboardPanel";
import {
    backendUrl, createMesa, getCampaign, listDeliveries, listMesas, updateCampaign,
    type Campaign, type DeliverySummary, type MesaSummary,
} from "../lib/api";

/**
 * La campaña como espacio de trabajo (openspec/changes/storyboard-y-mesas, paso 3).
 *
 * Una sola página con tarjetas grandes en tres grupos: Mesas (donde se genera, una por tema),
 * Storyboard (en negro, para que se distinga) y Entregas al cliente. Sin lista al costado.
 */

const mono = "font-mono text-[10px] uppercase tracking-[0.06em]";
const who = (a: string) => a.split("@")[0];
const when = (iso: string | null) => iso ? new Date(iso).toLocaleDateString("es-AR", { day: "numeric", month: "short" }) : "";
const STATE: Record<string, string> = { aprobada: "aprobada", cambios: "con cambios", en_revision: "en revisión" };

function Collage({ urls, dark = false }: { urls: string[]; dark?: boolean }) {
    if (!urls.length) return <div className={`aspect-[4/3] flex items-center justify-center text-[12px] ${dark ? "text-white/40" : "text-fg-faint bg-[var(--color-surface-2)]"}`}>Todavía vacía</div>;
    return (
        <div className={`aspect-[4/3] grid grid-cols-3 grid-rows-2 gap-0.5 ${dark ? "bg-[#131416]" : "bg-[var(--color-surface-2)]"}`}>
            <img src={backendUrl(urls[0])} alt="" loading="lazy" className={`w-full h-full object-cover ${urls.length > 1 ? "col-span-2 row-span-2" : "col-span-3 row-span-2"}`} />
            {urls.slice(1, 3).map((u) => <img key={u} src={backendUrl(u)} alt="" loading="lazy" className={`w-full h-full object-cover ${urls.length === 2 ? "row-span-2" : ""}`} />)}
        </div>
    );
}

export function CampaignWorkspacePage() {
    const { campaignId = "" } = useParams();
    const navigate = useNavigate();
    const [campaign, setCampaign] = useState<Campaign | null>(null);
    const [mesas, setMesas] = useState<MesaSummary[]>([]);
    const [deliveries, setDeliveries] = useState<DeliverySummary[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [loaded, setLoaded] = useState(false);
    const [dialog, ask] = useConfirm();
    const [newBoard, setNewBoard] = useState(false);
    const [addTo, setAddTo] = useState<{ id: string; title: string; frames: number } | null>(null);
    const [editLinks, setEditLinks] = useState<{ pagina: string; aplicaciones: string } | null>(null);
    const [savingLinks, setSavingLinks] = useState(false);
    const saveLinks = async () => {
        if (!editLinks) return;
        setSavingLinks(true);
        try { setCampaign(await updateCampaign(campaignId, { links: { pagina: editLinks.pagina.trim(), aplicaciones: editLinks.aplicaciones.trim() } })); setEditLinks(null); }
        catch (e) { setError((e as Error).message); }
        setSavingLinks(false);
    };

    const load = useCallback(async () => {
        try {
            const c = await getCampaign(campaignId);
            setCampaign(c);
            const [m, d] = await Promise.all([listMesas(campaignId), listDeliveries(c.brandId)]);
            setMesas(m);
            setDeliveries(d.filter((x) => x.campaignId === campaignId));
        } catch (e) { setError((e as Error).message); }
        setLoaded(true);
    }, [campaignId]);
    useEffect(() => { load(); }, [load]);

    const add = async (kind: "elemento" | "escena") => {
        const name = await ask({
            title: kind === "elemento" ? "Nueva mesa · casting, props o locación" : "Nueva mesa · una escena del video",
            input: "Nombre", placeholder: kind === "elemento" ? "Casting, Props, Locación…" : "Escena 2, Saco verde…", confirm: "Crear",
        });
        if (typeof name !== "string") return;
        try { const m = await createMesa(campaignId, name, kind); navigate(`/dashboard/mesas/${m.id}`); }
        catch (e) { setError((e as Error).message); }
    };

    const empty = mesas.length === 0 && deliveries.length === 0;
    const storyboards = deliveries.filter((d) => d.kind === "storyboard");
    const others = deliveries.filter((d) => d.kind !== "storyboard");

    return (
        <div className="h-full overflow-y-auto">
            {dialog}
            {editLinks && (
                <aside className="fixed top-0 right-0 z-40 h-full w-full sm:w-[420px] bg-[var(--color-canvas)] border-l border-edge shadow-[-12px_0_32px_rgba(0,0,0,0.08)] flex flex-col">
                    <div className="h-12 shrink-0 px-4 flex items-center justify-between border-b border-edge">
                        <p className="text-[14px] text-fg">Links de la campaña</p>
                        <button onClick={() => setEditLinks(null)} aria-label="Cerrar" className="h-7 w-7 flex items-center justify-center text-fg-muted hover:text-fg cursor-pointer"><X size={15} /></button>
                    </div>
                    <div className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-4">
                        <p className="text-[12px] text-fg-muted leading-relaxed">Son siempre los mismos dos. Una versión nueva se publica encima, en el mismo link.</p>
                        <label className="flex flex-col gap-1.5 text-[12px] text-fg-muted">Página de la campaña
                            <input value={editLinks.pagina} onChange={(e) => setEditLinks({ ...editLinks, pagina: e.target.value })} placeholder="https://claude.ai/artifact/…"
                                className="h-9 px-3 rounded-[var(--radius-sm)] border border-edge bg-surface-1 text-[13px] text-fg outline-none focus:border-fg" />
                            <span className="text-[11px] text-fg-faint">La idea, el calendario y las piezas. Cuelga de Estrategia Creativa.</span>
                        </label>
                        <label className="flex flex-col gap-1.5 text-[12px] text-fg-muted">Aplicaciones de esta campaña
                            <input value={editLinks.aplicaciones} onChange={(e) => setEditLinks({ ...editLinks, aplicaciones: e.target.value })} placeholder="https://claude.ai/artifact/…"
                                className="h-9 px-3 rounded-[var(--radius-sm)] border border-edge bg-surface-1 text-[13px] text-fg outline-none focus:border-fg" />
                            <span className="text-[11px] text-fg-faint">La página de la campaña dentro del canvas de Aplicaciones de la marca.</span>
                        </label>
                    </div>
                    <div className="shrink-0 px-4 py-3 border-t border-edge">
                        <button onClick={saveLinks} disabled={savingLinks} className="w-full h-9 rounded-[var(--radius-sm)] bg-fg text-[var(--color-canvas)] text-[13px] cursor-pointer disabled:opacity-40">{savingLinks ? "Guardando…" : "Guardar"}</button>
                    </div>
                </aside>
            )}
            {(newBoard || addTo) && campaign && <NuevoStoryboardPanel key={addTo?.id ?? "nuevo"} brandId={campaign.brandId} campaignId={campaignId} campaignName={campaign.name}
                existing={addTo ?? undefined} onClose={() => { setNewBoard(false); setAddTo(null); }} onCreated={(id) => navigate(`/dashboard/entregas?id=${id}`)} />}
            <div className="max-w-[1500px] mx-auto px-5 md:px-7 py-6">
                <div className="flex items-end justify-between gap-4">
                    <div className="min-w-0">
                        <Link to="/dashboard/campanas" className={`${mono} text-fg-muted no-underline hover:text-fg inline-flex items-center gap-1`}><ArrowLeft size={11} /> Campañas</Link>
                        <h1 className="text-[28px] text-fg mt-1 truncate">{campaign?.name ?? "…"}</h1>
                        {campaign?.brief && campaign.brief.trim() !== campaign.name.trim() && <p className="text-[13px] text-fg-muted mt-1 line-clamp-1 max-w-[720px]">{campaign.brief}</p>}
                    </div>
                    <Link to={`/dashboard/campaigns/${campaignId}`} className="shrink-0 h-8 px-3 flex items-center rounded-[var(--radius-sm)] border border-edge text-[12px] text-fg hover:border-fg no-underline">Brief y piezas</Link>
                </div>
                {/* Los dos links fijos de la campaña: dónde se pensó y dónde se define cómo se ve. */}
                {campaign && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                        <span className={`${mono} text-fg-faint mr-1`}>Links</span>
                        {campaign.links?.pagina && <a href={campaign.links.pagina} target="_blank" rel="noopener noreferrer" className="h-7 px-2.5 flex items-center rounded-[var(--radius-sm)] border border-edge bg-surface-1 text-[12px] text-fg hover:border-fg no-underline">Página de la campaña ↗</a>}
                        {campaign.links?.aplicaciones && <a href={campaign.links.aplicaciones} target="_blank" rel="noopener noreferrer" className="h-7 px-2.5 flex items-center rounded-[var(--radius-sm)] border border-edge bg-surface-1 text-[12px] text-fg hover:border-fg no-underline">Aplicaciones ↗</a>}
                        <button onClick={() => setEditLinks({ pagina: campaign.links?.pagina ?? "", aplicaciones: campaign.links?.aplicaciones ?? "" })}
                            className="h-7 px-2 text-[12px] text-fg-muted hover:text-fg underline underline-offset-2 cursor-pointer">
                            {campaign.links?.pagina || campaign.links?.aplicaciones ? "Editar" : "+ Sumar la página de la campaña y sus Aplicaciones"}
                        </button>
                    </div>
                )}
                {error && <p className="mt-4 text-[12px] text-[var(--color-error)] flex items-center gap-2">{error} <button onClick={() => setError(null)} className="cursor-pointer"><X size={12} /></button></p>}

                {/* ── Campaña recién creada: en vez de tres títulos en cero, los tres pasos y por dónde empezar ── */}
                {loaded && empty && (
                    <div className="mt-8">
                        <p className="text-[15px] text-fg-muted max-w-[640px] leading-relaxed">Esta campaña todavía está vacía. Acá se trabaja en tres pasos; se empieza por el primero.</p>
                        <div className="mt-5 grid gap-4 md:grid-cols-3">
                            <div className="rounded-[var(--radius-xl)] border border-fg bg-surface-1 p-5 flex flex-col gap-3 min-h-[240px]">
                                <p className={`${mono} text-fg-muted`}>1 · Mesas</p>
                                <p className="text-[18px] text-fg leading-snug">Generar las imágenes</p>
                                <p className="text-[13px] text-fg-muted leading-relaxed">Una mesa por tema: ahí se piden imágenes, una tanda atrás de otra, y todo el equipo ve las de todos.</p>
                                <div className="mt-auto flex flex-col gap-2">
                                    <button onClick={() => add("elemento")} className="h-9 px-3 flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-fg text-[var(--color-canvas)] text-[13px] cursor-pointer"><Plus size={13} /> Mesa de casting, props o locación</button>
                                    <button onClick={() => add("escena")} className="h-9 px-3 flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-edge text-[13px] text-fg hover:border-fg cursor-pointer"><Plus size={13} /> Mesa de una escena del video</button>
                                </div>
                            </div>
                            <div className="rounded-[var(--radius-xl)] bg-[#131416] border border-[#2a2c30] p-5 flex flex-col gap-3 min-h-[240px]">
                                <p className={`${mono} text-[#a4a8ad]`}>2 · Storyboard</p>
                                <p className="text-[18px] text-[#f3f4f3] leading-snug flex items-center gap-2"><Clapperboard size={15} className="text-[#9dbccd]" /> Ordenar los cuadros</p>
                                <p className="text-[13px] text-[#a4a8ad] leading-relaxed">Los cuadros del video, numerados. A cada cuadro se le manda la mejor imagen de una mesa.</p>
                                <div className="mt-auto flex flex-col gap-2">
                                    <button onClick={() => setNewBoard(true)} className="h-9 px-3 flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[#f3f4f3] text-[#131416] text-[13px] cursor-pointer"><Plus size={13} /> Nuevo storyboard</button>
                                    <p className="text-[12px] text-[#a4a8ad]">O pedíselo a Claude: «subí estos cuadros como storyboard de esta campaña».</p>
                                </div>
                            </div>
                            <div className="rounded-[var(--radius-xl)] border border-edge bg-surface-1 p-5 flex flex-col gap-3 min-h-[240px]">
                                <p className={`${mono} text-fg-muted`}>3 · Entregas</p>
                                <p className="text-[18px] text-fg leading-snug">Mandarle al cliente</p>
                                <p className="text-[13px] text-fg-muted leading-relaxed">Lo terminado va al cliente, que aprueba o pide cambios. Cada vuelta queda guardada.</p>
                                <Link to="/dashboard/entregas" className="mt-auto text-[12px] text-fg underline underline-offset-2">Ir a Entregas</Link>
                            </div>
                        </div>
                    </div>
                )}

                {loaded && !empty && (<>
                {/* ── Mesas ── */}
                <h2 className="mt-8 mb-3 flex items-baseline gap-2 text-[20px] text-fg">Mesas <span className={`${mono} text-fg-faint`}>{mesas.length}</span></h2>
                <div className="grid gap-4 grid-cols-[repeat(auto-fill,minmax(260px,1fr))]">
                    {mesas.map((m) => (
                        <Link key={m.id} to={`/dashboard/mesas/${m.id}`}
                            className="block rounded-[var(--radius-xl)] overflow-hidden border border-edge bg-surface-1 no-underline hover:border-fg hover:-translate-y-0.5 transition-all">
                            <Collage urls={m.covers} />
                            <div className="px-3.5 pt-3 pb-3.5">
                                <p className="text-[15px] font-medium text-fg truncate">{m.name}</p>
                                <p className="mt-1 flex items-center gap-1.5 text-[12px] text-fg-muted">
                                    <span>{m.kind}</span>
                                    {m.authors.length > 0 && <span className="truncate">· {m.authors.map(who).join(", ")}</span>}
                                    <span className={`${mono} ml-auto text-fg-faint whitespace-nowrap`}>{m.items} · {when(m.updatedAt)}</span>
                                </p>
                            </div>
                        </Link>
                    ))}
                    <div className="rounded-[var(--radius-xl)] border border-dashed border-[var(--color-edge-strong)] p-5 flex flex-col justify-center gap-3 min-h-[220px]">
                        <p className="text-[13px] text-fg-muted leading-relaxed">Sumar otra mesa. Una por tema; todos trabajan en la misma.</p>
                        <div className="flex flex-wrap gap-2">
                            <button onClick={() => add("elemento")} className="h-8 px-3 flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-edge bg-surface-1 text-[12px] text-fg hover:border-fg cursor-pointer"><Plus size={12} /> Casting, props o locación</button>
                            <button onClick={() => add("escena")} className="h-8 px-3 flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-edge bg-surface-1 text-[12px] text-fg hover:border-fg cursor-pointer"><Plus size={12} /> Una escena del video</button>
                        </div>
                    </div>
                </div>

                {/* ── Storyboard: en negro, es otra cosa ── */}
                <h2 className="mt-9 mb-3 flex items-center gap-2 text-[20px] text-fg">Storyboard <span className={`${mono} text-fg-faint`}>{storyboards.length}</span>
                    <button onClick={() => setNewBoard(true)} className="ml-2 h-8 px-3 flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-edge bg-surface-1 text-[12px] text-fg hover:border-fg cursor-pointer"><Plus size={12} /> {storyboards.length ? "Otro storyboard (otro video)" : "Nuevo storyboard"}</button></h2>
                {storyboards.length === 0 ? (
                    <p className="text-[12px] text-fg-faint max-w-[560px] leading-relaxed">Todavía no hay. Subí los cuadros con «Nuevo storyboard», o pedíselo a Claude: «subí estos cuadros como storyboard de esta campaña».</p>
                ) : (
                    <div className="grid gap-4 grid-cols-[repeat(auto-fill,minmax(260px,1fr))]">
                        {storyboards.map((d) => (
                            <div key={d.id} className="flex flex-col gap-2">
                            <Link to={`/dashboard/entregas?id=${d.id}`}
                                className="block rounded-[var(--radius-xl)] overflow-hidden border border-[#131416] bg-[#131416] no-underline hover:-translate-y-0.5 transition-transform">
                                <Collage urls={d.cover ? [d.cover] : []} dark />
                                <div className="px-3.5 pt-3 pb-3.5">
                                    <p className="text-[15px] font-medium text-[#f3f4f3] truncate flex items-center gap-1.5"><Clapperboard size={13} className="text-[#9dbccd] shrink-0" /> {d.title}</p>
                                    <p className="mt-1 flex items-center gap-1.5 text-[12px] text-[#a4a8ad]">
                                        <span>{STATE[d.status] ?? d.status}</span>
                                        <span className={`${mono} ml-auto whitespace-nowrap`}>{d.items} {d.items === 1 ? "cuadro" : "cuadros"} · ronda {d.round}</span>
                                    </p>
                                </div>
                            </Link>
                            <button onClick={() => setAddTo({ id: d.id, title: d.title, frames: d.items })}
                                className="self-start h-8 px-3 flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-edge bg-surface-1 text-[12px] text-fg hover:border-fg cursor-pointer"><Plus size={12} /> Sumar cuadros a este</button>
                            </div>
                        ))}
                    </div>
                )}

                {/* ── Entregas ── */}
                <h2 className="mt-9 mb-3 flex items-baseline gap-2 text-[20px] text-fg">Entregas al cliente <span className={`${mono} text-fg-faint`}>{others.length}</span></h2>
                {others.length === 0 ? (
                    <p className="text-[12px] text-fg-faint">Todavía no hay entregas en esta campaña.</p>
                ) : (
                    <div className="grid gap-4 grid-cols-[repeat(auto-fill,minmax(260px,1fr))]">
                        {others.map((d) => (
                            <Link key={d.id} to={`/dashboard/entregas?id=${d.id}`}
                                className="block rounded-[var(--radius-xl)] overflow-hidden border border-edge bg-surface-1 no-underline hover:border-fg hover:-translate-y-0.5 transition-all">
                                <Collage urls={d.cover ? [d.cover] : []} />
                                <div className="px-3.5 pt-3 pb-3.5">
                                    <p className="text-[15px] font-medium text-fg truncate">{d.title}</p>
                                    <p className="mt-1 flex items-center gap-1.5 text-[12px] text-fg-muted">
                                        <span>{d.visibility === "interna" ? "interna" : STATE[d.status] ?? d.status}</span>
                                        <span className={`${mono} ml-auto text-fg-faint whitespace-nowrap`}>ronda {d.round}{d.openComments ? ` · ${d.openComments} ${d.openComments === 1 ? "comentario" : "comentarios"}` : ""}</span>
                                    </p>
                                </div>
                            </Link>
                        ))}
                    </div>
                )}
                </>)}
            </div>
        </div>
    );
}
