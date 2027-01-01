import { useState } from "react";
import { useSearchParams } from "react-router";
import { ArrowLeft, Plus, X } from "lucide-react";
import { backendUrl, deleteMoodboard, deleteMoodboardBoard, importPinterest, uploadMoodboard, type Brand, type MoodboardItem } from "../../lib/api";
import { useBrand } from "../../lib/BrandContext";
import { useConfirm } from "../../lib/useConfirm";
import { cn } from "../../lib/utils";
import { Vacio } from "../../components/workspace/Bloque";
import { Cajon } from "../../components/workspace/Cajon";
import { botonLinea, botonLleno, Campo, campo } from "../../components/workspace/PanelLado";
import { ReferenciasTitulo } from "../../components/workspace/ReferenciasTitulo";

/**
 * Moodboards de la marca (changes/panel-y-cerebro 4.1.g): muchas imágenes que juntas marcan un clima. Son los mismos que
 * usan las campañas y que Claude lee en `ver_marca`: acá se traen de Pinterest, se miran y se curan.
 */
interface Draft { url: string; name: string; files: File[] }
const SUELTAS = "Sueltas";      // las que se cargaron antes sin nombre de tablero
const fotos = (n: number) => `${n} ${n === 1 ? "imagen" : "imágenes"}`;

export function Moodboards({ brand }: { brand: Brand }) {
    const { refreshBrands } = useBrand();
    const [params, setParams] = useSearchParams();
    const [dialog, ask] = useConfirm();
    const [draft, setDraft] = useState<Draft | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const [note, setNote] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    const boards = new Map<string, MoodboardItem[]>();
    for (const m of brand.moodboards || []) boards.set(m.board ?? "", [...(boards.get(m.board ?? "") ?? []), m]);
    const keys = [...boards.keys()].sort((a, b) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b)));
    const wanted = params.get("tablero");
    const key = wanted === null ? null : keys.find((k) => k === wanted) ?? null;
    const items = key === null ? [] : boards.get(key)!;
    const from = items.find((m) => m.source)?.source;
    const source = from && (/^https?:/.test(from) ? from : `https://${from}`);

    const open = (k: string | null) => { setNote(null); setError(null); setParams(k === null ? { ver: "moodboards" } : { ver: "moodboards", tablero: k }); };
    const run = async (label: string, fn: () => Promise<string | void>) => {
        setBusy(label); setNote(null); setError(null);
        try { setNote((await fn()) || null); return true; } catch (e) { setError((e as Error).message); return false; } finally { await refreshBrands().catch(() => {}); setBusy(null); }
    };
    const bring = async (url: string, board?: string) => {
        const r = await importPinterest(brand.id, { url, board, dest: "moodboard" });
        return { board: r.board, text: [r.added ? `${r.added === 1 ? "Llegó" : "Llegaron"} ${fotos(r.added)}.` : "Ya estaba al día.", r.failed ? `${fotos(r.failed)} no se ${r.failed === 1 ? "pudo" : "pudieron"} bajar.` : ""].join(" ").trim() };
    };
    // De a una: cada imagen se guarda en la ficha de la marca, y dos a la vez se pisarían.
    const upload = async (files: File[], board: string) => { for (const f of files) await uploadMoodboard(brand.id, board || f.name, f, `Moodboard · ${board || "suelta"}`, board); };
    const save = async (d: Draft) => {
        let name = d.name.trim();
        const ok = await run("nuevo", async () => {
            let text = "";
            if (d.url.trim()) { const r = await bring(d.url.trim(), name || undefined); name = r.board; text = r.text; }
            await upload(d.files, name);
            return text;
        });
        if (ok) { setDraft(null); setParams({ ver: "moodboards", tablero: name }); }
    };

    return (
        <div className="md:h-full md:overflow-y-auto">
            {dialog}
            <div className="mx-auto max-w-[1240px] px-5 py-7 md:px-10 md:py-10">
                {key === null ? (
                    <>
                        <ReferenciasTitulo on="moodboards" texto="Muchas imágenes que juntas marcan un clima. Las campañas y Claude los usan."
                            accion={!!keys.length && <button className={botonLinea} onClick={() => { setError(null); setDraft({ url: "", name: "", files: [] }); }}><Plus size={15} className="mr-1.5" /> Sumar uno</button>} />
                        {wanted !== null && <p className="mt-6 text-[14px] text-fg-muted">Ese moodboard no está en {brand.name}.</p>}
                        {!keys.length ? (
                            <div className="mt-3">
                                <Vacio titulo="Todavía no hay ninguno." texto="Pegá el link de un tablero público de Pinterest y quedan sus imágenes acá.">
                                    <button className={botonLinea} onClick={() => setDraft({ url: "", name: "", files: [] })}>Sumar el primero</button>
                                </Vacio>
                            </div>
                        ) : (
                            <div className="mt-7 grid gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
                                {keys.map((k) => {
                                    const xs = boards.get(k)!;
                                    return (
                                        <button key={k} onClick={() => open(k)} className="group block self-start text-left cursor-pointer">
                                            <span className={cn("grid gap-1 aspect-[4/3] rounded-[8px] overflow-hidden", xs.length > 2 ? "grid-cols-3 grid-rows-2" : xs.length === 2 && "grid-cols-2")}>
                                                {xs.slice(0, xs.length > 2 ? 3 : xs.length).map((m, n) => <img key={m.id} src={backendUrl(m.imageUrl)} alt="" loading="lazy" className={cn("w-full h-full min-h-0 object-cover bg-[var(--color-surface-2)]", xs.length > 2 && !n && "col-span-2 row-span-2")} />)}
                                            </span>
                                            <span className="mt-2.5 block text-[15.5px] font-medium text-fg group-hover:underline underline-offset-2">{k || SUELTAS}</span>
                                            <span className="mt-0.5 block text-[13.5px] text-fg-muted">{fotos(xs.length)}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </>
                ) : (
                    <>
                        <button onClick={() => open(null)} className="mb-6 flex items-center gap-1.5 text-[14px] text-fg-muted hover:text-fg cursor-pointer"><ArrowLeft size={15} /> Moodboards</button>
                        <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
                            <div className="flex-1 min-w-[200px]">
                                <h1 className="text-[32px] leading-[1.1] text-fg">{key || SUELTAS}</h1>
                                <p className="mt-2 text-[15px] text-fg-muted">{fotos(items.length)}{source && <> · <a href={source} target="_blank" rel="noreferrer" className="text-fg underline underline-offset-2">Ver en Pinterest</a></>}</p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                {source && <button className={botonLleno} disabled={!!busy} onClick={() => run("traer", async () => (await bring(source, key)).text)}>{busy === "traer" ? "Trayendo…" : "Traer las nuevas"}</button>}
                                <label className={cn(botonLinea, "focus-within:border-fg", busy && "opacity-40 pointer-events-none")}>{busy === "subir" ? "Subiendo…" : "Subir imágenes"}
                                    <input type="file" multiple accept="image/*" className="sr-only" disabled={!!busy} onChange={(e) => { const fs = Array.from(e.target.files || []); e.target.value = ""; if (fs.length) run("subir", () => upload(fs, key)); }} />
                                </label>
                                {key && <button className="ml-2 text-[13px] text-fg-muted hover:text-fg cursor-pointer disabled:opacity-40" disabled={!!busy} onClick={async () => {
                                    if (await ask({ title: `¿Borrar «${key}» de Studio?`, body: `Se borran sus ${fotos(items.length)}. En Pinterest no cambia nada.`, confirm: "Borrar", danger: true }) !== true) return;
                                    if (await run("borrar", () => deleteMoodboardBoard(brand.id, key))) open(null);
                                }}>Borrar</button>}
                            </div>
                        </div>
                        {note && <p role="status" className="mt-4 text-[13.5px] text-fg">{note}</p>}
                        {error && <p role="alert" className="mt-4 text-[13.5px] text-[var(--color-error)]">{error}</p>}
                        <div className="mt-7 pt-6 border-t border-edge columns-2 md:columns-3 xl:columns-4 gap-4">
                            {items.map((m) => (
                                <div key={m.id} className="group relative mb-4 break-inside-avoid rounded-[8px] overflow-hidden bg-[var(--color-surface-2)]">
                                    <a href={backendUrl(m.imageUrl)} target="_blank" rel="noreferrer" aria-label="Abrir la imagen"><img src={backendUrl(m.imageUrl)} alt="" loading="lazy" className="block w-full" /></a>
                                    <button aria-label="Sacar esta imagen" disabled={!!busy} className="absolute top-2 right-2 w-8 h-8 flex items-center justify-center rounded-full bg-[var(--color-canvas)] text-fg cursor-pointer md:opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                                        onClick={async () => { if (await ask({ title: "¿Borrar esta imagen de Studio?", confirm: "Borrar", danger: true }) === true && await run("sacar", () => deleteMoodboard(brand.id, m.id)) && items.length === 1) open(null); }}><X size={15} /></button>
                                </div>
                            ))}
                        </div>
                    </>
                )}
            </div>

            {draft && (
                <Cajon title="Nuevo moodboard" start={draft} ask={ask} error={error} onClose={() => { setError(null); setDraft(null); }}
                    ready={(d) => !!d.url.trim() || (!!d.name.trim() && !!d.files.length)} save={save}>
                    {(d, set) => (
                        <div className="grid gap-4">
                            <Campo label="Link del tablero de Pinterest"><input autoFocus type="url" placeholder="https://pinterest.com/cuenta/tablero" className={campo} value={d.url} onChange={(e) => set({ url: e.target.value })} /></Campo>
                            <p className="-mt-2 text-[13px] leading-normal text-fg-muted">Tiene que ser público. Llegan las últimas 25 imágenes; después sumás las nuevas con un botón.</p>
                            <Campo label={d.url.trim() ? "Nombre (si no, el de Pinterest)" : "Nombre"}><input className={campo} value={d.name} maxLength={80} placeholder="Luz de oficina" onChange={(e) => set({ name: e.target.value })} /></Campo>
                            <label className="flex items-center gap-3 rounded-[var(--radius-md)] border border-edge px-3 py-3 text-[14px] text-fg hover:border-fg cursor-pointer focus-within:border-fg">
                                <Plus size={16} className="shrink-0" /> {d.files.length ? fotos(d.files.length) : "O subir imágenes tuyas"}
                                <input type="file" multiple accept="image/*" className="sr-only" onChange={(e) => { set({ files: [...d.files, ...Array.from(e.target.files || [])] }); e.target.value = ""; }} />
                            </label>
                        </div>
                    )}
                </Cajon>
            )}
        </div>
    );
}
