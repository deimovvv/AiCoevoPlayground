import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { backendUrl, createTablero, listCampaigns, listDeliveries, listTableros, type Brand, type Campaign, type DeliverySummary, type TableroSummary } from "../../lib/api";
import { useConfirm } from "../../lib/useConfirm";
import type { BlockKey } from "../../components/workspace/BrandBlockEditor";
import { Bloque, accionChica } from "../../components/workspace/Bloque";

/**
 * El tablero de la marca: lo que abre «Marca» para el equipo (2026-12-01, lo eligió Gonzalo entre dos
 * versiones). A la izquierda la identidad; en el centro, la casa de la marca: para hacer, documentos,
 * campañas y entregas (2026-12-21, change `tableros` paso 1: el centro no queda vacío sin campañas).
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

const small = accionChica;
// «ALGÜNA · Informe» → «Informe»: la marca ya está arriba.
const shortTitle = (t: string, brand: string) => t.replace(new RegExp(`^${brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}( y [^·]+)?\\s*·\\s*`, "i"), "");

export function MarcaTablero({ b, oneLine, logo, colors, fontNames, material, pending, edit, brandFont }: VistaProps) {
    const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
    const [deliveries, setDeliveries] = useState<DeliverySummary[] | null>(null);
    const [tableros, setTableros] = useState<TableroSummary[]>([]);
    const navigate = useNavigate();
    const [dialog, ask] = useConfirm();
    useEffect(() => {
        let on = true;
        setCampaigns(null); setDeliveries(null); setTableros([]);
        listTableros(b.id).then((t) => on && setTableros(t)).catch(() => {});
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
    const docs = [
        ...(b.designSystemUrl ? [{ url: b.designSystemUrl, title: "Design system", label: "Design system", client: false }] : []),
        ...links.map((l) => ({ url: l.url, title: l.title, label: shortTitle(l.title, b.name), client: l.client })),
    ];
    const tone = (b.dna?.tone || []).slice(0, 5).map((t) => t.toLowerCase());
    const newTablero = async () => {
        const name = await ask({ title: "Nuevo tablero", input: "Nombre", placeholder: "Láminas de algas" });
        if (typeof name === "string") navigate(`/dashboard/tableros/${(await createTablero(b.id, name)).id}`);
    };
    const newCampaign = <Link to="/dashboard/campaigns/new" className={small}>+ Nueva campaña</Link>;

    return (
        <div className="md:h-full md:grid md:grid-cols-[300px_minmax(0,1fr)]">
            {dialog}
            {/* La memoria, resumida: lo que Claude lee antes de producir. */}
            <aside className="flex flex-col gap-5 p-6 border-b md:border-b-0 md:border-r border-edge md:min-h-0 md:overflow-y-auto">
                <div>
                    {logo && <img src={backendUrl(logo)} alt="" className="h-9 w-auto max-w-[140px] object-contain p-1 mb-3 rounded-[3px] bg-[#f4f3f0]" />}
                    <h1 className="text-[30px] leading-none tracking-[-0.03em] text-fg" style={{ fontFamily: brandFont }}>{b.name}</h1>
                    <button onClick={() => edit("quien")} className="mt-3 block text-left text-[13.5px] leading-snug text-fg-muted cursor-pointer hover:text-fg">
                        {oneLine ? clip(oneLine, 140) : "Sin descripción. Tocá para escribirla."}
                    </button>
                    {!!tone.length && <p className="mt-2 text-[12px] text-fg-faint">{tone.join(" · ")}</p>}
                    <Link to="?vista=ficha" className="mt-3 inline-block text-[12.5px] text-fg no-underline hover:underline">Ver la marca completa →</Link>
                </div>

                <Bloque title="Material">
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
                </Bloque>

                <Bloque title="Identidad" action={<button onClick={() => edit("identidad")} className={small}>Editar</button>}>
                    <Identity colors={colors} fontNames={fontNames} />
                </Bloque>
            </aside>

            {/* Qué está pasando con la marca: primero lo que hay que hacer. */}
            <div className="p-5 md:p-7 md:min-h-0 md:overflow-y-auto">
                <div className="max-w-[1100px] flex flex-col gap-7">
                    {(pending.length > 0 || changes > 0) && (
                        <Bloque title="Para hacer" first>
                            <div className="flex flex-col gap-2">
                                {changes > 0 && (
                                    <Link to="/dashboard/entregas" className="text-[14px] text-[var(--color-brand)] no-underline hover:underline">
                                        {changes} {changes === 1 ? "entrega con cambios pedidos" : "entregas con cambios pedidos"} →
                                    </Link>
                                )}
                                {pending.length > 0 && <Pending pending={pending} />}
                            </div>
                        </Bloque>
                    )}

                    {/* Los documentos de la marca (artifacts de claude.ai): se escriben afuera, acá se abren. */}
                    <Bloque title="Documentos" count={docs.length || undefined} first={!(pending.length > 0 || changes > 0)}
                        action={<button onClick={() => edit("archivos")} className={small}>{docs.length ? "Editar" : "+ Sumar link"}</button>}>
                        {docs.length ? (
                            <div className="grid gap-x-6 grid-cols-[repeat(auto-fill,minmax(220px,1fr))]">
                                {docs.map((d) => (
                                    <a key={d.url} href={d.url} target="_blank" rel="noreferrer" title={d.title}
                                        className="flex items-baseline gap-2 py-2.5 border-b border-edge no-underline group">
                                        <span className="flex-1 min-w-0 text-[14px] text-fg truncate group-hover:underline">{d.label}</span>
                                        {d.client && <span className="text-[11.5px] text-fg-muted whitespace-nowrap">lo ve el cliente</span>}
                                        <span className="text-[12px] text-fg-muted">↗</span>
                                    </a>
                                ))}
                            </div>
                        ) : <p className="text-[13px] text-fg-muted">Informe, Estrategia Creativa y Aplicaciones: sus links van acá.</p>}
                    </Bloque>

                    {/* Referencias por tema, sin campaña (change `tableros`): cada uno ve los suyos y los compartidos. */}
                    <Bloque title="Tableros" count={tableros.length || undefined} action={<button onClick={newTablero} className={small}>+ Tablero</button>}>
                        {tableros.length ? (
                            <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(200px,1fr))]">
                                {tableros.map((t) => (
                                    <Link key={t.id} to={`/dashboard/tableros/${t.id}`}
                                        className="block rounded-[var(--radius-md)] overflow-hidden border border-edge bg-[var(--color-surface-1)] no-underline hover:border-fg transition-colors">
                                        <span className="grid grid-cols-2 gap-px aspect-[4/3] bg-[var(--color-surface-2)]">
                                            {[0, 1, 2, 3].map((n) => t.covers[n]
                                                ? <img key={n} src={backendUrl(t.covers[n])} alt="" loading="lazy" className="w-full h-full object-cover" />
                                                : <span key={n} className="bg-[var(--color-surface-2)]" />)}
                                        </span>
                                        <span className="block px-3 py-2.5">
                                            <span className="block text-[13px] text-fg truncate">{t.name}</span>
                                            <span className="block mt-0.5 text-[11.5px] text-fg-muted">
                                                {t.items} {t.items === 1 ? "imagen" : "imágenes"} · {t.brandId !== b.id ? "compartido" : t.shared.includes("equipo") ? "equipo" : t.mine ? "sólo vos" : `de ${t.owner.split("@")[0]}`}
                                            </span>
                                        </span>
                                    </Link>
                                ))}
                            </div>
                        ) : <p className="text-[13px] text-fg-muted">Referencias por tema, sin campaña y sin límite. Cada uno ve los suyos.</p>}
                    </Bloque>

                    {!loaded && <p className="text-[13px] text-fg-faint">Cargando…</p>}

                    {/* Sin campañas ni entregas: una línea con la acción, no un bloque vacío. */}
                    {loaded && !camps.length && !ds.length && (
                        <Bloque title="Campañas" action={newCampaign}>
                            <p className="text-[13px] text-fg-muted">Ninguna todavía. Las piezas arrancan en una campaña.</p>
                        </Bloque>
                    )}

                    {loaded && camps.length > 0 && (
                        <Bloque title="Campañas" count={camps.length} action={newCampaign}>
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
                        </Bloque>
                    )}

                    {loaded && ds.length > 0 && (
                        <Bloque title="Últimas entregas" count={ds.length} action={<Link to="/dashboard/entregas" className={small}>Ver todas</Link>}>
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
                        </Bloque>
                    )}

                    {b.strategy?.claim && (
                        <Bloque title="Estrategia">
                            <p className="text-[20px] leading-tight tracking-[-0.02em] text-fg max-w-[60ch]">{b.strategy.claim}{b.strategy.hashtag && <span className="text-fg-muted"> {b.strategy.hashtag}</span>}</p>
                            {b.strategy.enemy && <p className="mt-2 text-[13px] text-fg-muted max-w-[70ch]">Contra: {clip(b.strategy.enemy, 160)}</p>}
                        </Bloque>
                    )}

                    {!!b.learnedRules?.length && (
                        <Bloque title="Lo que ya aprendimos" count={b.learnedRules.length}>
                            <ul className="flex flex-col gap-1.5 max-w-[70ch]">
                                {b.learnedRules.slice(0, 5).map((r, i) => <li key={i} className="text-[13px] text-fg leading-snug">— {r.text}</li>)}
                            </ul>
                        </Bloque>
                    )}
                </div>
            </div>
        </div>
    );
}
