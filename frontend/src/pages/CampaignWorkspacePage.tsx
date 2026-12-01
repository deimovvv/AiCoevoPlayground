import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ArrowLeft, Clapperboard, Plus, X } from "lucide-react";
import { useConfirm } from "../lib/useConfirm";
import {
    backendUrl, createMesa, getCampaign, listDeliveries, listMesas,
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
    const [dialog, ask] = useConfirm();

    const load = useCallback(async () => {
        try {
            const c = await getCampaign(campaignId);
            setCampaign(c);
            const [m, d] = await Promise.all([listMesas(campaignId), listDeliveries(c.brandId)]);
            setMesas(m);
            setDeliveries(d.filter((x) => x.campaignId === campaignId));
        } catch (e) { setError((e as Error).message); }
    }, [campaignId]);
    useEffect(() => { load(); }, [load]);

    const add = async (kind: "elemento" | "escena") => {
        const name = await ask({
            title: kind === "elemento" ? "Nueva mesa · elemento" : "Nueva mesa · escena",
            input: "Nombre", placeholder: kind === "elemento" ? "Casting, Props, Locación…" : "Escena 2, Saco verde…", confirm: "Crear",
        });
        if (typeof name !== "string") return;
        try { const m = await createMesa(campaignId, name, kind); navigate(`/dashboard/mesas/${m.id}`); }
        catch (e) { setError((e as Error).message); }
    };

    const storyboards = deliveries.filter((d) => d.kind === "storyboard");
    const others = deliveries.filter((d) => d.kind !== "storyboard");

    return (
        <div className="h-full overflow-y-auto">
            {dialog}
            <div className="max-w-[1500px] mx-auto px-5 md:px-7 py-6">
                <div className="flex items-end justify-between gap-4">
                    <div className="min-w-0">
                        <Link to="/dashboard/campanas" className={`${mono} text-fg-muted no-underline hover:text-fg inline-flex items-center gap-1`}><ArrowLeft size={11} /> Campañas</Link>
                        <h1 className="text-[28px] text-fg mt-1 truncate">{campaign?.name ?? "…"}</h1>
                        {campaign?.brief && <p className="text-[13px] text-fg-muted mt-1 line-clamp-1 max-w-[720px]">{campaign.brief}</p>}
                    </div>
                    <Link to={`/dashboard/campaigns/${campaignId}`} className="shrink-0 h-8 px-3 flex items-center rounded-[var(--radius-sm)] border border-edge text-[12px] text-fg hover:border-fg no-underline">Brief y piezas</Link>
                </div>
                {error && <p className="mt-4 text-[12px] text-[var(--color-error)] flex items-center gap-2">{error} <button onClick={() => setError(null)} className="cursor-pointer"><X size={12} /></button></p>}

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
                        <p className="text-[13px] text-fg-muted leading-relaxed">Una mesa por tema. Todos trabajan en la misma; cada tanda dice quién la hizo.</p>
                        <div className="flex flex-wrap gap-2">
                            <button onClick={() => add("elemento")} className="h-8 px-3 flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-edge bg-surface-1 text-[12px] text-fg hover:border-fg cursor-pointer"><Plus size={12} /> Elemento</button>
                            <button onClick={() => add("escena")} className="h-8 px-3 flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-edge bg-surface-1 text-[12px] text-fg hover:border-fg cursor-pointer"><Plus size={12} /> Escena</button>
                        </div>
                        <p className="text-[11px] text-fg-faint">Elemento: casting, props, locación. Escena: un tramo del video.</p>
                    </div>
                </div>

                {/* ── Storyboard: en negro, es otra cosa ── */}
                <h2 className="mt-9 mb-3 flex items-baseline gap-2 text-[20px] text-fg">Storyboard <span className={`${mono} text-fg-faint`}>{storyboards.length}</span></h2>
                {storyboards.length === 0 ? (
                    <p className="text-[12px] text-fg-faint max-w-[560px] leading-relaxed">Todavía no hay. Se sube desde Entregas o pidiéndole a Claude: «subí estos cuadros como storyboard de esta campaña».</p>
                ) : (
                    <div className="grid gap-4 grid-cols-[repeat(auto-fill,minmax(260px,1fr))]">
                        {storyboards.map((d) => (
                            <Link key={d.id} to={`/dashboard/entregas?id=${d.id}`}
                                className="block rounded-[var(--radius-xl)] overflow-hidden border border-[#131416] bg-[#131416] no-underline hover:-translate-y-0.5 transition-transform">
                                <Collage urls={d.cover ? [d.cover] : []} dark />
                                <div className="px-3.5 pt-3 pb-3.5">
                                    <p className="text-[15px] font-medium text-[#f3f4f3] truncate flex items-center gap-1.5"><Clapperboard size={13} className="text-[#9dbccd] shrink-0" /> {d.title}</p>
                                    <p className="mt-1 flex items-center gap-1.5 text-[12px] text-[#a4a8ad]">
                                        <span>{STATE[d.status] ?? d.status}</span>
                                        <span className={`${mono} ml-auto whitespace-nowrap`}>{d.items} cuadros · ronda {d.round}</span>
                                    </p>
                                </div>
                            </Link>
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
            </div>
        </div>
    );
}
