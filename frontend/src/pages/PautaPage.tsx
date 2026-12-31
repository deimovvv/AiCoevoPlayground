import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { Check, Copy, Plus, X } from "lucide-react";
import { useBrand } from "../lib/BrandContext";
import {
    addAd, backendUrl, createAdTest, deleteAd, deleteAdTest, getPauta, updateAd, updateAdTest,
    type AdInput, type AdRow, type AdState, type AdTest, type AdTestInput, type ApprovedPiece,
} from "../lib/api";
import { CHANNEL_LABEL, STATE_LABEL, day, metaLink, num, plural, reading, usd } from "../lib/pauta";
import { useConfirm } from "../lib/useConfirm";
import { ReportesTabs } from "../components/workspace/ReportesTabs";

/**
 * Pauta (changes/brand-integrations §6): cómo le va a cada prueba de anuncios de la marca.
 * Se lee de arriba abajo: en qué está y qué corresponde · qué hay que hacer · del gasto a la llamada · pieza por pieza.
 * Los números los trae Claude (conector de Meta, sólo lectura) o se cargan a mano; las llamadas, quien contesta.
 * Studio no crea ni prende anuncios. `?entrega=<id>` llega desde una entrega aprobada, con la pieza ya elegida.
 */

const mono = "font-mono text-[10px] uppercase tracking-[0.1em]";
const btn = "h-9 px-3 inline-flex items-center gap-1.5 rounded-[4px] border border-edge text-[13px] text-fg hover:border-fg cursor-pointer disabled:opacity-40 disabled:cursor-default whitespace-nowrap";
const primary = "h-9 px-4 rounded-[4px] bg-[var(--color-action)] text-[var(--color-action-fg)] text-[13px] cursor-pointer disabled:opacity-40 disabled:cursor-default whitespace-nowrap";
const field = "w-full h-9 px-2.5 rounded-[4px] border border-edge bg-[var(--color-surface-1)] text-[14px] text-fg outline-none focus:border-fg/50 tabular-nums";

function Block({ title, count, action, children }: { title: string; count?: number; action?: ReactNode; children: ReactNode }) {
    return (
        <section className="mt-12">
            <div className="min-h-11 flex items-center gap-3 border-t border-fg">
                <h2 className={`${mono} text-fg`}>{title}</h2>
                {count !== undefined && <span className={`${mono} text-fg-faint`}>{count}</span>}
                <span className="flex-1" />
                {action}
            </div>
            {children}
        </section>
    );
}

function Labeled({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
    return (
        <label className="flex flex-col gap-1.5 min-w-0">
            <span className="text-[12px] text-fg-muted">{label}</span>
            {children}
            {hint && <span className="text-[11.5px] leading-snug text-fg-faint">{hint}</span>}
        </label>
    );
}

/** Crear o cambiar una prueba: cuánto, cuántos días y con cuántas llamadas sigue. */
function TestForm({ test, busy, onSave, onCancel }: { test?: AdTest; busy: boolean; onSave: (t: AdTestInput) => void; onCancel?: () => void }) {
    const [name, setName] = useState(test?.name ?? "");
    const [channel, setChannel] = useState(test?.channel ?? "meta");
    const [daily, setDaily] = useState(String(test?.dailyUsd ?? 10));
    const [days, setDays] = useState(String(test?.days ?? 28));
    const [goal, setGoal] = useState(String(test?.goalCalls ?? 3));
    const [starts, setStarts] = useState(test?.startsOn ?? "");
    const [account, setAccount] = useState(test?.accountId ?? "");
    const total = Number(daily) * Number(days);
    const valid = !!name.trim() && Number(daily) > 0 && Number.isInteger(Number(days)) && Number(days) >= 1 && Number(days) <= 180
        && Number.isInteger(Number(goal)) && Number(goal) >= 1;
    const submit = (e: FormEvent) => {
        e.preventDefault();
        if (valid) onSave({ name: name.trim(), channel, dailyUsd: Number(daily), days: Number(days), goalCalls: Number(goal), startsOn: starts || null, ...(account.trim() || test ? { accountId: channel === "meta" ? account.trim() || null : test?.accountId ?? null } : {}) });
    };
    return (
        <form onSubmit={submit} className="mt-6 p-5 rounded-[6px] border border-edge bg-[var(--color-surface-1)] flex flex-col gap-5">
            <div className="grid gap-4 grid-cols-2 md:grid-cols-6">
                <div className="col-span-2 md:col-span-4"><Labeled label="Qué se prueba"><input autoFocus className={field} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej. Showroom 3D para desarrolladoras" maxLength={120} /></Labeled></div>
                <div className="col-span-2"><Labeled label="Dónde"><select className={field} value={channel} onChange={(e) => setChannel(e.target.value as AdTest["channel"])}>
                    {Object.entries(CHANNEL_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select></Labeled></div>
                <div className="md:col-span-1"><Labeled label="USD por día"><input className={field} type="number" min="1" step="any" value={daily} onChange={(e) => setDaily(e.target.value)} /></Labeled></div>
                <div className="md:col-span-1"><Labeled label="Días"><input className={field} type="number" min="1" max="180" value={days} onChange={(e) => setDays(e.target.value)} /></Labeled></div>
                <div className="md:col-span-2"><Labeled label="Sigue si trae, en llamadas"><input className={field} type="number" min="1" value={goal} onChange={(e) => setGoal(e.target.value)} /></Labeled></div>
                <div className="md:col-span-2"><Labeled label="Empieza"><input className={field} type="date" value={starts} onChange={(e) => setStarts(e.target.value)} /></Labeled></div>
                {channel === "meta" && (
                    <div className="col-span-2 md:col-span-6"><Labeled label="Cuenta de Meta que paga (opcional)" hint="El número que aparece en el Administrador de anuncios. Sirve para abrirla desde acá.">
                        <input className={field} inputMode="numeric" value={account} onChange={(e) => setAccount(e.target.value)} placeholder="Ej. 123456789012345" maxLength={40} />
                    </Labeled></div>
                )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
                <p className="w-full md:w-auto md:flex-1 text-[13px] text-fg-muted">{valid ? `En total, ${usd(total)}, sin impuestos.` : ""}{!starts && valid ? " La fecha se puede poner después." : ""}</p>
                {onCancel && <button type="button" onClick={onCancel} className="h-9 px-3 text-[13px] text-fg-muted hover:text-fg cursor-pointer">Cancelar</button>}
                <button type="submit" disabled={!valid || busy} className={primary}>{test ? "Guardar" : "Crear la prueba"}</button>
            </div>
        </form>
    );
}

function Thumb({ url, className = "" }: { url: string | null; className?: string }) {
    return url
        ? <img src={backendUrl(url)} alt="" loading="lazy" className={`object-cover rounded-[3px] bg-[var(--color-surface-2)] ${className}`} />
        : <span className={`block rounded-[3px] bg-[var(--color-surface-2)] ${className}`} />;
}

/** Sumar una pieza aprobada con su código. */
function AddAd({ pieces, preset, busy, onAdd, onCancel }: { pieces: ApprovedPiece[]; preset: string | null; busy: boolean; onAdd: (a: AdInput) => void; onCancel: () => void }) {
    const [pick, setPick] = useState<string | null>(preset && pieces.some((p) => p.id === preset) ? preset : null);
    const [code, setCode] = useState("");
    if (!pieces.length) return (
        <div className="py-5 border-t border-edge flex flex-wrap items-center gap-3 text-[14px] text-fg-muted">
            <span className="flex-1">No quedan piezas aprobadas para sumar.</span>
            <Link to="/dashboard/entregas" className={`${btn} no-underline`}>Ver Entregas</Link>
            <button onClick={onCancel} className="h-9 px-2 text-[13px] hover:text-fg cursor-pointer">Cerrar</button>
        </div>
    );
    return (
        <form className="py-5 border-t border-edge flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (pick && code.trim()) onAdd({ deliveryId: pick, code }); }}>
            <div role="radiogroup" aria-label="Pieza aprobada" className="flex gap-3 overflow-x-auto pb-1">
                {pieces.map((p) => (
                    <button key={p.id} type="button" role="radio" aria-checked={pick === p.id} onClick={() => setPick(p.id)}
                        className={`shrink-0 w-[132px] p-1.5 rounded-[5px] border text-left cursor-pointer ${pick === p.id ? "border-fg" : "border-edge hover:border-[var(--color-edge-strong)]"}`}>
                        <Thumb url={p.cover} className="w-full h-[130px]" />
                        <span className="mt-2 mb-1 px-0.5 text-[12px] leading-snug text-fg line-clamp-2">{p.title}</span>
                    </button>
                ))}
            </div>
            <div className="flex flex-wrap items-end gap-3">
                <div className="w-full sm:w-[260px]"><Labeled label="Código, para saber qué pieza trajo a quién"><input className={`${field} uppercase`} value={code} onChange={(e) => setCode(e.target.value)} placeholder="Ej. CLICK-15" maxLength={40} /></Labeled></div>
                <button type="submit" disabled={!pick || !code.trim() || busy} className={primary}>Sumar</button>
                <button type="button" onClick={onCancel} className="h-9 px-2 text-[13px] text-fg-muted hover:text-fg cursor-pointer">Cancelar</button>
            </div>
        </form>
    );
}

function CopyName({ text }: { text: string }) {
    const [done, setDone] = useState(false);
    return (
        <button onClick={async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1600); } catch { /* sin permiso: el nombre queda a la vista en el título */ } }}
            title={`Nombre del anuncio en Meta: ${text}`} className="self-start inline-flex items-center gap-1.5 text-[12px] text-fg-muted hover:text-fg cursor-pointer text-left">
            {done ? <Check size={12} /> : <Copy size={12} />}{done ? "Copiado" : "Copiar nombre para Meta"}
        </button>
    );
}

const FIELDS: { key: "spend" | "reach" | "conversations" | "qualified" | "calls"; label: string }[] = [
    { key: "spend", label: "Gasto, USD" }, { key: "reach", label: "Personas" }, { key: "conversations", label: "Conversaciones" },
    { key: "qualified", label: "Califican" }, { key: "calls", label: "Llamadas" },
];

/** Cargar los números de un anuncio a mano. Vacío = sin dato. Sólo manda lo que cambió. */
function NumbersForm({ ad, busy, onSave, onRemove, onCancel }: { ad: AdRow; busy: boolean; onSave: (a: AdInput) => void; onRemove: () => void; onCancel: () => void }) {
    const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(FIELDS.map((f) => [f.key, ad[f.key]?.toString() ?? ""])));
    const submit = (e: FormEvent) => {
        e.preventDefault();
        const patch: AdInput = {};
        for (const f of FIELDS) {
            const n = v[f.key].trim() === "" ? null : Number(v[f.key]);
            if (n !== ad[f.key]) patch[f.key] = n;
        }
        if (Object.keys(patch).length) onSave(patch); else onCancel();
    };
    return (
        <form onSubmit={submit} className="mt-4 p-4 rounded-[6px] bg-[var(--color-surface-1)] border border-edge">
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                {FIELDS.map((f) => (
                    <Labeled key={f.key} label={f.label}>
                        <input className={field} type="number" min="0" step={f.key === "spend" ? "0.01" : "1"} value={v[f.key]} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} />
                    </Labeled>
                ))}
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
                <button type="button" onClick={onRemove} disabled={busy} className="h-9 text-[13px] text-fg-muted hover:text-[var(--color-error)] cursor-pointer">Sacar de la prueba</button>
                <span className="flex-1" />
                <button type="button" onClick={onCancel} className="h-9 px-3 text-[13px] text-fg-muted hover:text-fg cursor-pointer">Cancelar</button>
                <button type="submit" disabled={busy} className={primary}>Guardar</button>
            </div>
        </form>
    );
}

/** Un número con su costo abajo. Sin dato, una raya: no es un cero. */
function Cell({ label, value, sub, strong }: { label: string; value: string | null; sub?: string | null; strong?: boolean }) {
    return (
        <div className="min-w-0">
            <p className="text-[11.5px] text-fg-faint">{label}</p>
            <p className={`mt-0.5 text-[17px] leading-tight tabular-nums ${value === null ? "text-fg-faint" : strong ? "text-fg font-medium" : "text-fg"}`}>{value ?? "—"}</p>
            {sub && <p className="mt-0.5 text-[11.5px] text-fg-muted tabular-nums">{sub}</p>}
        </div>
    );
}

function AdLine({ ad, closed, busy, editing, onEdit, onPatch, onRemove }: {
    ad: AdRow; closed: boolean; busy: boolean; editing: boolean; onEdit: (on: boolean) => void; onPatch: (a: AdInput) => void; onRemove: () => void;
}) {
    const measured = [ad.spend, ad.conversations, ad.qualified, ad.calls].some((x) => x !== null);
    return (
        <li className="py-5 border-t border-edge">
            <div className="flex flex-col md:flex-row md:items-center gap-4 md:gap-6">
                <div className="flex gap-4 md:w-[320px] shrink-0 min-w-0">
                    <Thumb url={ad.cover} className="w-14 h-[70px] shrink-0" />
                    <div className="min-w-0 flex flex-col gap-1">
                        <p className="text-[14px] leading-snug text-fg line-clamp-2">
                            {ad.deliveryId ? <Link to={`/dashboard/entregas?id=${ad.deliveryId}`} className="text-fg no-underline hover:underline underline-offset-2">{ad.title ?? ad.code}</Link> : ad.code}
                        </p>
                        <p className={`${mono} text-fg-muted`}>{ad.code}</p>
                        {!closed && ad.state === "por_cargar" && <CopyName text={ad.metaName} />}
                        {ad.fatigued && ad.state === "activo" && <p className="text-[12px] text-[var(--color-brand)]">Se cansó</p>}
                    </div>
                </div>
                {measured
                    ? <div className="flex-1 grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3">
                        <Cell label="Gasto" value={ad.spend !== null ? usd(ad.spend) : null} sub={ad.reach !== null ? plural(ad.reach, "persona", "personas") : null} />
                        <Cell label="Conversaciones" value={ad.conversations !== null ? num(ad.conversations) : null} sub={ad.costPerConversation !== null ? `${usd(ad.costPerConversation)} c/u` : null} />
                        <Cell label="Califican" value={ad.qualified !== null ? num(ad.qualified) : null} />
                        <Cell label="Llamadas" strong value={ad.calls !== null ? num(ad.calls) : null} sub={ad.costPerCall !== null ? `${usd(ad.costPerCall)} c/u` : null} />
                    </div>
                    : <p className="flex-1 text-[13px] text-fg-faint">Sin números todavía.</p>}
                {!closed && (
                    <div className="flex md:flex-col gap-2 md:w-[190px] shrink-0">
                        <select aria-label={`Estado de ${ad.code}`} value={ad.state} disabled={busy} onChange={(e) => onPatch({ state: e.target.value as AdState })}
                            className="flex-1 md:flex-none min-w-0 h-9 px-2 rounded-[4px] border border-edge bg-transparent text-[13px] text-fg cursor-pointer">
                            {(Object.keys(STATE_LABEL) as AdState[]).map((k) => <option key={k} value={k}>{STATE_LABEL[k]}</option>)}
                        </select>
                        <button onClick={() => onEdit(!editing)} aria-expanded={editing} className={`${btn} justify-center`}>{measured ? "Editar números" : "Cargar números"}</button>
                    </div>
                )}
            </div>
            {editing && !closed && <NumbersForm key={ad.id} ad={ad} busy={busy} onCancel={() => onEdit(false)} onSave={onPatch} onRemove={onRemove} />}
        </li>
    );
}

/** Del gasto a la llamada: cada paso con lo que costó llegar. */
function Steps({ t }: { t: AdTest }) {
    const { spend, conversations, qualified, calls, costPerConversation, costPerQualified, costPerCall } = t.totals;
    const each = (n: number | null) => (n !== null ? `${usd(n)} cada una` : "");
    const sub = (key: "conversations" | "qualified" | "calls", cost: number | null) => (t.totals.partial.includes(key) ? "falta anotar" : each(cost));
    const steps = [
        { label: "gastados", value: spend !== null ? usd(spend) : null, sub: `de ${usd(t.budgetUsd)}` },
        { label: conversations === 1 ? "conversación" : "conversaciones", value: conversations !== null ? num(conversations) : null, sub: sub("conversations", costPerConversation) },
        { label: qualified === 1 ? "califica" : "califican", value: qualified !== null ? num(qualified) : null, sub: sub("qualified", costPerQualified) },
        { label: `${calls === 1 ? "llamada" : "llamadas"}, meta ${t.goalCalls}`, value: calls !== null ? num(calls) : null, sub: sub("calls", costPerCall) },
    ];
    const pct = spend !== null ? Math.min(100, (spend / t.budgetUsd) * 100) : 0;
    return (
        <>
            <div className="h-[3px] bg-[var(--color-surface-2)]" role="img" aria-label={`Gastado el ${Math.round(pct)}% del presupuesto`}>
                <div className="h-full bg-fg" style={{ width: `${pct}%` }} />
            </div>
            <div className="mt-5 grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-7">
                {steps.map((s) => (
                    <div key={s.label}>
                        <p className={`text-[30px] md:text-[36px] leading-none font-light tracking-[-0.035em] tabular-nums whitespace-nowrap ${s.value === null ? "text-fg-faint" : "text-fg"}`}>{s.value ?? "—"}</p>
                        <p className="mt-2 text-[13px] text-fg">{s.label}</p>
                        <p className="mt-0.5 text-[12px] text-fg-muted">{s.sub}</p>
                    </div>
                ))}
            </div>
        </>
    );
}

const DIVERSITY = { alta: "Las piezas son bien distintas.", media: "Las piezas se parecen algo.", baja: "Meta ve las piezas casi iguales." };
const LEARNING = { aprendiendo: "Todavía está aprendiendo: conviene no tocar.", lista: "Ya terminó de aprender.", limitada: "No junta resultados suficientes para aprender." };

export function PautaPage() {
    const { activeBrand } = useBrand();
    const brandId = activeBrand?.id;
    const [params, setParams] = useSearchParams();
    const preset = params.get("entrega");
    const [data, setData] = useState<{ tests: AdTest[]; approved: ApprovedPiece[] } | null>(null);
    const [selected, setSelected] = useState<string | null>(null);
    const [form, setForm] = useState<"new" | "edit" | null>(null);
    const [adding, setAdding] = useState(false);
    const [editingAd, setEditingAd] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState<string | null>(null);
    const [dialog, ask] = useConfirm();

    useEffect(() => {
        if (!brandId) return;
        let alive = true;
        setData(null); setErr(null); setSelected(null); setForm(null); setEditingAd(null);
        getPauta(brandId).then((x) => { if (alive) setData(x); }).catch((e) => alive && setErr((e as Error).message));
        return () => { alive = false; };
    }, [brandId]);
    // Desde una entrega («Pautar»): abre directo el paso de sumarla.
    useEffect(() => { if (preset) setAdding(true); }, [preset]);

    const put = useCallback((t: AdTest) => setData((d) => d && ({
        ...d, tests: d.tests.some((x) => x.id === t.id) ? d.tests.map((x) => (x.id === t.id ? t : x)) : [t, ...d.tests],
    })), []);
    const run = async (fn: () => Promise<void>) => {
        setBusy(true); setErr(null);
        try { await fn(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
    };
    const stopAdding = () => { setAdding(false); if (preset) setParams({}, { replace: true }); };

    const tests = data?.tests ?? [];
    const t = tests.find((x) => x.id === selected) ?? tests.find((x) => x.verdict.stage !== "cerrada") ?? tests[0];
    const others = tests.filter((x) => x.id !== t?.id);
    const closed = t?.verdict.stage === "cerrada";
    const say = t && reading(t);
    const free = (data?.approved ?? []).filter((p) => !t?.ads.some((a) => a.deliveryId === p.id));

    const close = async (test: AdTest) => {
        const text = await ask({ title: "Terminar la prueba", body: "Esto la cierra en Studio. Los anuncios se pausan en Meta.", input: "Qué decidimos y por qué", confirm: "Terminar" });
        if (typeof text === "string" && text.trim()) run(async () => { put(await updateAdTest(test.id, { decision: text })); setAdding(false); setEditingAd(null); setForm(null); });
    };
    const remove = async (test: AdTest) => {
        if (await ask({ title: `¿Borrar «${test.name}»?`, body: "Se borran la prueba y sus números de Studio. No se puede deshacer. En Meta no cambia nada.", confirm: "Borrar", danger: true }))
            run(async () => { await deleteAdTest(test.id); setForm(null); setSelected(null); setData((d) => d && ({ ...d, tests: d.tests.filter((x) => x.id !== test.id) })); });
    };
    const removeAd = async (ad: AdRow) => {
        if (await ask({ title: `¿Sacar ${ad.code} de la prueba?`, body: "Se borran sus números de Studio. En Meta sigue como está.", confirm: "Sacar", danger: true }))
            run(async () => { put(await deleteAd(ad.id)); setEditingAd(null); });
    };

    return (
        <div data-pauta className="h-full overflow-y-auto">
            {dialog}
            <div className="max-w-[1080px] mx-auto pb-20">
                <ReportesTabs />
                {err && <p role="alert" className="mb-6 px-4 py-3 rounded-[4px] border border-edge flex items-center gap-3 text-[13px] text-[var(--color-error)]"><span className="flex-1">{err}</span><button onClick={() => setErr(null)} aria-label="Cerrar" className="cursor-pointer"><X size={14} /></button></p>}
                {!data && !err && <p className="text-[13px] text-fg-faint">Cargando…</p>}

                {data && !t && (
                    <>
                        <h1 className="text-[34px] md:text-[44px] leading-[1.02] font-light tracking-[-0.04em] text-fg">Todavía no hay pauta</h1>
                        <p className="mt-3 max-w-[56ch] text-[15px] leading-relaxed text-fg-muted">Anotá el plan: cuánto se va a poner, por cuántos días y con cuántas llamadas sigue. Se paga en Meta, con la cuenta de la marca: desde acá no se cobra nada.</p>
                        <TestForm busy={busy} onSave={(x) => run(async () => { put(await createAdTest(brandId!, x)); })} />
                    </>
                )}

                {t && say && (
                    <>
                        <header className="flex flex-col md:flex-row md:items-start gap-5">
                            <div className="flex-1 min-w-0">
                                <p className="text-[14px] text-fg-muted">{t.name} · {CHANNEL_LABEL[t.channel]}</p>
                                <h1 className="mt-2 text-[34px] md:text-[44px] leading-[1.02] font-light tracking-[-0.04em] text-fg">{say.title}</h1>
                                <p className="mt-3 max-w-[60ch] text-[15px] leading-relaxed text-fg-muted">{say.body}</p>
                                {t.channel === "meta" && !closed && (
                                    <p className="mt-2 text-[13px] text-fg-muted">
                                        Se paga en Meta, con la cuenta de {activeBrand?.name}. <a href={metaLink(t.accountId)} target="_blank" rel="noreferrer" className="text-fg underline underline-offset-4 whitespace-nowrap">{t.accountId ? "Abrir la cuenta ↗" : "Abrir Meta ↗"}</a>
                                    </p>
                                )}
                            </div>
                            <div className="flex flex-wrap gap-2 shrink-0">
                                {closed
                                    ? <button onClick={() => { setForm("new"); }} className={btn}><Plus size={14} /> Nueva prueba</button>
                                    : <>
                                        <button onClick={() => setForm(form === "edit" ? null : "edit")} className={btn}>Cambiar el plan</button>
                                        {t.startsOn && t.verdict.stage !== "sin_empezar" && <button onClick={() => close(t)} disabled={busy} className={btn}>Terminar</button>}
                                    </>}
                            </div>
                        </header>

                        {form === "edit" && !closed && (
                            <>
                                <TestForm key={t.id} test={t} busy={busy} onCancel={() => setForm(null)} onSave={(x) => run(async () => { put(await updateAdTest(t.id, x)); setForm(null); })} />
                                <button onClick={() => remove(t)} disabled={busy} className="mt-3 text-[13px] text-fg-muted hover:text-[var(--color-error)] cursor-pointer">Borrar la prueba</button>
                            </>
                        )}
                        {form === "new" && <TestForm busy={busy} onCancel={() => setForm(null)} onSave={(x) => run(async () => { const n = await createAdTest(brandId!, x); put(n); setSelected(n.id); setForm(null); })} />}

                        {t.todo.length > 0 && (
                            <Block title="Para hacer" count={t.todo.length}>
                                <ul>{t.todo.map((x) => <li key={x.kind} className="py-3 border-t border-edge flex gap-3 text-[14.5px] leading-snug text-fg"><span aria-hidden className="mt-[7px] w-1.5 h-1.5 shrink-0 rounded-full bg-[var(--color-brand)]" />{x.text}</li>)}</ul>
                            </Block>
                        )}

                        {t.totals.spend !== null && (
                            <Block title="Del gasto a la llamada" action={t.measuredAt && <span className="text-[12px] text-fg-faint">Números del {day(t.measuredAt)}</span>}>
                                <Steps t={t} />
                            </Block>
                        )}

                        <Block title="Piezas" count={t.ads.length || undefined}
                            action={!closed && !adding && <button onClick={() => setAdding(true)} className="h-9 inline-flex items-center gap-1.5 text-[13px] text-fg hover:underline underline-offset-4 cursor-pointer"><Plus size={14} /> Sumar pieza</button>}>
                            {adding && !closed && <AddAd key={preset ?? "x"} pieces={free} preset={preset} busy={busy} onCancel={stopAdding} onAdd={(a) => run(async () => { put(await addAd(t.id, a)); stopAdding(); })} />}
                            <ul>
                                {t.ads.map((a) => (
                                    <AdLine key={a.id} ad={a} closed={!!closed} busy={busy} editing={editingAd === a.id} onEdit={(on) => setEditingAd(on ? a.id : null)}
                                        onPatch={(p) => run(async () => { put(await updateAd(a.id, p)); if (!("state" in p)) setEditingAd(null); })} onRemove={() => removeAd(a)} />
                                ))}
                            </ul>
                        </Block>

                        {(t.diversity || t.learning) && (
                            <Block title="Lo que dice Meta">
                                <dl className="grid md:grid-cols-2 gap-x-8">
                                    {t.diversity && <div className="py-3 border-t border-edge"><dt className="text-[12px] text-fg-faint">Variedad {t.diversity}</dt><dd className="mt-1 text-[14.5px] text-fg">{DIVERSITY[t.diversity]}</dd></div>}
                                    {t.learning && <div className="py-3 border-t border-edge"><dt className="text-[12px] text-fg-faint">Aprendizaje</dt><dd className="mt-1 text-[14.5px] text-fg">{LEARNING[t.learning]}</dd></div>}
                                </dl>
                            </Block>
                        )}

                        {others.length > 0 && (
                            <Block title="Otras pruebas" count={others.length}>
                                {others.map((o) => (
                                    <button key={o.id} onClick={() => { setSelected(o.id); setForm(null); setAdding(false); setEditingAd(null); }}
                                        className="w-full py-3.5 border-t border-edge flex flex-wrap items-baseline gap-x-6 gap-y-1 text-left cursor-pointer group">
                                        <span className="flex-1 min-w-[200px] text-[14.5px] text-fg group-hover:underline underline-offset-4">{o.name}</span>
                                        <span className="text-[13px] text-fg-muted tabular-nums">{[reading(o).title, o.totals.spend !== null && usd(o.totals.spend), o.totals.calls !== null && plural(o.totals.calls, "llamada", "llamadas")].filter(Boolean).join(" · ")}</span>
                                    </button>
                                ))}
                            </Block>
                        )}
                        {!closed && form !== "new" && <button onClick={() => { setForm("new"); document.querySelector("[data-pauta]")?.scrollTo({ top: 0 }); }} className={`${btn} mt-12`}><Plus size={14} /> Nueva prueba</button>}
                    </>
                )}
            </div>
        </div>
    );
}
