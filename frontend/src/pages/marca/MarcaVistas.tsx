import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { backendUrl, listCampaigns, listDeliveries, type Brand, type Campaign, type DeliverySummary } from "../../lib/api";
import type { BlockKey } from "../../components/workspace/BrandBlockEditor";

/**
 * Dos versiones de la pantalla de Marca, para elegir (2026-11-30, Gonzalo: «mucho texto en bloques y
 * todo para abajo; ¿para qué sirve?»). Se ven con `?vista=a` y `?vista=b`; la actual sigue sin parámetro.
 *
 * A · Ficha: la marca en una pantalla, sin scroll. Una frase, el tono y cuatro cajas con el material.
 * B · Tablero: qué está pasando con la marca (campañas, entregas) y la memoria resumida al costado.
 *
 * No importa nada de `MarcaPage` (evita un ciclo): todo llega por props.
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
    switcher: ReactNode;
    brandFont?: string;
}

const mono = "font-mono text-[10px] uppercase tracking-[0.09em]";
const clip = (t: string, max: number) => {
    const s = t.replace(/\s+/g, " ").trim();
    if (s.length <= max) return s;
    const cut = s.slice(0, max);
    return cut.slice(0, cut.lastIndexOf(" ")).replace(/[,;:.\s]+$/, "") + "…";
};

function Chips({ b }: { b: Brand }) {
    const tone = b.dna?.tone || [];
    if (!tone.length) return null;
    return (
        <div className="flex flex-wrap gap-1.5">
            {tone.slice(0, 5).map((t) => <span key={t} className="h-6 px-2.5 inline-flex items-center rounded-full border border-edge text-[12px] text-fg">{t.toLowerCase()}</span>)}
        </div>
    );
}

function Identity({ colors, fontNames, logo }: Pick<VistaProps, "colors" | "fontNames" | "logo">) {
    return (
        <span className="inline-flex flex-wrap items-center gap-2 text-[12px] text-fg-muted whitespace-nowrap">
            {colors.slice(0, 6).map((c) => <span key={c.hex + c.name} title={`${c.name} ${c.hex}`} style={{ background: c.hex }} className="h-3.5 w-3.5 rounded-full border border-edge" />)}
            <span>{fontNames.length ? fontNames.join(" / ") : "sin letras"}</span>
            {!logo && <span className="text-[var(--color-brand)]">· sin logo</span>}
        </span>
    );
}

function Pending({ pending }: Pick<VistaProps, "pending">) {
    if (!pending.length) return <span className="text-[12px] text-fg-muted">Claude tiene lo que necesita para producir.</span>;
    return (
        <span className="inline-flex flex-wrap items-center gap-1.5">
            <span className={`${mono} text-[var(--color-brand)]`}>Falta</span>
            {pending.map((t) => (
                <button key={t.label} onClick={t.actions[0]?.run} disabled={!t.actions.length}
                    className="h-7 px-2.5 rounded-[var(--radius-sm)] border border-edge text-[12px] text-fg hover:border-fg cursor-pointer disabled:cursor-default disabled:text-fg-muted">
                    {t.label}
                </button>
            ))}
        </span>
    );
}

// ─────────────────────────────── A · Ficha ───────────────────────────────

export function MarcaFicha({ b, oneLine, logo, colors, fontNames, material, pending, edit, switcher, brandFont }: VistaProps) {
    return (
        <div className="md:h-full flex flex-col gap-5 p-5 md:p-8 md:overflow-hidden">
            <div className="flex items-start justify-between gap-6">
                <div className="min-w-0">
                    <div className="flex items-center gap-4">
                        {logo && <img src={backendUrl(logo)} alt="" className="h-10 w-auto max-w-[140px] object-contain p-1 rounded-[3px] bg-[#f4f3f0]" />}
                        <h1 className="text-[40px] leading-none tracking-[-0.03em] text-fg" style={{ fontFamily: brandFont }}>{b.name}</h1>
                        <Chips b={b} />
                    </div>
                    <button onClick={() => edit("quien")} className="mt-3 block text-left text-[17px] leading-snug text-fg max-w-[70ch] cursor-pointer hover:text-fg-muted">
                        {oneLine ? clip(oneLine, 150) : <span className="text-fg-faint">Todavía no sabemos quién es la marca. Tocá para escribirlo.</span>}
                    </button>
                </div>
                {switcher}
            </div>

            {/* El material: cuatro cajas que llenan la pantalla. Tocar una abre su panel al costado. */}
            <div className="flex-1 min-h-[320px] md:min-h-0 grid gap-3 md:grid-cols-4">
                {material.map((m) => (
                    <button key={m.title} onClick={() => edit(m.key)}
                        className="group flex flex-col min-h-0 rounded-[var(--radius-md)] border border-edge bg-[var(--color-surface-1)] overflow-hidden text-left cursor-pointer hover:border-fg transition-colors">
                        <span className="flex items-baseline justify-between px-4 pt-3.5 pb-3">
                            <span className="text-[14px] font-medium text-fg">{m.title}</span>
                            <span className="font-mono text-[12px] text-fg-muted">{m.urls.length || "—"}</span>
                        </span>
                        {m.urls.length ? (
                            <span className={`flex-1 min-h-0 grid gap-0.5 ${m.urls.length > 1 ? "grid-cols-2" : ""} ${m.urls.length > 2 ? "grid-rows-2" : ""}`}>
                                {m.urls.slice(0, 4).map((u) => <img key={u} src={backendUrl(u)} alt="" loading="lazy" className={`w-full h-full min-h-0 object-cover ${m.faces ? "object-top" : ""}`} />)}
                            </span>
                        ) : (
                            <span className="flex-1 flex flex-col justify-end gap-2 px-4 pb-4">
                                <span className="text-[13px] leading-relaxed text-fg-faint">{m.empty}</span>
                                <span className="text-[12.5px] text-fg-muted group-hover:text-fg">+ Sumar</span>
                            </span>
                        )}
                    </button>
                ))}
            </div>

            <div className="flex flex-wrap items-center gap-x-8 gap-y-2 pt-3 border-t border-edge">
                <Pending pending={pending} />
                <button onClick={() => edit("identidad")} className="cursor-pointer"><Identity colors={colors} fontNames={fontNames} logo={logo} /></button>
                <span className="text-[12px] text-fg-muted">{b.learnedRules?.length ?? 0} reglas aprendidas</span>
                <button onClick={() => edit("archivos")} className="text-[12px] text-fg-muted hover:text-fg cursor-pointer">{b.workLinks?.length ? `${b.workLinks.length} links` : "+ Links"}</button>
            </div>
        </div>
    );
}

// ─────────────────────────────── B · Tablero ───────────────────────────────

const STATE: Record<string, string> = { aprobada: "aprobada", cambios: "con cambios", en_revision: "en revisión" };
const CAMP: Record<string, string> = { draft: "borrador", generating: "generando", review: "en revisión", approved: "aprobada" };

export function MarcaTablero({ b, oneLine, logo, colors, fontNames, material, pending, edit, switcher, brandFont }: VistaProps) {
    const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
    const [deliveries, setDeliveries] = useState<DeliverySummary[] | null>(null);
    useEffect(() => {
        let on = true;
        setCampaigns(null); setDeliveries(null);
        listCampaigns(b.id).then((c) => on && setCampaigns(c)).catch(() => on && setCampaigns([]));
        listDeliveries(b.id).then((d) => on && setDeliveries(d)).catch(() => on && setDeliveries([]));
        return () => { on = false; };
    }, [b.id]);

    const ds = deliveries || [];
    const waiting = ds.filter((d) => d.visibility === "cliente" && d.status === "en_revision").length;
    const changes = ds.filter((d) => d.status === "cambios").length;
    const internal = ds.filter((d) => d.visibility === "interna" && d.status !== "aprobada").length;
    const stats = [
        { n: changes, label: "con cambios pedidos", hot: changes > 0 },
        { n: waiting, label: "esperan al cliente" },
        { n: internal, label: "sin mandar todavía" },
        { n: ds.filter((d) => d.status === "aprobada").length, label: "aprobadas" },
    ];

    return (
        <div className="md:h-full md:grid md:grid-cols-[300px_minmax(0,1fr)]">
            {/* La memoria, resumida: lo que Claude lee antes de producir. */}
            <aside className="flex flex-col gap-5 p-6 border-b md:border-b-0 md:border-r border-edge md:min-h-0 md:overflow-y-auto">
                <div>
                    {logo && <img src={backendUrl(logo)} alt="" className="h-9 w-auto max-w-[140px] object-contain p-1 mb-3 rounded-[3px] bg-[#f4f3f0]" />}
                    <h1 className="text-[30px] leading-none tracking-[-0.03em] text-fg" style={{ fontFamily: brandFont }}>{b.name}</h1>
                    <button onClick={() => edit("quien")} className="mt-3 block text-left text-[13.5px] leading-snug text-fg-muted cursor-pointer hover:text-fg">
                        {oneLine ? clip(oneLine, 110) : "Sin descripción. Tocá para escribirla."}
                    </button>
                </div>
                <Chips b={b} />
                <Link to="/dashboard/marca" className="self-start text-[12.5px] text-fg underline underline-offset-2">Ver la ficha completa →</Link>
                <div className="flex flex-col border-t border-edge">
                    {material.map((m) => (
                        <button key={m.title} onClick={() => edit(m.key)} className="flex items-center gap-3 py-2.5 border-b border-edge text-left cursor-pointer hover:bg-[var(--color-surface-2)]">
                            <span className="flex -space-x-2 w-[84px] shrink-0">
                                {m.urls.slice(0, 3).map((u) => <img key={u} src={backendUrl(u)} alt="" loading="lazy" className={`h-8 w-8 rounded-[3px] object-cover border border-[var(--color-canvas)] ${m.faces ? "object-top" : ""}`} />)}
                                {!m.urls.length && <span className="h-8 w-8 rounded-[3px] border border-dashed border-edge" />}
                            </span>
                            <span className="flex-1 text-[13px] text-fg">{m.title}</span>
                            <span className="font-mono text-[11px] text-fg-muted">{m.urls.length || "+"}</span>
                        </button>
                    ))}
                </div>
                <button onClick={() => edit("identidad")} className="self-start cursor-pointer"><Identity colors={colors} fontNames={fontNames} logo={logo} /></button>
                <Pending pending={pending} />
            </aside>

            {/* Qué está pasando con la marca. */}
            <div className="p-5 md:p-7 md:min-h-0 md:overflow-y-auto">
                <div className="flex items-start justify-between gap-6">
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-x-10 gap-y-4">
                        {stats.map((s) => (
                            <Link key={s.label} to="/dashboard/entregas" className="no-underline">
                                <p className={`text-[34px] leading-none tabular-nums ${s.hot ? "text-[var(--color-brand)]" : s.n ? "text-fg" : "text-fg-faint"}`}>{deliveries ? s.n : "·"}</p>
                                <p className="mt-1.5 text-[12px] text-fg-muted">{s.label}</p>
                            </Link>
                        ))}
                    </div>
                    {switcher}
                </div>

                <h2 className="mt-9 mb-3 flex items-baseline gap-2 text-[18px] text-fg">Campañas <span className={`${mono} text-fg-faint`}>{campaigns?.length ?? ""}</span>
                    <Link to="/dashboard/campaigns/new" className="ml-auto text-[12px] text-fg-muted hover:text-fg no-underline">+ Nueva</Link></h2>
                {campaigns?.length === 0 && <p className="text-[13px] text-fg-faint">Todavía no hay campañas.</p>}
                <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(240px,1fr))]">
                    {(campaigns || []).slice(0, 6).map((c) => {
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

                <h2 className="mt-9 mb-3 flex items-baseline gap-2 text-[18px] text-fg">Últimas entregas <span className={`${mono} text-fg-faint`}>{deliveries?.length ?? ""}</span>
                    <Link to="/dashboard/entregas" className="ml-auto text-[12px] text-fg-muted hover:text-fg no-underline">Ver todas</Link></h2>
                {deliveries?.length === 0 && <p className="text-[13px] text-fg-faint">Todavía no hay entregas.</p>}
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

                {!!b.learnedRules?.length && (
                    <>
                        <h2 className="mt-9 mb-3 text-[18px] text-fg">Lo que ya aprendimos</h2>
                        <ul className="flex flex-col gap-1.5 max-w-[70ch]">
                            {b.learnedRules.slice(0, 5).map((r, i) => <li key={i} className="text-[13px] text-fg leading-snug">— {r.text}</li>)}
                        </ul>
                    </>
                )}
            </div>
        </div>
    );
}
