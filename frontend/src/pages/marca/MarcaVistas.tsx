import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { backendUrl, listCampaigns, listDeliveries, type Brand, type Campaign, type DeliverySummary } from "../../lib/api";
import type { BlockKey } from "../../components/workspace/BrandBlockEditor";

/**
 * El tablero de la marca: lo que abre «Marca» para el equipo (2026-12-01, lo eligió Gonzalo entre dos
 * versiones). A la izquierda la memoria resumida; a la derecha qué está pasando (entregas, campañas).
 * La ficha completa sigue en `MarcaPage` (`?vista=ficha`). No importa nada de `MarcaPage` (evita un ciclo).
 */

export interface VistaProps {
    b: Brand;
    oneLine: string;
    logo?: string;
    colors: { hex: string; name: string }[];
    fontNames: string[];
    material: { key: BlockKey; title: string; urls: string[]; empty: string; faces?: boolean }[];
    pending: { label: string; actions: { label: string; run: () => void }[] }[];
    edit: (k: BlockKey) => void;
    brandFont?: string;
}

const mono = "font-mono text-[10px] uppercase tracking-[0.09em]";
const clip = (t: string, max: number) => {
    const s = t.replace(/\s+/g, " ").trim();
    if (s.length <= max) return s;
    const cut = s.slice(0, max);
    return cut.slice(0, cut.lastIndexOf(" ")).replace(/[,;:.\s]+$/, "") + "…";
};

function Identity({ colors, fontNames }: Pick<VistaProps, "colors" | "fontNames">) {
    return (
        <span className="inline-flex flex-wrap items-center gap-2 text-[12px] text-fg-muted whitespace-nowrap">
            {colors.slice(0, 6).map((c) => <span key={c.hex + c.name} title={`${c.name} ${c.hex}`} style={{ background: c.hex }} className="h-3.5 w-3.5 rounded-full border border-edge" />)}
            <span>{fontNames.length ? fontNames.join(" / ") : "sin letras"}</span>
        </span>
    );
}

function Pending({ pending }: Pick<VistaProps, "pending">) {
    return (
        <span className="inline-flex flex-wrap items-center gap-1.5">
            <span className="text-[13px] text-fg-muted mr-1">Falta cargar:</span>
            {pending.map((t) => (
                <button key={t.label} onClick={t.actions[0]?.run} disabled={!t.actions.length}
                    className="h-7 px-2.5 rounded-[var(--radius-sm)] border border-edge text-[12.5px] text-fg hover:border-fg cursor-pointer disabled:cursor-default disabled:text-fg-muted">
                    {t.label}
                </button>
            ))}
        </span>
    );
}

// ─────────────────────────────── B · Tablero ───────────────────────────────
// Reglas de pantalla (2026-12-05, Gonzalo): cada bloque con su título y una línea arriba; nada en cero ni
// vacío repetido (un solo aviso con la acción); arriba, lo que hay que hacer; textos cortos.

const STATE: Record<string, string> = { aprobada: "aprobada", cambios: "con cambios", en_revision: "en revisión" };
const CAMP: Record<string, string> = { draft: "borrador", generating: "generando", review: "en revisión", approved: "aprobada" };

/** Título de bloque: etiqueta, cantidad (si hay) y una acción a la derecha, con la línea arriba que separa. */
function Block({ title, count, action, children, first }: { title: string; count?: number; action?: ReactNode; children: ReactNode; first?: boolean }) {
    return (
        <section className={first ? "" : "pt-5 border-t border-edge"}>
            <div className="mb-3 flex items-baseline gap-2">
                <h2 className={`${mono} text-fg-muted`}>{title}</h2>
                {!!count && <span className="font-mono text-[10px] text-fg-faint">{count}</span>}
                {action && <span className="ml-auto">{action}</span>}
            </div>
            {children}
        </section>
    );
}

const small = "text-[12px] text-fg-muted hover:text-fg cursor-pointer no-underline";
// «ALGÜNA · Informe» → «Informe»: la marca ya está arriba.
const shortTitle = (t: string, brand: string) => t.replace(new RegExp(`^${brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}( y [^·]+)?\\s*·\\s*`, "i"), "");

export function MarcaTablero({ b, oneLine, logo, colors, fontNames, material, pending, edit, brandFont }: VistaProps) {
    const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
    const [deliveries, setDeliveries] = useState<DeliverySummary[] | null>(null);
    useEffect(() => {
        let on = true;
        setCampaigns(null); setDeliveries(null);
        listCampaigns(b.id).then((c) => on && setCampaigns(c)).catch(() => on && setCampaigns([]));
        listDeliveries(b.id).then((d) => on && setDeliveries(d)).catch(() => on && setDeliveries([]));
        return () => { on = false; };
    }, [b.id]);

    const loaded = campaigns !== null && deliveries !== null;
    const ds = deliveries || [];
    const camps = campaigns || [];
    const waiting = ds.filter((d) => d.visibility === "cliente" && d.status === "en_revision").length;
    const changes = ds.filter((d) => d.status === "cambios").length;
    const internal = ds.filter((d) => d.visibility === "interna" && d.status !== "aprobada").length;
    // Sólo lo que no está en cero: cuatro ceros no dicen nada.
    const stats = [
        { n: changes, label: "con cambios pedidos", hot: true },
        { n: waiting, label: "esperan al cliente" },
        { n: internal, label: "sin mandar" },
        { n: ds.filter((d) => d.status === "aprobada").length, label: ds.filter((d) => d.status === "aprobada").length === 1 ? "aprobada" : "aprobadas" },
    ].filter((s) => s.n > 0);
    const links = (b.workLinks || []).filter((l) => l.kind !== "design-system");
    const tone = (b.dna?.tone || []).slice(0, 5).map((t) => t.toLowerCase());
    const newCampaign = <Link to="/dashboard/campaigns/new" className={small}>+ Nueva campaña</Link>;

    return (
        <div className="md:h-full md:grid md:grid-cols-[300px_minmax(0,1fr)]">
            {/* La memoria, resumida: lo que Claude lee antes de producir. */}
            <aside className="flex flex-col gap-5 p-6 border-b md:border-b-0 md:border-r border-edge md:min-h-0 md:overflow-y-auto">
                <div>
                    {logo && <img src={backendUrl(logo)} alt="" className="h-9 w-auto max-w-[140px] object-contain p-1 mb-3 rounded-[3px] bg-[#f4f3f0]" />}
                    <h1 className="text-[30px] leading-none tracking-[-0.03em] text-fg" style={{ fontFamily: brandFont }}>{b.name}</h1>
                    <button onClick={() => edit("quien")} className="mt-3 block text-left text-[13.5px] leading-snug text-fg-muted cursor-pointer hover:text-fg">
                        {oneLine ? clip(oneLine, 140) : "Sin descripción. Tocá para escribirla."}
                    </button>
                    {!!tone.length && <p className="mt-2 text-[12px] text-fg-faint">{tone.join(" · ")}</p>}
                </div>

                <Block title="Links" action={<button onClick={() => edit("archivos")} className={small}>{links.length ? "Editar" : "+ Sumar"}</button>}>
                    <div className="flex flex-col gap-1.5">
                        {b.designSystemUrl && <a href={b.designSystemUrl} target="_blank" rel="noreferrer" className="text-[13px] text-fg no-underline hover:underline truncate">Design system ↗</a>}
                        {links.map((l) => (
                            <a key={l.id || l.url} href={l.url} target="_blank" rel="noreferrer" title={l.title} className="text-[13px] text-fg no-underline hover:underline truncate">{shortTitle(l.title, b.name)} ↗</a>
                        ))}
                        {!links.length && !b.designSystemUrl && <p className="text-[12px] text-fg-faint">Informe, Estrategia Creativa y Aplicaciones.</p>}
                    </div>
                </Block>

                <Block title="Material">
                    <div className="flex flex-col">
                        {material.map((m) => (
                            <button key={m.title} onClick={() => edit(m.key)} className="flex items-center gap-3 h-10 text-left cursor-pointer hover:text-fg group">
                                <span className="flex-1 text-[13px] text-fg">{m.title}</span>
                                {m.urls.length ? (
                                    <span className="flex items-center gap-2">
                                        <span className="flex -space-x-2">
                                            {m.urls.slice(0, 3).map((u) => <img key={u} src={backendUrl(u)} alt="" loading="lazy" className={`h-7 w-7 rounded-[3px] object-cover border border-[var(--color-canvas)] ${m.faces ? "object-top" : ""}`} />)}
                                        </span>
                                        <span className="w-5 text-right font-mono text-[11px] text-fg-muted">{m.urls.length}</span>
                                    </span>
                                ) : <span className="text-[12px] text-fg-faint group-hover:text-fg">+ sumar</span>}
                            </button>
                        ))}
                    </div>
                </Block>

                <Block title="Identidad" action={<button onClick={() => edit("identidad")} className={small}>Editar</button>}>
                    <Identity colors={colors} fontNames={fontNames} />
                </Block>
            </aside>

            {/* Qué está pasando con la marca: primero lo que hay que hacer. */}
            <div className="p-5 md:p-7 md:min-h-0 md:overflow-y-auto">
                <div className="max-w-[1100px] flex flex-col gap-7">
                    {(pending.length > 0 || changes > 0) && (
                        <Block title="Para hacer" first>
                            <div className="flex flex-col gap-2">
                                {changes > 0 && (
                                    <Link to="/dashboard/entregas" className="text-[14px] text-[var(--color-brand)] no-underline hover:underline">
                                        {changes} {changes === 1 ? "entrega con cambios pedidos" : "entregas con cambios pedidos"} →
                                    </Link>
                                )}
                                {pending.length > 0 && <Pending pending={pending} />}
                            </div>
                        </Block>
                    )}

                    {!loaded && <p className="text-[13px] text-fg-faint">Cargando…</p>}

                    {/* Sin campañas ni entregas: un solo aviso, con la acción. */}
                    {loaded && !camps.length && !ds.length && (
                        <Block title="Campañas" first={!pending.length}>
                            <div className="py-8 flex flex-col items-start gap-3">
                                <p className="text-[15px] text-fg">{b.name} todavía no tiene campañas.</p>
                                <p className="text-[13px] text-fg-muted max-w-[52ch]">Las piezas arrancan en una campaña: ahí se suben las referencias, se arman las mesas y salen las entregas.</p>
                                <Link to="/dashboard/campaigns/new" className="mt-1 h-9 px-4 inline-flex items-center rounded-[var(--radius-md)] border border-fg text-[13px] text-fg no-underline hover:bg-[var(--color-surface-2)]">+ Nueva campaña</Link>
                            </div>
                        </Block>
                    )}

                    {loaded && camps.length > 0 && (
                        <Block title="Campañas" count={camps.length} action={newCampaign}>
                            <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(240px,1fr))]">
                                {camps.slice(0, 6).map((c) => {
                                    const own = ds.filter((d) => d.campaignId === c.id);
                                    const cover = own.find((d) => d.cover)?.cover;
                                    return (
                                        <Link key={c.id} to={`/dashboard/campaigns/${c.id}/mesas`}
                                            className="flex gap-3 p-3 rounded-[var(--radius-md)] border border-edge bg-[var(--color-surface-1)] no-underline hover:border-fg transition-colors">
                                            {cover ? <img src={backendUrl(cover)} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded-[3px] object-cover" />
                                                : <span className="h-14 w-14 shrink-0 rounded-[3px] bg-[var(--color-surface-2)]" />}
                                            <span className="min-w-0 flex flex-col justify-center">
                                                <span className="text-[14px] font-medium text-fg truncate">{c.name}</span>
                                                <span className="mt-0.5 text-[12px] text-fg-muted">{CAMP[c.status] ?? c.status}{own.length ? ` · ${own.length} ${own.length === 1 ? "entrega" : "entregas"}` : ""}</span>
                                            </span>
                                        </Link>
                                    );
                                })}
                            </div>
                            {camps.length > 6 && <Link to="/dashboard/campaigns" className={`mt-3 inline-block ${small}`}>Ver las {camps.length}</Link>}
                        </Block>
                    )}

                    {loaded && ds.length > 0 && (
                        <Block title="Últimas entregas" count={ds.length} action={<Link to="/dashboard/entregas" className={small}>Ver todas</Link>}>
                            {stats.length > 0 && (
                                <p className="-mt-1 mb-3 text-[13px] text-fg-muted">
                                    {stats.map((s, i) => <span key={s.label}>{i > 0 && " · "}<span className={s.hot ? "text-[var(--color-brand)]" : "text-fg"}>{s.n}</span> {s.label}</span>)}
                                </p>
                            )}
                            <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(180px,1fr))]">
                                {ds.slice(0, 8).map((d) => (
                                    <Link key={d.id} to={`/dashboard/entregas?id=${d.id}`}
                                        className="block rounded-[var(--radius-md)] overflow-hidden border border-edge bg-[var(--color-surface-1)] no-underline hover:border-fg transition-colors">
                                        {d.cover ? <img src={backendUrl(d.cover)} alt="" loading="lazy" className="w-full aspect-[4/3] object-cover" />
                                            : <span className="block w-full aspect-[4/3] bg-[var(--color-surface-2)]" />}
                                        <span className="block px-3 py-2.5">
                                            <span className="block text-[13px] text-fg truncate">{d.title}</span>
                                            <span className={`block mt-0.5 text-[11.5px] ${d.status === "cambios" ? "text-[var(--color-brand)]" : "text-fg-muted"}`}>
                                                {d.visibility === "interna" && d.status !== "aprobada" ? "interna" : STATE[d.status] ?? d.status}{d.openComments ? ` · ${d.openComments} ${d.openComments === 1 ? "comentario" : "comentarios"}` : ""}
                                            </span>
                                        </span>
                                    </Link>
                                ))}
                            </div>
                        </Block>
                    )}

                    {b.strategy?.claim && (
                        <Block title="Estrategia">
                            <p className="text-[20px] leading-tight tracking-[-0.02em] text-fg max-w-[60ch]">{b.strategy.claim}{b.strategy.hashtag && <span className="text-fg-muted"> {b.strategy.hashtag}</span>}</p>
                            {b.strategy.enemy && <p className="mt-2 text-[13px] text-fg-muted max-w-[70ch]">Contra: {clip(b.strategy.enemy, 160)}</p>}
                        </Block>
                    )}

                    {!!b.learnedRules?.length && (
                        <Block title="Lo que ya aprendimos" count={b.learnedRules.length}>
                            <ul className="flex flex-col gap-1.5 max-w-[70ch]">
                                {b.learnedRules.slice(0, 5).map((r, i) => <li key={i} className="text-[13px] text-fg leading-snug">— {r.text}</li>)}
                            </ul>
                        </Block>
                    )}
                </div>
            </div>
        </div>
    );
}
