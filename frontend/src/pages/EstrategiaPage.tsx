import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { ChevronLeft, ChevronRight, Plus, X } from "lucide-react";
import {
    archiveIdea, getMonthStrategy, listDeliveries, saveIdea, saveMonthStrategy, savePillars,
    type BrandIdea, type DeliverySummary, type MonthStrategy, type Pillar,
} from "../lib/api";
import { useBrand } from "../lib/BrandContext";
import { cn } from "../lib/utils";
import { useConfirm } from "../lib/useConfirm";
import { accionChica, Bloque } from "../components/workspace/Bloque";
import { botonLinea, botonLleno, Campo, campo, PanelLado } from "../components/workspace/PanelLado";

/**
 * Estrategia de una marca (changes/panel-y-cerebro): sus pilares, el mes semana por semana y cómo cerró.
 * Las piezas terminadas viven en Entregas; acá está la idea, y se enlaza con su entrega cuando existe.
 */
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const monthOf = (d: Date) => iso(d).slice(0, 7);
const shift = (month: string, by: number) => { const [y, m] = month.split("-").map(Number); return monthOf(new Date(y, m - 1 + by, 1)); };
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const monthName = (month: string) => MESES[Number(month.slice(5, 7)) - 1];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** Las semanas del mes, de lunes a domingo, recortadas al mes. */
function weeksOf(month: string) {
    const [y, m] = month.split("-").map(Number);
    const last = new Date(y, m, 0).getDate(), out: { monday: string; from: number; to: number }[] = [];
    for (let day = 1; day <= last;) {
        const back = (new Date(y, m - 1, day).getDay() + 6) % 7;      // días desde el lunes
        const to = Math.min(last, day + 6 - back);
        out.push({ monday: iso(new Date(y, m - 1, day - back)), from: day, to });
        day = to + 1;
    }
    return out;
}
const STATUS: Record<string, string> = { en_revision: "Falta aprobarla", cambios: "Con cambios pedidos", aprobada: "Aprobada" };

interface Draft { id: string | null; title: string; day: string; kind: string; goal: string; pillar: string; owner: string; nextStep: string; notes: string; deliveryId: string }
const draftOf = (i: BrandIdea): Draft => ({ id: i.id, title: i.title, day: i.day, kind: i.kind || "", goal: i.goal || "", pillar: i.pillar || "", owner: i.owner || "", nextStep: i.nextStep || "", notes: i.notes || "", deliveryId: i.delivery?.id || "" });

export function EstrategiaPage() {
    const { activeBrand } = useBrand();
    return activeBrand ? <Estrategia key={activeBrand.id} brandId={activeBrand.id} /> : null;
}

function Estrategia({ brandId }: { brandId: string }) {
    const [month, setMonth] = useState(() => monthOf(new Date()));
    const [data, setData] = useState<MonthStrategy | null>(null);
    const [deliveries, setDeliveries] = useState<DeliverySummary[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [only, setOnly] = useState<string | null>(null);
    const [idea, setIdea] = useState<Draft | null>(null);
    const [pillars, setPillars] = useState<Pillar[] | null>(null);
    const [dialog, ask] = useConfirm();
    const [params, setParams] = useSearchParams();
    const wanted = params.get("idea");      // desde Inicio: abre esa idea

    const load = useCallback(async () => {
        const s = await getMonthStrategy(brandId, month);
        setData(s); setError(null);
    }, [brandId, month]);
    useEffect(() => {
        let on = true;
        setData(null);
        getMonthStrategy(brandId, month).then((s) => {
            if (!on) return;
            setData(s); setError(null);
            const i = wanted && s.ideas.find((x) => x.id === wanted);
            if (i) setIdea(draftOf(i));
            if (wanted) setParams({}, { replace: true });
        }).catch((e) => on && setError(e.message));
        return () => { on = false; };
        // `wanted` se mira una sola vez, al cargar el mes.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [brandId, month]);
    useEffect(() => { listDeliveries(brandId).then(setDeliveries).catch(() => {}); }, [brandId]);

    const run = async (fn: () => Promise<unknown>) => {
        setError(null);
        try { await fn(); return true; } catch (e) { setError((e as Error).message); return false; }
    };
    const write = async (title: string, value: string | null | undefined, save: (v: string) => Promise<MonthStrategy>, placeholder: string) => {
        const v = await ask({ title, input: "Texto", value: value ?? undefined, placeholder, multiline: true, confirm: "Guardar" });
        if (typeof v === "string") run(async () => setData(await save(v)));
    };

    const header = (
        <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
            <div className="flex-1 min-w-[240px]">
                <h1 className="text-[32px] leading-[1.1] text-fg">Estrategia</h1>
                <p className="mt-2 text-[15px] text-fg-muted">Qué vendemos, qué decimos este mes y en qué está cada pieza.</p>
            </div>
            <div className="flex items-center gap-1">
                <button aria-label="Mes anterior" onClick={() => setMonth(shift(month, -1))} className="w-9 h-9 flex items-center justify-center text-fg-muted hover:text-fg cursor-pointer"><ChevronLeft size={17} /></button>
                <span className="min-w-[128px] text-center text-[15px] text-fg">{cap(monthName(month))} {month.slice(0, 4)}</span>
                <button aria-label="Mes siguiente" onClick={() => setMonth(shift(month, 1))} className="w-9 h-9 flex items-center justify-center text-fg-muted hover:text-fg cursor-pointer"><ChevronRight size={17} /></button>
            </div>
        </div>
    );
    const wrap = (children: React.ReactNode) => <div className="md:h-full md:overflow-y-auto"><div className="mx-auto max-w-[1240px] px-5 py-7 md:px-10 md:py-10">{header}{error && !idea && !pillars && <p role="alert" className="mt-4 text-[13.5px] text-[var(--color-error)]">{error}</p>}{children}</div></div>;
    if (!data) return wrap(!error && <p className="mt-8 text-[14px] text-fg-muted">Cargando…</p>);

    const weeks = weeksOf(month);
    const today = iso(new Date());
    const empty = !data.ideas.length && !Object.keys(data.themes).length;
    const blank = (day: string): Draft => ({ id: null, title: "", day, kind: "", goal: "", pillar: only ?? "", owner: "", nextStep: "", notes: "", deliveryId: "" });
    const over = month <= today.slice(0, 7);
    const pillarGone = idea?.pillar && !data.pillars.some((p) => p.name === idea.pillar);

    return wrap(
        <>
            {dialog}
            <div className="mt-7 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                {data.focus && <p className="max-w-[40em] text-[19px] leading-[1.4] tracking-[-0.015em] text-fg">{data.focus}</p>}
                <button className={accionChica} onClick={() => write(`En qué nos enfocamos en ${monthName(month)}`, data.focus, (focus) => saveMonthStrategy(brandId, month, { focus }), "Vender el showroom 3D")}>{data.focus ? "Cambiar" : `+ En qué nos enfocamos en ${monthName(month)}`}</button>
            </div>

            <div className="mt-8">
                <Bloque title="Qué vendemos" action={<button className={accionChica} onClick={() => setPillars(data.pillars.length ? data.pillars : [{ name: "", purpose: "", examples: [] }])}>{data.pillars.length ? "Editar" : "+ Sumar pilares"}</button>}>
                    {data.pillars.length ? (
                        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                            {data.pillars.map((p) => {
                                const n = data.ideas.filter((i) => i.pillar === p.name).length;
                                return (
                                    <button key={p.name} aria-pressed={only === p.name} onClick={() => setOnly(only === p.name ? null : p.name)}
                                        className={cn("p-5 flex flex-col items-start rounded-[9px] border bg-[var(--color-surface-1)] text-left cursor-pointer transition-colors", only === p.name ? "border-fg shadow-[0_0_0_1px_var(--color-fg)]" : "border-edge hover:border-[var(--color-edge-strong)]")}>
                                        <span className="text-[20px] leading-tight tracking-[-0.03em] text-fg">{p.name}</span>
                                        <span className="mt-2 text-[14px] leading-normal text-fg-muted">{p.purpose}</span>
                                        {n > 0 && <span className="mt-auto pt-4 text-[13px] text-fg">{n} {n === 1 ? "pieza" : "piezas"} en {monthName(month)}</span>}
                                    </button>
                                );
                            })}
                        </div>
                    ) : <p className="text-[14px] text-fg-muted">Las dos o tres cosas que vende la marca. Cada pieza del mes responde a una.</p>}
                </Bloque>
            </div>

            <div className="mt-9">
                <Bloque title="Semana por semana" count={data.ideas.length || undefined} action={only ? <button className={accionChica} onClick={() => setOnly(null)}>Ver todo</button> : undefined}>
                    {empty && <p className="pb-4 text-[14px] text-fg-muted">Todavía no hay nada para {monthName(month)}. Empezá por el tema de cada semana.</p>}
                    {weeks.map((w, n) => {
                        const from = `${month}-${pad(w.from)}`, to = `${month}-${pad(w.to)}`;
                        const ideas = data.ideas.filter((i) => i.day >= from && i.day <= to);
                        const theme = data.themes[w.monday];
                        return (
                            <div key={w.monday} className={cn("grid gap-3 md:gap-5 md:grid-cols-[170px_minmax(0,1fr)]", n ? "py-4 border-t border-edge" : "pb-4")}>
                                <div>
                                    <p className="text-[13px] text-fg-muted">{w.from === w.to ? w.from : `${w.from} al ${w.to}`}{today >= from && today <= to && " · esta semana"}</p>
                                    <button onClick={() => write(`Tema del ${w.from} al ${w.to} de ${monthName(month)}`, theme, (t) => saveMonthStrategy(brandId, month, { themes: { [w.monday]: t } }), "Showroom 3D")}
                                        className={cn("mt-0.5 block text-left text-[15px] cursor-pointer hover:underline underline-offset-2", theme ? "font-medium text-fg" : "text-fg-muted")}>{theme || "+ Tema"}</button>
                                    <button onClick={() => { setError(null); setIdea(blank(today >= from && today <= to ? today : from)); }} className="mt-1 flex items-center text-[13px] text-fg-muted hover:text-fg cursor-pointer">+ Idea</button>
                                </div>
                                <div className="grid gap-1 md:grid-cols-2 md:gap-x-5">
                                    {ideas.map((i) => (
                                        <button key={i.id} onClick={() => { setError(null); setIdea(draftOf(i)); }}
                                            className={cn("-mx-2 p-2 grid grid-cols-[34px_minmax(0,1fr)] gap-2 rounded-[8px] text-left cursor-pointer hover:bg-[var(--color-surface-2)] transition-opacity", only && i.pillar !== only && "opacity-35")}>
                                            <span className="text-[22px] leading-[1.15] tracking-[-0.04em] text-fg">{Number(i.day.slice(8))}</span>
                                            <span className="min-w-0">
                                                <span className="block text-[15px] leading-snug font-medium text-fg">{i.title}</span>
                                                {(i.kind || i.goal) && <span className="block text-[13px] text-fg-muted">{[i.kind, i.goal].filter(Boolean).join(" · ")}</span>}
                                                {i.delivery?.status === "aprobada" ? <span className="block text-[13px] text-[var(--color-success)]">Aprobada</span>
                                                    : (i.nextStep || i.delivery) && <span className="block text-[13px] text-[var(--color-brand)]">{i.nextStep || STATUS[i.delivery!.status] || "En Entregas"}</span>}
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        );
                    })}
                </Bloque>
            </div>

            {(over || data.closing) && (
                <div className="mt-6">
                    <Bloque title={`Cómo cerró ${monthName(month)}`} action={<button className={accionChica} onClick={() => write(`Cómo cerró ${monthName(month)}`, data.closing, (closing) => saveMonthStrategy(brandId, month, { closing }), "Qué funcionó, qué no y qué cambiamos")}>{data.closing ? "Editar" : "+ Escribirlo"}</button>}>
                        <p className={cn("max-w-[44em] text-[15px] leading-normal whitespace-pre-wrap", data.closing ? "text-fg" : "text-fg-muted")}>{data.closing || "Qué funcionó, qué no y qué cambiamos para el mes que viene."}</p>
                    </Bloque>
                </div>
            )}
            {!!data.ahead.length && (
                <div className="mt-9">
                    <Bloque title="Lo que viene">
                        {data.ahead.map((a, n) => (
                            <div key={a.when} className={cn("grid gap-1 md:gap-5 md:grid-cols-[170px_minmax(0,1fr)]", n ? "py-3 border-t border-edge" : "pb-3")}>
                                <span className="text-[14px] text-fg-muted">{/^\d{4}-\d{2}$/.test(a.when) ? cap(monthName(a.when)) : a.when}</span>
                                <span className="max-w-[46em] text-[14.5px] leading-normal text-fg">{a.what}</span>
                            </div>
                        ))}
                    </Bloque>
                </div>
            )}

            {idea && (
                <Cajon title={idea.id ? "Idea" : "Nueva idea"} start={idea} ask={ask} error={error} onClose={() => { setError(null); setIdea(null); }}
                    ready={(d) => !!d.title.trim() && !!d.day}
                    save={async (d) => {
                        const { id, ...c } = d;
                        if (await run(async () => { await saveIdea(brandId, id, { ...c, deliveryId: c.deliveryId || null }); await load(); })) setIdea(null);
                    }}
                    extra={idea.id ? <button className="ml-auto text-[13px] text-fg-muted hover:text-fg cursor-pointer" onClick={() => run(async () => { await archiveIdea(brandId, idea.id!); setIdea(null); await load(); })}>Archivar</button> : undefined}>
                    {(d, set) => (
                        <div className="grid gap-4">
                            <Campo label="Título"><input autoFocus={!d.id} className={campo} value={d.title} maxLength={200} onChange={(e) => set({ title: e.target.value })} /></Campo>
                            <div className="grid grid-cols-2 gap-3">
                                <Campo label="Día"><input type="date" className={campo} value={d.day} onChange={(e) => set({ day: e.target.value })} /></Campo>
                                <Campo label="Formato"><input list="formatos" placeholder="Video, carrusel…" className={campo} value={d.kind} maxLength={40} onChange={(e) => set({ kind: e.target.value })} /></Campo>
                                <Campo label="Para qué"><input list="objetivos" placeholder="Ventas, cultura…" className={campo} value={d.goal} maxLength={40} onChange={(e) => set({ goal: e.target.value })} /></Campo>
                                <Campo label="Quién la hace"><input className={campo} value={d.owner} maxLength={120} onChange={(e) => set({ owner: e.target.value })} /></Campo>
                            </div>
                            <datalist id="formatos">{["Video", "Carrusel", "Foto", "Historia"].map((x) => <option key={x} value={x} />)}</datalist>
                            <datalist id="objetivos">{["ventas", "educación", "cultura", "comunidad"].map((x) => <option key={x} value={x} />)}</datalist>
                            <Campo label="Qué vende">
                                <select className={campo} value={d.pillar} onChange={(e) => set({ pillar: e.target.value })}>
                                    <option value="">Ninguno en particular</option>
                                    {data.pillars.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
                                    {pillarGone && <option value={idea.pillar}>{idea.pillar} (ya no es un pilar)</option>}
                                </select>
                            </Campo>
                            <Campo label="Qué falta"><input placeholder="Falta el sonido" className={campo} value={d.nextStep} maxLength={200} onChange={(e) => set({ nextStep: e.target.value })} /></Campo>
                            <Campo label="La idea"><textarea rows={6} className={cn(campo, "resize-y leading-normal")} value={d.notes} maxLength={8000} onChange={(e) => set({ notes: e.target.value })} /></Campo>
                            <Campo label="Su entrega">
                                <select className={campo} value={d.deliveryId} onChange={(e) => set({ deliveryId: e.target.value })}>
                                    <option value="">Todavía no hay</option>
                                    {deliveries.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
                                    {d.deliveryId && !deliveries.some((x) => x.id === d.deliveryId) && <option value={d.deliveryId}>La que ya tiene</option>}
                                </select>
                            </Campo>
                            {d.deliveryId && <Link to={`/dashboard/entregas?id=${d.deliveryId}`} className={cn(botonLinea, "w-fit")}>Abrir la entrega</Link>}
                        </div>
                    )}
                </Cajon>
            )}

            {pillars && (
                <Cajon title="Qué vendemos" start={{ list: pillars }} ask={ask} error={error} onClose={() => { setError(null); setPillars(null); }}
                    ready={(d) => d.list.every((p) => p.name.trim())}
                    save={async (d) => { if (await run(async () => setData(await savePillars(brandId, month, d.list)))) { setPillars(null); setOnly(null); } }}>
                    {(d, set) => {
                        const put = (i: number, p: Partial<Pillar>) => set({ list: d.list.map((x, n) => (n === i ? { ...x, ...p } : x)) });
                        return (
                            <div className="grid gap-6">
                                {d.list.map((p, i) => (
                                    <div key={i} className="pb-6 border-b border-edge grid gap-2">
                                        <div className="flex gap-2">
                                            <input aria-label="Nombre del pilar" placeholder="Nombre" className={campo} value={p.name} maxLength={120} onChange={(e) => put(i, { name: e.target.value })} />
                                            <button aria-label="Sacar este pilar" onClick={() => set({ list: d.list.filter((_, n) => n !== i) })} className="w-9 shrink-0 flex items-center justify-center text-fg-muted hover:text-fg cursor-pointer"><X size={15} /></button>
                                        </div>
                                        <textarea aria-label="Qué es y qué problema resuelve" placeholder="Qué es y qué problema resuelve" rows={4} className={cn(campo, "resize-y leading-normal")} value={p.purpose || ""} maxLength={1000} onChange={(e) => put(i, { purpose: e.target.value })} />
                                        <textarea aria-label="Ideas para este pilar" placeholder="Ideas, una por renglón" rows={3} className={cn(campo, "resize-y leading-normal")} value={p.examples.join("\n")} onChange={(e) => put(i, { examples: e.target.value.split("\n") })} />
                                    </div>
                                ))}
                                {d.list.length < 12 && <button onClick={() => set({ list: [...d.list, { name: "", purpose: "", examples: [] }] })} className="w-fit flex items-center gap-1.5 text-[13px] text-fg-muted hover:text-fg cursor-pointer"><Plus size={14} /> Sumar un pilar</button>}
                            </div>
                        );
                    }}
                </Cajon>
            )}
        </>
    );
}

/** Formulario en el panel del costado: guarda con el botón y avisa antes de perder lo escrito. */
function Cajon<T extends object>({ title, start, ready, save, onClose, children, extra, error, ask }: {
    title: string; start: T; ready: (d: T) => boolean; save: (d: T) => Promise<void>; onClose: () => void; extra?: React.ReactNode; error: string | null;
    ask: ReturnType<typeof useConfirm>[1]; children: (d: T, set: (c: Partial<T>) => void) => React.ReactNode;
}) {
    const [d, setD] = useState(start);
    const [dirty, setDirty] = useState(false);
    const [busy, setBusy] = useState(false);
    const close = async () => { if (!dirty || (await ask({ title: "¿Cerrar sin guardar?", confirm: "Cerrar sin guardar" })) === true) onClose(); };
    return (
        <PanelLado title={title} onClose={close} footer={
            <div className="flex items-center gap-2">
                <button className={botonLleno} disabled={busy || !ready(d)} onClick={async () => { setBusy(true); await save(d); setBusy(false); }}>{busy ? "Guardando…" : "Guardar"}</button>
                <button className={botonLinea} onClick={close}>Cancelar</button>
                {error ? <span role="alert" className="text-[13px] text-[var(--color-error)]">{error}</span> : extra}
            </div>
        }>
            {children(d, (c) => { setDirty(true); setD((x) => ({ ...x, ...c })); })}
        </PanelLado>
    );
}
