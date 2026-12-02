import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { addStoryboardFrames, createStoryboard } from "../../lib/api";

/**
 * Nuevo storyboard de una campaña: se suben los cuadros, se ordenan y a cada uno se le pone qué pasa.
 * Abre al costado (la campaña sigue a la vista). Nace interno: el cliente lo ve recién cuando se manda desde Entregas.
 */

interface Row { key: string; file: File; url: string; clip: string; time: string; caption: string }
const mono = "font-mono text-[10px] uppercase tracking-[0.06em]";
const base = "h-8 px-2 rounded-[var(--radius-sm)] border border-edge bg-[var(--color-canvas)] text-[12px] text-fg outline-none focus:border-fg";
const field = "w-full h-8 px-2 rounded-[var(--radius-sm)] border border-edge bg-surface-1 text-[12px] text-fg outline-none focus:border-fg";

export function NuevoStoryboardPanel({ brandId, campaignId, campaignName, existing, onClose, onCreated }: {
    brandId: string; campaignId: string; campaignName: string; onClose: () => void; onCreated: (deliveryId: string) => void;
    /** Si viene, no se crea otro: los cuadros se suman al final de ese storyboard. */
    existing?: { id: string; title: string; frames: number };
}) {
    const offset = existing?.frames ?? 0;
    const [title, setTitle] = useState(`Storyboard · ${campaignName}`);
    const [rows, setRows] = useState<Row[]>([]);
    const [busy, setBusy] = useState(false);
    const [progress, setProgress] = useState(0);
    const [error, setError] = useState<string | null>(null);
    const [over, setOver] = useState(false);
    const input = useRef<HTMLInputElement>(null);
    const urls = useRef<string[]>([]);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) onClose(); };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [busy, onClose]);
    useEffect(() => () => { urls.current.forEach((u) => URL.revokeObjectURL(u)); }, []);

    const addFiles = (list: FileList | File[]) => {
        const files = Array.from(list).filter((f) => f.type.startsWith("image/"))
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        if (!files.length) { setError("Los cuadros tienen que ser imágenes."); return; }
        setError(null);
        setRows((r) => [...r, ...files.map((file) => {
            const url = URL.createObjectURL(file);
            urls.current.push(url);
            return { key: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 7)}`, file, url, clip: "", time: "", caption: "" };
        })]);
    };
    const patch = (key: string, p: Partial<Row>) => setRows((r) => r.map((x) => (x.key === key ? { ...x, ...p } : x)));
    const move = (i: number, d: -1 | 1) => setRows((r) => {
        const j = i + d;
        if (j < 0 || j >= r.length) return r;
        const n = [...r];
        [n[i], n[j]] = [n[j], n[i]];
        return n;
    });
    const ready = useMemo(() => rows.length > 0 && title.trim().length > 0 && !busy, [rows, title, busy]);

    const submit = async () => {
        if (!ready) return;
        setBusy(true); setError(null); setProgress(0);
        try {
            const fr = rows.map((r) => ({ file: r.file, clip: r.clip, time: r.time, caption: r.caption }));
            const d = existing ? await addStoryboardFrames(existing.id, fr, setProgress) : await createStoryboard(brandId, campaignId, title.trim(), fr, setProgress);
            onCreated(d.id);
        } catch (e) { setError((e as Error).message); setBusy(false); }
    };

    return (
        <aside className="fixed top-0 right-0 z-40 h-full w-full sm:w-[460px] bg-[var(--color-canvas)] border-l border-edge shadow-[-12px_0_32px_rgba(0,0,0,0.08)] flex flex-col">
            <div className="h-12 shrink-0 px-4 flex items-center justify-between border-b border-edge">
                <p className="text-[14px] text-fg truncate">{existing ? `Sumar cuadros a «${existing.title}»` : "Nuevo storyboard"}</p>
                <button onClick={onClose} disabled={busy} aria-label="Cerrar" className="h-7 w-7 flex items-center justify-center rounded-[var(--radius-sm)] text-fg-muted hover:text-fg cursor-pointer disabled:opacity-40"><X size={15} /></button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-4">
                {!existing && (
                    <label className="flex flex-col gap-1">
                        <span className={`${mono} text-fg-muted`}>Nombre</span>
                        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} className={field} />
                    </label>
                )}
                <p className="text-[12px] text-fg-muted leading-relaxed">
                    {existing ? `Ya tiene ${existing.frames} ${existing.frames === 1 ? "cuadro" : "cuadros"}. Los nuevos van al final.`
                        : "Un storyboard es un video: todos sus cuadros van juntos acá y se ven en grilla. Cada imagen que subís es un cuadro."}
                </p>

                <div
                    onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
                    onDrop={(e) => { e.preventDefault(); setOver(false); addFiles(e.dataTransfer.files); }}
                    className={`rounded-[var(--radius-lg)] border border-dashed p-4 flex flex-col items-start gap-2 ${over ? "border-fg bg-surface-1" : "border-[var(--color-edge-strong)]"}`}>
                    <p className="text-[13px] text-fg leading-snug">Arrastrá acá las imágenes de los cuadros.</p>
                    <p className="text-[12px] text-fg-muted leading-relaxed">Entran en orden de nombre (01, 02…). Después las podés mover.</p>
                    <button onClick={() => input.current?.click()} disabled={busy} className="h-8 px-3 flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-edge bg-surface-1 text-[12px] text-fg hover:border-fg cursor-pointer"><Plus size={12} /> Elegir imágenes</button>
                    <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ""; }} />
                </div>

                {rows.length > 0 && (
                    <div className="flex flex-col gap-3">
                        <p className={`${mono} text-fg-muted`}>{rows.length} {rows.length === 1 ? "cuadro" : "cuadros"} · el texto es opcional</p>
                        {rows.map((r, i) => (
                            <div key={r.key} className="flex gap-3 rounded-[var(--radius-lg)] border border-edge bg-surface-1 p-2.5">
                                <div className="shrink-0 w-[92px]">
                                    <div className="relative">
                                        <img src={r.url} alt="" className="w-[92px] h-[92px] object-cover rounded-[var(--radius-sm)] bg-[var(--color-surface-2)]" />
                                        <span className={`${mono} absolute top-1 left-1 px-1.5 py-0.5 rounded-[3px] bg-[#131416] text-[#f3f4f3]`}>#{offset + i + 1}</span>
                                    </div>
                                    <div className="mt-1.5 flex items-center gap-1">
                                        <button onClick={() => move(i, -1)} disabled={i === 0 || busy} aria-label="Subir" className="h-6 w-6 flex items-center justify-center rounded-[var(--radius-sm)] border border-edge text-fg-muted hover:text-fg cursor-pointer disabled:opacity-30"><ArrowUp size={12} /></button>
                                        <button onClick={() => move(i, 1)} disabled={i === rows.length - 1 || busy} aria-label="Bajar" className="h-6 w-6 flex items-center justify-center rounded-[var(--radius-sm)] border border-edge text-fg-muted hover:text-fg cursor-pointer disabled:opacity-30"><ArrowDown size={12} /></button>
                                        <button onClick={() => setRows((x) => x.filter((y) => y.key !== r.key))} disabled={busy} aria-label="Quitar" className="ml-auto h-6 w-6 flex items-center justify-center rounded-[var(--radius-sm)] text-fg-muted hover:text-[var(--color-error)] cursor-pointer disabled:opacity-30"><X size={12} /></button>
                                    </div>
                                </div>
                                <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                                    <textarea value={r.caption} onChange={(e) => patch(r.key, { caption: e.target.value })} maxLength={300} rows={3} placeholder="Qué pasa en este cuadro"
                                        className="w-full px-2 py-1.5 rounded-[var(--radius-sm)] border border-edge bg-[var(--color-canvas)] text-[12px] text-fg leading-snug outline-none focus:border-fg resize-none" />
                                    <div className="flex gap-1.5">
                                        <input value={r.clip} onChange={(e) => patch(r.key, { clip: e.target.value })} maxLength={80} placeholder="Escena (ej. Clip 1)" className={`${base} flex-1 min-w-0`} />
                                        <input value={r.time} onChange={(e) => patch(r.key, { time: e.target.value })} maxLength={30} placeholder="0–3 s" className={`${base} w-[84px] shrink-0`} />
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            <div className="shrink-0 px-4 py-3 border-t border-edge flex flex-col gap-2">
                {error && <p className="text-[12px] text-[var(--color-error)]">{error}</p>}
                {!existing && <p className="text-[11px] text-fg-faint leading-relaxed">Queda interno: el cliente lo ve recién cuando lo mandás desde Entregas.</p>}
                <button onClick={submit} disabled={!ready} className="h-9 px-3 flex items-center justify-center rounded-[var(--radius-sm)] bg-fg text-[var(--color-canvas)] text-[13px] cursor-pointer disabled:opacity-40 disabled:cursor-default">
                    {busy ? `Subiendo… ${Math.round(progress * 100)}%` : existing ? `Sumar ${rows.length || ""} ${rows.length === 1 ? "cuadro" : "cuadros"}`.replace("  ", " ") : rows.length ? `Crear storyboard con ${rows.length} ${rows.length === 1 ? "cuadro" : "cuadros"}` : "Crear storyboard"}
                </button>
            </div>
        </aside>
    );
}
