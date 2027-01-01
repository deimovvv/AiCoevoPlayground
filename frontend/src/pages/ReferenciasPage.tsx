import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { ArrowLeft, Plus } from "lucide-react";
import { addReference, listFormats, listReferences, saveReference, type BrandFormat, type BrandReference } from "../lib/api";
import { useBrand } from "../lib/BrandContext";
import { cn } from "../lib/utils";
import { useConfirm } from "../lib/useConfirm";
import { accionChica, Bloque, Vacio } from "../components/workspace/Bloque";
import { Cajon } from "../components/workspace/Cajon";
import { Ejemplo } from "../components/workspace/Ejemplo";
import { botonLinea, botonLleno, Campo, campo } from "../components/workspace/PanelLado";

/**
 * Referencias (changes/panel-y-cerebro 4.1.e): lo que guardamos de Instagram, Pinterest o donde sea, con qué le miramos.
 * Es material de otros: se estudia, no se publica. Claude las lee y las suma por el conector.
 */
interface Draft { id: string | null; version: number; what: string; why: string; source: string; link: string; formatId: string; file: File | null }
const blank: Draft = { id: null, version: 0, what: "", why: "", source: "", link: "", formatId: "", file: null };
const draftOf = (r: BrandReference): Draft => ({ id: r.id, version: r.version, what: r.what, why: r.why || "", source: r.source || "", link: r.link || "", formatId: r.formatId || "", file: null });

export function ReferenciasPage() {
    const { activeBrand } = useBrand();
    return activeBrand ? <Referencias key={activeBrand.id} brandId={activeBrand.id} brandName={activeBrand.name} /> : null;
}

function Referencias({ brandId, brandName }: { brandId: string; brandName: string }) {
    const [refs, setRefs] = useState<BrandReference[] | null>(null);
    const [formats, setFormats] = useState<BrandFormat[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [draft, setDraft] = useState<Draft | null>(null);
    const [old, setOld] = useState(false);
    const [dialog, ask] = useConfirm();
    const [params, setParams] = useSearchParams();
    const id = params.get("id");

    const load = useCallback(async () => { setRefs(await listReferences(brandId)); }, [brandId]);
    useEffect(() => {
        let on = true;
        listReferences(brandId).then((r) => on && setRefs(r)).catch((e) => on && setError(e.message));
        // Sin la lista de formatos la pantalla anda igual: sólo no se puede elegir a cuál se parece.
        listFormats(brandId).then((f) => on && setFormats(f.own.filter((x) => !x.archived))).catch(() => {});
        return () => { on = false; };
    }, [brandId]);

    const run = async (fn: () => Promise<unknown>) => {
        setError(null);
        try { await fn(); return true; } catch (e) { setError((e as Error).message); return false; }
    };
    const open = (to: string | null) => { setError(null); setParams(to ? { id: to } : {}); };
    const save = async (d: Draft) => {
        const c = { what: d.what, why: d.why, source: d.source, link: d.link, formatId: d.formatId };
        let saved = "";
        if (!(await run(async () => { saved = (d.id ? await saveReference(brandId, d.id, d.version, c) : await addReference(brandId, d.file!, c)).id; }))) return;
        await run(load); setDraft(null); open(saved);
    };

    const own = refs?.filter((r) => !r.archived) ?? [];
    const gone = refs?.filter((r) => r.archived) ?? [];
    const one = id ? refs?.find((r) => r.id === id) : undefined;
    const grid = cn("grid gap-x-4 gap-y-7 grid-cols-2 sm:grid-cols-3", one ? "md:grid-cols-2 xl:grid-cols-3" : "lg:grid-cols-4 xl:grid-cols-5");
    const card = (r: BrandReference) => (
        <button key={r.id} onClick={() => open(r.id === id ? null : r.id)} aria-pressed={r.id === id} className="group block self-start text-left cursor-pointer">
            <span className={cn("block aspect-[9/16] rounded-[8px] overflow-hidden bg-[var(--color-surface-2)]", r.id === id && "outline outline-2 outline-offset-2 outline-fg")}>
                <Ejemplo item={r.item} className="w-full h-full object-cover" />
            </span>
            <span className="mt-2.5 block text-[15.5px] leading-snug font-medium text-fg group-hover:underline underline-offset-2">{r.what}</span>
            {r.source && <span className="mt-0.5 block text-[13.5px] text-fg-muted">{r.source}</span>}
        </button>
    );

    return (
        <div className="md:h-full md:overflow-y-auto">
            {dialog}
            <div className="mx-auto max-w-[1240px] px-5 py-7 md:px-10 md:py-10">
                {/* En el celular, la elegida ocupa la pantalla; en la compu se abre al lado de la galería. */}
                <div className={cn("flex-wrap items-end gap-x-6 gap-y-4", one ? "hidden md:flex" : "flex")}>
                    <div className="flex-1 min-w-[240px]">
                        <h1 className="text-[32px] leading-[1.1] text-fg">Referencias</h1>
                        <p className="mt-2 text-[15px] text-fg-muted">Lo que guardamos de Instagram y Pinterest, acá adentro. Cada una dice qué le miramos.</p>
                    </div>
                    {!!own.length && <button className={botonLinea} onClick={() => { setError(null); setDraft(blank); }}><Plus size={15} className="mr-1.5" /> Sumar una</button>}
                </div>
                {error && !draft && <p role="alert" className="mt-4 text-[13.5px] text-[var(--color-error)]">{error}</p>}
                {!refs && !error && <p className="mt-8 text-[14px] text-fg-muted">Cargando…</p>}
                {refs && id && !one && <p className="mt-6 text-[14px] text-fg-muted">Esa referencia no es de {brandName}.</p>}
                {refs && !own.length && !one && (
                    <div className="mt-7 border-t border-edge">
                        <Vacio titulo="Todavía no hay ninguna." texto="Subí un video o una imagen que te haya gustado y decí qué le mirás. También se lo podés pedir a Claude.">
                            <button className={botonLinea} onClick={() => setDraft(blank)}>Sumar la primera</button>
                        </Vacio>
                    </div>
                )}
                <div className={cn(one && "md:mt-7 md:pt-6 md:border-t md:border-edge grid gap-10 md:grid-cols-[minmax(0,1fr)_300px] lg:grid-cols-[minmax(0,1fr)_340px] items-start")}>
                    <div className={cn(one && "hidden md:block")}>
                        {!!own.length && <div className={cn(grid, !one && "mt-7 pt-6 border-t border-edge")}>{own.map(card)}</div>}
                        {!!gone.length && (
                            <div className="mt-10">
                                <Bloque title="Archivadas" count={gone.length} action={<button className={accionChica} onClick={() => setOld(!old)}>{old ? "No mostrarlas" : "Verlas"}</button>}>
                                    {old && <div className={grid}>{gone.map(card)}</div>}
                                </Bloque>
                            </div>
                        )}
                    </div>
                    {one && (
                        <Detalle key={one.id} r={one} onBack={() => open(null)} onEdit={() => { setError(null); setDraft(draftOf(one)); }}
                            onArchive={() => run(async () => { await saveReference(brandId, one.id, one.version, { archived: !one.archived }); await load(); if (!one.archived) open(null); })} />
                    )}
                </div>
            </div>

            {draft && (
                <Cajon title={draft.id ? "Editar referencia" : "Nueva referencia"} start={draft} ask={ask} error={error} onClose={() => { setError(null); setDraft(null); }}
                    ready={(d) => !!d.what.trim() && !!(d.id || d.file)} save={save}>
                    {(d, set) => (
                        <div className="grid gap-4">
                            {!d.id && (
                                <label className="flex items-center gap-3 rounded-[var(--radius-md)] border border-edge px-3 py-3 text-[14px] text-fg hover:border-fg cursor-pointer focus-within:border-fg">
                                    <Plus size={16} className="shrink-0" /> <span className="min-w-0 truncate">{d.file ? d.file.name : "Elegir el video o la imagen"}</span>
                                    <input type="file" accept="image/*,video/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) set({ file: f }); e.target.value = ""; }} />
                                </label>
                            )}
                            <Campo label="Qué le miramos"><input className={campo} value={d.what} maxLength={160} placeholder="Toma fija desde arriba" onChange={(e) => set({ what: e.target.value })} /></Campo>
                            <Campo label="Para qué nos sirve"><textarea rows={3} className={cn(campo, "resize-y leading-normal")} value={d.why} maxLength={600} onChange={(e) => set({ why: e.target.value })} /></Campo>
                            <Campo label="De quién es"><input className={campo} value={d.source} maxLength={120} placeholder="La cuenta, o Pinterest" onChange={(e) => set({ source: e.target.value })} /></Campo>
                            <Campo label="Link"><input type="url" placeholder="https://" className={campo} value={d.link} maxLength={1000} onChange={(e) => set({ link: e.target.value })} /></Campo>
                            {!!formats.length && (
                                <Campo label="Se parece a nuestro formato">
                                    <select className={campo} value={formats.some((f) => f.id === d.formatId) ? d.formatId : ""} onChange={(e) => set({ formatId: e.target.value })}>
                                        <option value="">A ninguno</option>
                                        {formats.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                                    </select>
                                </Campo>
                            )}
                        </div>
                    )}
                </Cajon>
            )}
        </div>
    );
}

function Detalle({ r, onBack, onEdit, onArchive }: { r: BrandReference; onBack: () => void; onEdit: () => void; onArchive: () => void }) {
    const top = useRef<HTMLElement>(null);
    // En el celular reemplaza a la galería: arranca desde arriba.
    useEffect(() => { if (window.innerWidth < 768) top.current?.scrollIntoView({ block: "start" }); }, []);
    return (
        <aside ref={top} className="scroll-mt-20 md:sticky md:top-6">
            <button onClick={onBack} className="mb-5 md:hidden flex items-center gap-1.5 text-[14px] text-fg-muted hover:text-fg cursor-pointer"><ArrowLeft size={15} /> Referencias</button>
            <span className="block max-w-[300px] md:max-w-none md:w-[min(100%,calc((100vh-360px)*9/16))] md:min-w-[200px] rounded-[10px] overflow-hidden bg-[var(--color-surface-2)]"><Ejemplo item={r.item} controls className="w-full" /></span>
            <h2 className="mt-5 text-[22px] leading-tight text-fg">{r.what}</h2>
            {(r.source || r.link) && (
                <p className="mt-1 text-[14px] text-fg-muted">
                    {r.source}{r.source && r.link && " · "}
                    {r.link && <a href={r.link} target="_blank" rel="noreferrer" className="text-fg underline underline-offset-2">Ver el original</a>}
                </p>
            )}
            {r.why && <p className="mt-3 text-[15px] leading-normal text-fg whitespace-pre-wrap">{r.why}</p>}
            {r.formatName && <p className="mt-3 text-[15px] leading-normal text-fg">Se parece a nuestro formato «{r.formatName}».</p>}
            <div className="mt-4 flex flex-wrap items-center gap-2">
                {r.archived ? <button className={botonLleno} onClick={onArchive}>Volver a mostrarla</button> : (
                    <>
                        {r.formatName && <Link className={botonLleno} to={`/dashboard/formatos?id=${r.formatId}`}>Ver ese formato</Link>}
                        <button className={botonLinea} onClick={onEdit}>Editar</button>
                        <button className="ml-2 text-[13px] text-fg-muted hover:text-fg cursor-pointer" onClick={onArchive}>Archivar</button>
                    </>
                )}
            </div>
        </aside>
    );
}
