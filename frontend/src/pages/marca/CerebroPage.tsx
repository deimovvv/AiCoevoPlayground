import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Link, useSearchParams } from "react-router";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import {
    addBrainPart, approveBrainPart, backendUrl, brainHistory, getBrain, orderBrain, restoreBrainPart, saveBrainPart,
    type Brain, type BrainContent, type BrainPart, type BrainSection, type BrainVersion, type Brand,
} from "../../lib/api";
import { cn } from "../../lib/utils";
import { useConfirm } from "../../lib/useConfirm";
import { botonLinea, botonLleno, campo, PanelLado } from "../../components/workspace/PanelLado";

/**
 * El cerebro de una marca (changes/panel-y-cerebro): un centro, sus partes alrededor y, a la derecha, todo lo
 * que dice la parte elegida. Cada marca tiene las suyas: se suman, se renombran, se ordenan y se ocultan.
 * «Lo que aprendimos» sale solo de las correcciones y no se escribe a mano.
 */
const LEARNED = "aprendimos";
const NODE = 66, GAP = 10;
const fecha = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("es-AR", { day: "numeric", month: "short" }) : "");
const quien = (who: string | null) => who?.startsWith("servicio:") ? "Claude" : (who || "").split("@")[0] || "alguien";

export function CerebroPage({ brand }: { brand: Brand }) {
    const [brain, setBrain] = useState<Brain | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [editing, setEditing] = useState(false);
    const [dirty, setDirty] = useState(false);
    const [history, setHistory] = useState<BrainVersion[] | null>(null);
    const [dialog, ask] = useConfirm();
    const [params, setParams] = useSearchParams();
    const detail = useRef<HTMLDivElement>(null);

    const load = useCallback(() => getBrain(brand.id).then((b) => { setBrain(b); setError(null); }).catch((e) => setError(e.message)), [brand.id]);
    useEffect(() => { load(); }, [load]);

    if (!brain) return <p className="p-8 text-[14px] text-fg-muted">{error ?? "Cargando…"}</p>;

    const shown = brain.parts.filter((p) => !p.hidden), hidden = brain.parts.filter((p) => p.hidden);
    const wanted = params.get("parte");
    const key = wanted === LEARNED || shown.some((p) => p.key === wanted) ? wanted! : shown[0]?.key ?? LEARNED;
    const part = shown.find((p) => p.key === key);
    const approved = shown.filter((p) => p.approved).length;
    const index = part ? shown.indexOf(part) : shown.length;
    const total = shown.length + 1, height = total * NODE + (total - 1) * GAP, middle = height / 2;

    const run = async (fn: () => Promise<Brain>) => {
        setError(null);
        try { setBrain(await fn()); return true; } catch (e) { setError((e as Error).message); return false; }
    };
    const leave = async () => !dirty || (await ask({ title: "¿Salir sin guardar?", body: "Lo que escribiste en esta parte se pierde.", confirm: "Salir sin guardar" })) === true;
    const pick = async (k: string) => {
        if (k === key || !(await leave())) return;
        setEditing(false); setDirty(false); setHistory(null); setError(null);
        setParams({ parte: k }, { replace: true });
        // En el celular el texto queda debajo de la lista: lo trae a la vista.
        if (window.innerWidth < 768) detail.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    const sumar = async () => {
        if (!(await leave())) return;
        const title = await ask({ title: "Sumar una parte", body: `Sólo para ${brand.name}. Después escribís lo que va adentro.`, input: "Nombre", placeholder: "Laboratorio, Talles y calce, Proveedores…", confirm: "Sumar" });
        if (typeof title !== "string" || !title.trim()) return;
        let added = "";
        if (await run(async () => { const r = await addBrainPart(brand.id, title.trim()); added = r.added; return r; })) {
            setParams({ parte: added }, { replace: true }); setDirty(false); setEditing(true);
        }
    };
    const order = (list: BrainPart[], off: string[]) => run(() => orderBrain(brand.id, [...list, ...brain.parts.filter((p) => !list.includes(p))].map((p) => p.key), off));
    const move = (by: number) => {
        const list = [...shown];
        list.splice(index + by, 0, ...list.splice(index, 1));
        order(list, hidden.map((p) => p.key));
    };

    const looks = [...(brand.moodboards || []), ...(brand.lookAndFeel || []), ...(brand.backgrounds || []), ...(brand.products || [])].map((x) => x.imageUrl).filter(Boolean).slice(0, 4);
    const logo = brand.logo?.imageUrl || brand.logos?.[0]?.imageUrl;

    return (
        <div className="md:h-full md:overflow-y-auto">
            {dialog}
            {history && part && (
                <PanelLado title={`Historial · ${part.title}`} onClose={() => setHistory(null)}>
                    {history.map((v) => (
                        <div key={v.version} className="py-4 border-b border-edge first:pt-0">
                            <div className="flex items-baseline gap-3">
                                <span className="flex-1 text-[14px] text-fg">{v.version === part.version ? "La de ahora" : `Versión ${v.version}`}</span>
                                <span className="text-[12.5px] text-fg-muted">{quien(v.author)} · {fecha(v.at)}</span>
                            </div>
                            <div className="mt-2 text-[13px] leading-relaxed text-fg-muted whitespace-pre-wrap">{resumen(v.content)}</div>
                            {v.version !== part.version && (
                                <button className={cn(botonLinea, "mt-3")} onClick={async () => { if (await run(() => restoreBrainPart(brand.id, part.key, v.version))) setHistory(null); }}>Volver a esta</button>
                            )}
                        </div>
                    ))}
                </PanelLado>
            )}

            <div className="mx-auto max-w-[1320px] min-h-full px-5 py-7 md:px-10 md:py-10 grid gap-8 md:gap-x-0 md:grid-cols-[236px_minmax(0,1fr)] xl:grid-cols-[170px_60px_236px_minmax(0,1fr)] content-start xl:content-center items-start">
                {/* El centro */}
                <div className="md:col-span-2 xl:col-span-1 flex items-center gap-5 xl:block xl:text-center xl:pt-[var(--arriba)]" style={{ "--arriba": `${Math.max(0, middle - 75)}px` } as CSSProperties}>
                    <div className="w-[84px] h-[84px] xl:w-[150px] xl:h-[150px] shrink-0 xl:mx-auto rounded-full overflow-hidden bg-[var(--color-surface-2)] border border-edge flex items-center justify-center">
                        {looks.length === 4
                            ? <div className="w-full h-full grid grid-cols-2 gap-[3px]">{looks.map((u) => <img key={u} src={backendUrl(u)} alt="" className="w-full h-full min-h-0 object-cover" />)}</div>
                            : logo ? <img src={backendUrl(logo)} alt="" className="w-full h-full object-cover" />
                                : <span className="text-[30px] text-fg-muted">{brand.name[0]}</span>}
                    </div>
                    <div>
                        <h1 className="xl:mt-4 text-[22px] leading-tight text-fg">{brand.name}</h1>
                        <p className="mt-1 text-[13px] text-fg-muted">{approved} de {shown.length} {shown.length === 1 ? "parte aprobada" : "partes aprobadas"}</p>
                        <Link to="/dashboard/marca/contexto" className={cn(botonLleno, "mt-3 xl:mt-4")}>Pasarle contexto</Link>
                        <Link to="/dashboard/marca/material" className="mt-3 block text-[13px] text-fg-muted underline-offset-2 hover:text-fg hover:underline">Material y documentos</Link>
                    </div>
                </div>

                <svg aria-hidden className="hidden xl:block w-full" viewBox={`0 0 60 ${height}`} preserveAspectRatio="none" style={{ height }}>
                    {Array.from({ length: total }, (_, i) => i).sort((a, b) => Number(a === index) - Number(b === index)).map((i) => {
                        const y = i * (NODE + GAP) + NODE / 2;
                        return <path key={i} d={`M0 ${middle} C34 ${middle} 26 ${y} 60 ${y}`} fill="none" vectorEffect="non-scaling-stroke"
                            stroke={i === index ? "var(--color-fg)" : "var(--color-edge-strong)"} strokeWidth={i === index ? 1.6 : 1.1} />;
                    })}
                </svg>

                {/* Las partes */}
                <div>
                    <div className="grid" style={{ gap: GAP }}>
                        {[...shown, null].map((p) => {
                            const k = p?.key ?? LEARNED, on = k === key;
                            return (
                                <button key={k} onClick={() => pick(k)} aria-pressed={on} style={{ height: NODE }}
                                    className={cn("px-3.5 flex items-center gap-3 rounded-[9px] border bg-[var(--color-surface-1)] text-left cursor-pointer transition-colors", on ? "border-fg shadow-[0_0_0_1px_var(--color-fg)]" : "border-edge hover:border-[var(--color-edge-strong)]")}>
                                    <span className="flex-1 min-w-0">
                                        <span className="block text-[14.5px] leading-snug font-medium text-fg truncate">{p?.title ?? "Lo que aprendimos"}</span>
                                        <span className="block text-[12.5px] leading-snug text-fg-muted truncate">{p ? p.hint ?? "" : brain.learned.length ? `${brain.learned.length} ${brain.learned.length === 1 ? "regla" : "reglas"}` : "Sale de las correcciones"}</span>
                                    </span>
                                    {p && <span title={p.approved ? "Aprobada" : "Falta aprobarla"} className={cn("w-2 h-2 shrink-0 rounded-full", p.approved ? "bg-[var(--color-success)]" : "border-[1.6px] border-[var(--color-brand)]")} />}
                                </button>
                            );
                        })}
                    </div>
                    <button onClick={sumar} className="mt-3 h-8 flex items-center gap-1.5 text-[13px] text-fg-muted hover:text-fg cursor-pointer"><Plus size={14} /> Sumar una parte</button>
                    {hidden.map((p) => (
                        <p key={p.key} className="text-[12.5px] text-fg-muted">{p.title}, oculta · <button className="underline underline-offset-2 hover:text-fg cursor-pointer"
                            onClick={() => order(shown, hidden.filter((h) => h !== p).map((h) => h.key))}>mostrar</button></p>
                    ))}
                </div>

                {/* Lo que dice la parte elegida */}
                <div ref={detail} className="min-w-0 scroll-mt-4 md:ml-7 md:pl-8 md:border-l md:border-edge xl:min-h-[520px] xl:self-stretch xl:flex xl:flex-col xl:justify-center">
                    {error && <p role="alert" className="mb-4 text-[13.5px] text-[var(--color-error)]">{error}</p>}
                    {!part ? <Aprendido rules={brain.learned} /> : editing ? (
                        <Editor key={part.key} part={part} onDirty={() => setDirty(true)}
                            onCancel={async () => { if (await leave()) { setEditing(false); setDirty(false); setError(null); load(); } }}
                            onSave={async (c) => { if (await run(() => saveBrainPart(brand.id, part.key, part.version, c))) { setEditing(false); setDirty(false); } }} />
                    ) : (
                        <>
                            <h2 className="text-[24px] leading-tight text-fg">{part.title}</h2>
                            <p className={cn("mt-1.5 text-[13px]", part.approved ? "text-[var(--color-success)]" : "text-[var(--color-brand)]")}>
                                {part.approved ? `Aprobada por ${quien(part.approvedBy)}` : !part.lead && !part.sections.length ? "Falta escribirla" : part.version ? "Falta aprobarla" : "Sale de la ficha vieja. Leela y corregila antes de aprobarla."}
                                {part.updatedAt && <span className="text-fg-muted"> · {quien(part.updatedBy)}, {fecha(part.updatedAt)}</span>}
                            </p>
                            {part.lead && <p className="mt-4 mb-6 max-w-[34em] text-[21px] leading-[1.35] tracking-[-0.02em] text-fg whitespace-pre-wrap">{part.lead}</p>}
                            <div className={part.lead ? "" : "mt-5"}>
                                {part.sections.map((s, i) => <Seccion key={i} s={s} />)}
                                {!part.sections.length && !part.lead && <p className="py-4 border-t border-edge text-[14.5px] text-fg-muted">Todavía no dice nada.</p>}
                            </div>
                            <div className="mt-5 flex flex-wrap items-center gap-2">
                                {!part.approved && <button className={botonLleno} disabled={!part.lead && !part.sections.length} onClick={() => run(() => approveBrainPart(brand.id, part.key, part.version, true))}>Aprobar</button>}
                                <button className={botonLinea} onClick={() => setEditing(true)}>Editar</button>
                                {part.version > 1 && <button className={botonLinea} onClick={() => brainHistory(brand.id, part.key).then(setHistory).catch((e) => setError(e.message))}>Historial</button>}
                                <span className="ml-auto flex items-center gap-1 text-fg-muted">
                                    <button aria-label="Subir esta parte" title="Subir esta parte" disabled={index === 0} onClick={() => move(-1)} className="w-8 h-8 flex items-center justify-center hover:text-fg disabled:opacity-30 cursor-pointer"><ArrowUp size={15} /></button>
                                    <button aria-label="Bajar esta parte" title="Bajar esta parte" disabled={index === shown.length - 1} onClick={() => move(1)} className="w-8 h-8 flex items-center justify-center hover:text-fg disabled:opacity-30 cursor-pointer"><ArrowDown size={15} /></button>
                                    <button title="No se borra: se puede volver a mostrar" disabled={shown.length === 1} className="ml-1 text-[13px] hover:text-fg disabled:opacity-30 cursor-pointer"
                                        onClick={() => order(shown, [...hidden.map((p) => p.key), part.key])}>Ocultar</button>
                                </span>
                            </div>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}

const resumen = (c: BrainContent) => [c.lead, ...c.sections.map((s) => `${s.title}: ${s.kind === "lista" ? (s.items || []).join(" ") : s.kind === "colores" ? (s.colors || []).map((x) => `${x.name} ${x.hex}`).join(", ") : s.text || ""}`)].filter(Boolean).join("\n");

function Seccion({ s }: { s: BrainSection }) {
    return (
        <section className="py-4 border-t border-edge grid gap-1.5 md:gap-5 lg:grid-cols-[150px_minmax(0,1fr)]">
            <h3 className="text-[14.5px] leading-snug text-fg">{s.title}{s.note && <span className="block mt-0.5 text-[12.5px] font-normal text-[var(--color-brand)]">{s.note}</span>}</h3>
            {s.kind === "lista" ? <ul className="max-w-[36em] grid gap-1.5 text-[15px] leading-normal text-fg">{(s.items || []).map((x, i) => <li key={i}>{x}</li>)}</ul>
                : s.kind === "colores" ? (
                    <div className="flex flex-wrap gap-3.5">
                        {(s.colors || []).map((c, i) => (
                            <div key={i} className="w-[84px] text-[13px] leading-tight text-fg">
                                <span className="block h-[54px] mb-1.5 rounded-[7px] border border-edge" style={{ background: c.hex }} />
                                {c.name}<span className="block text-[12px] text-fg-muted">{c.hex}</span>
                            </div>
                        ))}
                    </div>
                ) : <p className="max-w-[36em] text-[15px] leading-normal text-fg whitespace-pre-wrap">{s.text}</p>}
        </section>
    );
}

function Aprendido({ rules }: { rules: string[] }) {
    return (
        <>
            <h2 className="text-[24px] leading-tight text-fg">Lo que aprendimos</h2>
            {rules.length
                ? <ul className="mt-5">{rules.map((r, i) => <li key={i} className="py-3.5 border-t border-edge max-w-[40em] text-[15px] leading-normal text-fg">{r}</li>)}</ul>
                : <p className="mt-4 max-w-[34em] text-[21px] leading-[1.35] tracking-[-0.02em] text-fg">Todavía no hay ninguna regla.</p>}
            <p className="mt-5 max-w-[40em] text-[14px] leading-relaxed text-fg-muted">Cuando una corrección se repite tres veces, aparece para que una persona la apruebe. Desde ahí vale para todas las piezas de la marca.</p>
        </>
    );
}

/** En el formulario, las listas y los colores se escriben como texto: un renglón por cosa. */
interface Draft { title: string; kind: BrainSection["kind"]; body: string; note: string }
const KINDS: Record<BrainSection["kind"], string> = { texto: "Texto", lista: "Lista", colores: "Colores" };
const toDraft = (s: BrainSection): Draft => ({
    title: s.title, kind: s.kind, note: s.note || "",
    body: s.kind === "lista" ? (s.items || []).join("\n") : s.kind === "colores" ? (s.colors || []).map((c) => `${c.hex} ${c.name}`).join("\n") : s.text || "",
});
const HEX = /^#[0-9a-f]{6}\b/i;

function Editor({ part, onSave, onCancel, onDirty }: { part: BrainPart; onSave: (c: BrainContent) => Promise<void>; onCancel: () => void; onDirty: () => void }) {
    const [title, setTitle] = useState(part.title);
    const [hint, setHint] = useState(part.hint || "");
    const [lead, setLead] = useState(part.lead || "");
    const [rows, setRows] = useState<Draft[]>(() => part.sections.map(toDraft));
    const [problem, setProblem] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const set = (i: number, d: Partial<Draft>) => { onDirty(); setRows((r) => r.map((x, n) => (n === i ? { ...x, ...d } : x))); };

    const save = async () => {
        const used = rows.filter((r) => r.title.trim() || r.body.trim());
        if (!title.trim()) return setProblem("La parte necesita un nombre.");
        if (used.some((r) => !r.title.trim())) return setProblem("Hay un bloque sin título.");
        const sections: BrainSection[] = [];
        for (const r of used) {
            const lines = r.body.split("\n").map((l) => l.trim()).filter(Boolean);
            const bad = r.kind === "colores" && lines.find((l) => !HEX.test(l));
            if (bad) return setProblem(`En «${r.title}», «${bad}» no empieza con un color. Va así: #131416 Negro.`);
            sections.push({
                title: r.title.trim(), kind: r.kind, note: r.note.trim() || null,
                ...(r.kind === "lista" ? { items: lines } : r.kind === "colores" ? { colors: lines.map((l) => ({ hex: l.slice(0, 7), name: l.slice(7).trim() })) } : { text: r.body.trim() }),
            });
        }
        setProblem(null); setSaving(true);
        await onSave({ title: title.trim(), hint: hint.trim() || null, lead: lead.trim() || null, sections });
        setSaving(false);
    };

    return (
        <div className="flex flex-col gap-4">
            <div className="grid gap-3 md:grid-cols-2">
                <input aria-label="Nombre de la parte" className={campo} value={title} maxLength={80} onChange={(e) => { onDirty(); setTitle(e.target.value); }} />
                <input aria-label="Para qué es, en pocas palabras" placeholder="Para qué es, en pocas palabras" className={campo} value={hint} maxLength={120} onChange={(e) => { onDirty(); setHint(e.target.value); }} />
            </div>
            <textarea aria-label="Lo principal" placeholder="Lo principal, en una o dos frases" rows={3} className={cn(campo, "text-[17px] leading-snug resize-y")} value={lead} maxLength={2000} onChange={(e) => { onDirty(); setLead(e.target.value); }} />
            {rows.map((r, i) => (
                <div key={i} className="pt-4 border-t border-edge grid gap-2">
                    <div className="flex items-center gap-2">
                        <input aria-label="Título del bloque" placeholder="Título" className={cn(campo, "flex-1 min-w-0")} value={r.title} maxLength={80} onChange={(e) => set(i, { title: e.target.value })} />
                        <input aria-label="Nota del bloque" placeholder="Nota (Borrador…)" className={cn(campo, "w-[130px]")} value={r.note} maxLength={80} onChange={(e) => set(i, { note: e.target.value })} />
                        <select aria-label="Tipo de bloque" className={cn(campo, "w-[104px]")} value={r.kind} onChange={(e) => set(i, { kind: e.target.value as Draft["kind"] })}>
                            {Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                        </select>
                        <button aria-label="Sacar este bloque" title="Sacar este bloque" onClick={() => { onDirty(); setRows((x) => x.filter((_, n) => n !== i)); }} className="w-8 h-8 shrink-0 flex items-center justify-center text-fg-muted hover:text-fg cursor-pointer"><X size={15} /></button>
                    </div>
                    <textarea aria-label={`Contenido de ${r.title || "este bloque"}`} className={cn(campo, "resize-y leading-normal")} value={r.body}
                        rows={Math.min(12, Math.max(3, r.body.split("\n").length, Math.ceil(r.body.length / 75)))}
                        placeholder={r.kind === "lista" ? "Una cosa por renglón" : r.kind === "colores" ? "#131416 Negro" : ""} onChange={(e) => set(i, { body: e.target.value })} />
                </div>
            ))}
            <button onClick={() => { onDirty(); setRows((r) => [...r, { title: "", kind: "texto", body: "", note: "" }]); }} className="h-8 w-fit flex items-center gap-1.5 text-[13px] text-fg-muted hover:text-fg cursor-pointer"><Plus size={14} /> Sumar un bloque</button>
            {problem && <p role="alert" className="text-[13.5px] text-[var(--color-error)]">{problem}</p>}
            <div className="flex items-center gap-2 pt-4 border-t border-edge">
                <button className={botonLleno} disabled={saving} onClick={save}>{saving ? "Guardando…" : "Guardar"}</button>
                <button className={botonLinea} onClick={onCancel}>Cancelar</button>
                {part.approved && <span className="ml-1 text-[13px] text-fg-muted">Si la cambiás, hay que volver a aprobarla.</span>}
            </div>
        </div>
    );
}
