import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { contextFromAudio, decideContext, getBrain, giveContext, listContext, sendMaterial, type BrandContextNote, type ContextChange } from "../../lib/api";
import { useBrand } from "../../lib/BrandContext";
import { cn } from "../../lib/utils";
import { Bloque } from "../../components/workspace/Bloque";
import { VoiceNoteButton } from "../../components/workspace/VoiceNoteButton";
import { botonLinea, botonLleno, campo } from "../../components/workspace/PanelLado";

/** Pasarle contexto: texto, voz, link o archivo. Studio propone a qué parte de la marca va; una persona decide si queda. */
export function ContextoPage() {
    const { activeBrand } = useBrand();
    const id = activeBrand?.id;
    const [text, setText] = useState("");
    const [link, setLink] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [sent, setSent] = useState<string | null>(null);
    const [notes, setNotes] = useState<BrandContextNote[]>([]);
    const [names, setNames] = useState<Record<string, string>>({});
    const files = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (!id) return;
        let on = true;
        listContext(id).then((n) => on && setNotes(n)).catch((e) => on && setError(e.message));
        getBrain(id).then((b) => on && setNames(Object.fromEntries(b.parts.map((p) => [p.key, p.title])))).catch(() => {});
        return () => { on = false; };
    }, [id]);
    if (!id) return null;

    const run = async (fn: () => Promise<void>) => {
        setError(null); setBusy(true);
        try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
    };
    const send = () => run(async () => {
        const n = await giveContext(id, text, link.trim());
        setNotes((x) => [n, ...x]); setText(""); setLink(""); setSent(null);
    });
    const upload = (list: FileList | null) => list?.length && run(async () => {
        await sendMaterial(id, { files: [...list] });
        setSent(list.length === 1 ? `«${list[0].name}» quedó en la Bandeja, para revisarlo ahí.` : `Los ${list.length} archivos quedaron en la Bandeja, para revisarlos ahí.`);
    });
    const decide = (n: BrandContextNote, i: number, ok: boolean) => run(async () => {
        const r = await decideContext(id, n.id, i, ok);
        setNotes((x) => x.map((y) => (y.id === r.id ? r : y)));
    });
    const waiting = notes.filter((n) => n.changes.some((c) => c.state === "pendiente"));
    const last = notes[0] && !waiting.includes(notes[0]) ? [notes[0]] : [];
    const old = notes.filter((n) => !waiting.includes(n) && !last.includes(n));

    return (
        <div className="md:h-full md:overflow-y-auto">
            <div className="mx-auto max-w-[820px] px-5 py-7 md:px-10 md:py-10">
                <Link to="/dashboard/marca" className="text-[13px] text-fg-muted no-underline hover:text-fg">← Marca</Link>
                <h1 className="mt-4 text-[32px] leading-[1.1] text-fg">Pasale contexto</h1>
                <p className="mt-2 max-w-[56ch] text-[15px] text-fg-muted">Lo que sepas de {activeBrand.name}: una charla, una decisión, algo que cambió. Studio propone dónde va y vos decís si queda.</p>

                <textarea aria-label="Contexto" rows={6} value={text} maxLength={40000} onChange={(e) => setText(e.target.value)} placeholder="Escribí o pegá un texto"
                    className={cn(campo, "mt-6 text-[15px] leading-normal resize-y")} />
                <div className="mt-3 flex flex-wrap items-center gap-2">
                    <input aria-label="Link" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https:// un link, si hay" className={cn(campo, "h-9 flex-1 min-w-[200px]")} />
                    <VoiceNoteButton disabled={busy} onDone={(audio) => run(async () => { const t = await contextFromAudio(id, audio); setText((x) => [x.trim(), t].filter(Boolean).join("\n\n")); })} />
                    <button className={botonLinea} disabled={busy} onClick={() => files.current?.click()}>Subir archivo</button>
                    <input ref={files} type="file" multiple hidden onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />
                    <button className={botonLleno} disabled={busy || (!text.trim() && !link.trim())} onClick={send}>{busy ? "Leyendo…" : "Ver dónde va"}</button>
                </div>
                {error && <p role="alert" className="mt-3 text-[13.5px] text-[var(--color-error)]">{error}</p>}
                {sent && <p role="status" className="mt-3 text-[13.5px] text-fg">{sent} <Link to="/dashboard/bandeja" className="text-fg underline underline-offset-2">Abrir la Bandeja</Link></p>}

                {[...waiting, ...last].map((n) => (
                    <div key={n.id} className="mt-9">
                        <Bloque title={waiting.includes(n) ? "Para decidir" : "Lo último"} count={n.changes.filter((c) => c.state === "pendiente").length || undefined} hot>
                            <p className="mb-2 text-[13px] text-fg-muted">{origen(n)}</p>
                            {!n.changes.length && <p className="py-3 text-[14.5px] text-fg">No encontré nada para sumar a la marca.</p>}
                            {n.changes.map((c, i) => <Cambio key={i} c={c} part={names[c.part] ?? c.part} busy={busy} decide={(ok) => decide(n, i, ok)} />)}
                        </Bloque>
                    </div>
                ))}
                {!!old.length && (
                    <div className="mt-9">
                        <Bloque title="Lo que ya le pasamos">
                            {old.map((n) => (
                                <p key={n.id} className="py-2.5 border-b border-edge flex gap-4 text-[14px] text-fg">
                                    <span className="flex-1 min-w-0 truncate">{n.text || n.link}</span>
                                    <span className="shrink-0 text-[13px] text-fg-muted">{n.changes.filter((c) => c.state === "guardado").length || "nada"} guardado{n.changes.filter((c) => c.state === "guardado").length > 1 ? "s" : ""}</span>
                                </p>
                            ))}
                        </Bloque>
                    </div>
                )}
            </div>
        </div>
    );
}

const origen = (n: BrandContextNote) => {
    const t = (n.text || n.link || "").replace(/\s+/g, " ");
    return `${(n.author || "").split("@")[0]}: «${t.length > 130 ? `${t.slice(0, 130)}…` : t}»`;
};

function Cambio({ c, part, busy, decide }: { c: ContextChange; part: string; busy: boolean; decide: (ok: boolean) => void }) {
    return (
        <div className="py-4 border-b border-edge grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
            <div>
                <p className="text-[13px] text-fg-muted">{part}{c.section ? ` · ${c.section}` : ""}</p>
                {c.op === "reemplazar" && c.old && <p className="mt-1 text-[14px] leading-normal text-fg-muted line-through">{c.old}</p>}
                <p className="mt-1 text-[15px] leading-normal text-fg">{c.text}</p>
            </div>
            {c.state === "pendiente" ? (
                <div className="flex gap-2">
                    <button className={botonLleno} disabled={busy} onClick={() => decide(true)}>{c.op === "reemplazar" ? "Cambiarlo" : "Sumarlo"}</button>
                    <button className={botonLinea} disabled={busy} onClick={() => decide(false)}>No va</button>
                </div>
            ) : <span className={cn("text-[13px]", c.state === "guardado" ? "text-[var(--color-success)]" : "text-fg-muted")}>{{ guardado: "Guardado", no: "No va", ya: "Ya estaba" }[c.state]}</span>}
        </div>
    );
}
