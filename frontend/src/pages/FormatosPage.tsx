import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { ArrowLeft, Plus, X } from "lucide-react";
import {
    addFormat, addFormatExamples, archiveFormat, backendUrl, copyFormat, listFormats, saveFormat,
    type BrandFormat, type DeliveryItem,
} from "../lib/api";
import { useBrand } from "../lib/BrandContext";
import { cn } from "../lib/utils";
import { useConfirm } from "../lib/useConfirm";
import { accionChica, Bloque, Vacio } from "../components/workspace/Bloque";
import { Cajon } from "../components/workspace/Cajon";
import { botonLinea, botonLleno, Campo, campo } from "../components/workspace/PanelLado";

/**
 * Formatos (changes/panel-y-cerebro 4.1): la memoria visual de la marca. Cada uno es una forma de pieza que funcionó.
 * Acá no se produce nada: se mira, se ordena y se copia el pedido para Claude, que lee el formato por el conector.
 */
const ESTADO: Record<string, string> = { en_revision: "Falta aprobarla", cambios: "Con cambios pedidos", aprobada: "Aprobada" };
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

interface Draft { id: string | null; version: number; name: string; purpose: string; needs: string; recipe: string; link: string; shared: boolean; examples: DeliveryItem[]; files: File[] }
const blank: Draft = { id: null, version: 0, name: "", purpose: "", needs: "", recipe: "", link: "", shared: false, examples: [], files: [] };
const draftOf = (f: BrandFormat): Draft => ({ id: f.id, version: f.version, name: f.name, purpose: f.purpose || "", needs: f.needs.join("\n"), recipe: f.recipe || "", link: f.link || "", shared: f.shared, examples: f.examples, files: [] });

/** El ejemplo. El video se mueve solo mientras se ve en pantalla, sin sonido; con `controls` se puede escuchar. */
function Ejemplo({ item, controls, className }: { item?: DeliveryItem; controls?: boolean; className?: string }) {
    const ref = useRef<HTMLVideoElement>(null);
    useEffect(() => {
        const v = ref.current;
        if (!v || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) v.play().catch(() => {}); else v.pause(); }, { threshold: 0.25 });
        io.observe(v);
        return () => io.disconnect();
    }, [item?.id]);
    if (!item) return <span className={cn("flex items-center justify-center p-4 text-center text-[13px] text-fg-muted", className)}>Falta un ejemplo</span>;
    if (item.kind !== "video") return <img src={backendUrl(item.view || item.url)} alt="" loading="lazy" className={cn(className, "object-contain")} />;
    return <video key={item.id} ref={ref} src={backendUrl(item.preview || item.url)} poster={item.poster ? backendUrl(item.poster) : undefined} muted loop playsInline preload="none" controls={controls} className={className} />;
}

export function FormatosPage() {
    const { activeBrand } = useBrand();
    return activeBrand ? <Formatos key={activeBrand.id} brandId={activeBrand.id} brandName={activeBrand.name} /> : null;
}

function Formatos({ brandId, brandName }: { brandId: string; brandName: string }) {
    const [data, setData] = useState<{ own: BrandFormat[]; others: BrandFormat[] } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [draft, setDraft] = useState<Draft | null>(null);
    const [old, setOld] = useState(false);
    const [dialog, ask] = useConfirm();
    const [params, setParams] = useSearchParams();
    const id = params.get("id");

    const load = useCallback(async () => { setData(await listFormats(brandId)); }, [brandId]);
    useEffect(() => {
        let on = true;
        listFormats(brandId).then((d) => on && setData(d)).catch((e) => on && setError(e.message));
        return () => { on = false; };
    }, [brandId]);

    const run = async (fn: () => Promise<unknown>) => {
        setError(null);
        try { await fn(); return true; } catch (e) { setError((e as Error).message); return false; }
    };
    const open = (to: string | null) => { setError(null); setParams(to ? { id: to } : {}); };

    const save = async (d: Draft) => {
        const c = { name: d.name, purpose: d.purpose, needs: d.needs.split("\n"), recipe: d.recipe, link: d.link, shared: d.shared };
        let saved: BrandFormat | null = null;
        const ok = await run(async () => {
            saved = d.id ? await saveFormat(brandId, d.id, d.version, { ...c, examples: d.examples.map((e) => e.id) }) : await addFormat(brandId, c);
            if (d.files.length) saved = await addFormatExamples(brandId, saved.id, d.files);
        });
        const f = saved as BrandFormat | null;
        // El texto se guardó pero falló el archivo: se sigue desde ahí, sin crear otro igual.
        if (!ok && f) { await run(load); setDraft(null); open(f.id); setError("El formato se guardó, pero el ejemplo no se pudo subir. Probá de nuevo con Editar."); return; }
        if (ok && f) { await run(load); setDraft(null); open(f.id); }
    };

    const own = data?.own.filter((f) => !f.archived) ?? [];
    const gone = data?.own.filter((f) => f.archived) ?? [];
    const one = id ? data?.own.find((f) => f.id === id) : undefined;
    const grid = "grid gap-x-4 gap-y-7 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5";
    const card = (f: BrandFormat) => (
        <button key={f.id} onClick={() => open(f.id)} className="group block self-start text-left cursor-pointer">
            <span className="block aspect-[9/16] rounded-[8px] overflow-hidden bg-[var(--color-surface-2)]"><Ejemplo item={f.examples[0]} className="w-full h-full object-cover" /></span>
            <span className="mt-2.5 block text-[15.5px] font-medium text-fg group-hover:underline underline-offset-2">{f.name}</span>
            {f.purpose && <span className="mt-0.5 block text-[13.5px] leading-snug text-fg-muted">{f.purpose}</span>}
            {!!f.pieces.length && <span className="mt-1 block text-[13px] text-fg">{plural(f.pieces.length, "pieza hecha", "piezas hechas")}</span>}
        </button>
    );

    return (
        <div className="md:h-full md:overflow-y-auto">
            {dialog}
            <div className="mx-auto max-w-[1240px] px-5 py-7 md:px-10 md:py-10">
                {one ? (
                    <Ficha f={one} brandName={brandName} error={error} onBack={() => open(null)} onEdit={() => { setError(null); setDraft(draftOf(one)); }}
                        onArchive={() => run(async () => { await archiveFormat(brandId, one.id, !one.archived); await load(); if (!one.archived) open(null); })} />
                ) : (
                    <>
                        <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
                            <div className="flex-1 min-w-[240px]">
                                <h1 className="text-[32px] leading-[1.1] text-fg">Formatos</h1>
                                <p className="mt-2 text-[15px] text-fg-muted">Las formas en que esta marca cuenta las cosas. Elegí una y pedísela a Claude.</p>
                            </div>
                            {!!own.length && <button className={botonLinea} onClick={() => { setError(null); setDraft(blank); }}><Plus size={15} className="mr-1.5" /> Sumar uno</button>}
                        </div>
                        {error && !draft && <p role="alert" className="mt-4 text-[13.5px] text-[var(--color-error)]">{error}</p>}
                        {!data && !error && <p className="mt-8 text-[14px] text-fg-muted">Cargando…</p>}
                        {data && id && !one && <p className="mt-6 text-[14px] text-fg-muted">Ese formato no es de {brandName}.</p>}
                        {data && !own.length && (
                            <div className="mt-7 border-t border-edge">
                                <Vacio titulo="Todavía no hay ninguno." texto="Cuando una pieza salga bien, guardala como formato desde Entregas. También podés subir un ejemplo que te guste.">
                                    <button className={botonLinea} onClick={() => setDraft(blank)}>Sumar el primero</button>
                                </Vacio>
                            </div>
                        )}
                        {!!own.length && <div className={cn(grid, "mt-7 pt-6 border-t border-edge")}>{own.map(card)}</div>}
                        {!!data?.others.length && (
                            <div className="mt-10">
                                <Bloque title="De otras marcas" count={data.others.length}>
                                    <div className={grid}>
                                        {data.others.map((f) => (
                                            <div key={f.id}>
                                                <span className="block aspect-[9/16] rounded-[8px] overflow-hidden bg-[var(--color-surface-2)]"><Ejemplo item={f.examples[0]} className="w-full h-full object-cover" /></span>
                                                <p className="mt-2.5 text-[15.5px] font-medium text-fg">{f.name}</p>
                                                <p className="mt-0.5 mb-2.5 text-[13.5px] leading-snug text-fg-muted">{f.purpose ? `${f.purpose} ` : ""}De {f.brandName}.</p>
                                                <button className={botonLinea} onClick={() => run(async () => { const c = await copyFormat(brandId, f.id); await load(); open(c.id); })}>Sumar a {brandName}</button>
                                            </div>
                                        ))}
                                    </div>
                                </Bloque>
                            </div>
                        )}
                        {!!gone.length && (
                            <div className="mt-10">
                                <Bloque title="Archivados" count={gone.length} action={<button className={accionChica} onClick={() => setOld(!old)}>{old ? "No mostrarlos" : "Verlos"}</button>}>
                                    {old && <div className={grid}>{gone.map(card)}</div>}
                                </Bloque>
                            </div>
                        )}
                    </>
                )}
            </div>

            {draft && (
                <Cajon title={draft.id ? "Editar formato" : "Nuevo formato"} start={draft} ask={ask} error={error} onClose={() => { setError(null); setDraft(null); }}
                    ready={(d) => !!d.name.trim()} save={save}>
                    {(d, set) => (
                        <div className="grid gap-4">
                            <Campo label="Nombre"><input autoFocus={!d.id} className={campo} value={d.name} maxLength={80} placeholder="Historia con personaje" onChange={(e) => set({ name: e.target.value })} /></Campo>
                            <div>
                                <span className="block mb-1.5 text-[12.5px] text-fg-muted">Ejemplo</span>
                                <div className="flex flex-wrap gap-2">
                                    {d.examples.map((x) => (
                                        <Mini key={x.id} src={backendUrl(x.poster || x.view || x.url)} onRemove={() => set({ examples: d.examples.filter((y) => y.id !== x.id) })} />
                                    ))}
                                    {d.files.map((x, n) => <Mini key={`${x.name}-${n}`} name={x.name} onRemove={() => set({ files: d.files.filter((_, i) => i !== n) })} />)}
                                    <label className="w-[72px] h-[128px] flex flex-col items-center justify-center gap-1 rounded-[6px] border border-edge text-[12px] text-fg-muted hover:text-fg hover:border-fg cursor-pointer focus-within:border-fg">
                                        <Plus size={15} /> Subir
                                        <input type="file" multiple accept="image/*,video/*" className="sr-only" onChange={(e) => { set({ files: [...d.files, ...Array.from(e.target.files || [])] }); e.target.value = ""; }} />
                                    </label>
                                </div>
                            </div>
                            <Campo label="Para qué sirve"><textarea rows={2} className={cn(campo, "resize-y leading-normal")} value={d.purpose} maxLength={400} onChange={(e) => set({ purpose: e.target.value })} /></Campo>
                            <Campo label="Qué hace falta, una cosa por renglón"><textarea rows={3} className={cn(campo, "resize-y leading-normal")} value={d.needs} onChange={(e) => set({ needs: e.target.value })} /></Campo>
                            <Campo label="Cómo se hace"><textarea rows={7} placeholder="Qué pasa primero, qué pasa después y cómo termina" className={cn(campo, "resize-y leading-normal")} value={d.recipe} maxLength={8000} onChange={(e) => set({ recipe: e.target.value })} /></Campo>
                            <Campo label="De dónde salió la idea"><input type="url" placeholder="https://" className={campo} value={d.link} maxLength={1000} onChange={(e) => set({ link: e.target.value })} /></Campo>
                            <label className="flex items-center gap-2.5 text-[14px] text-fg cursor-pointer"><input type="checkbox" checked={d.shared} onChange={(e) => set({ shared: e.target.checked })} /> Les puede servir a otras marcas</label>
                        </div>
                    )}
                </Cajon>
            )}
        </div>
    );
}

function Mini({ src, name, onRemove }: { src?: string; name?: string; onRemove: () => void }) {
    return (
        <span className="relative w-[72px] h-[128px] rounded-[6px] overflow-hidden bg-[var(--color-surface-2)] flex items-center justify-center">
            {src ? <img src={src} alt="" className="w-full h-full object-cover" /> : <span className="px-1.5 text-center text-[11px] text-fg-muted break-all line-clamp-4">{name}</span>}
            <button type="button" aria-label="Sacar este ejemplo" onClick={onRemove} className="absolute top-1 right-1 w-6 h-6 flex items-center justify-center rounded-full bg-[var(--color-canvas)] text-fg cursor-pointer"><X size={13} /></button>
        </span>
    );
}

function Ficha({ f, brandName, error, onBack, onEdit, onArchive }: { f: BrandFormat; brandName: string; error: string | null; onBack: () => void; onEdit: () => void; onArchive: () => void }) {
    const [n, setN] = useState(0);
    const [copied, setCopied] = useState<"si" | "no" | null>(null);
    const order = `Quiero una pieza para ${brandName} con el formato «${f.name}» de Coevo Studio. Leé primero la marca y el formato en Studio. Preguntame qué quiero contar, proponeme el guion y decime cuánto cuesta antes de producir. Cuando esté, subila a Entregas con ese formato.`;
    const copy = async () => { try { await navigator.clipboard.writeText(order); setCopied("si"); } catch { setCopied("no"); } };
    const row = (title: string, children: React.ReactNode) => (
        <div className="py-4 border-t border-edge grid gap-1 sm:gap-5 sm:grid-cols-[140px_minmax(0,1fr)]">
            <h2 className="text-[14px] text-fg-muted">{title}</h2>
            <div className="text-[15px] leading-normal text-fg">{children}</div>
        </div>
    );
    return (
        <>
            <button onClick={onBack} className="mb-6 flex items-center gap-1.5 text-[14px] text-fg-muted hover:text-fg cursor-pointer"><ArrowLeft size={15} /> Formatos</button>
            <div className="grid gap-8 md:gap-12 md:grid-cols-[300px_minmax(0,1fr)]">
                <div className="max-w-[300px] w-full">
                    <span className="block rounded-[10px] overflow-hidden bg-[var(--color-surface-2)]"><Ejemplo item={f.examples[n] ?? f.examples[0]} controls className={cn("w-full", !f.examples.length && "aspect-[9/16]")} /></span>
                    {f.examples.length > 1 && (
                        <div className="mt-2 flex flex-wrap gap-2">
                            {f.examples.map((e, i) => (
                                <button key={e.id} aria-label={`Ejemplo ${i + 1}`} aria-pressed={i === n} onClick={() => setN(i)} className={cn("w-12 h-16 rounded-[4px] overflow-hidden cursor-pointer border", i === n ? "border-fg" : "border-transparent")}>
                                    <img src={backendUrl(e.poster || e.view || e.url)} alt="" className="w-full h-full object-cover" />
                                </button>
                            ))}
                        </div>
                    )}
                </div>
                <div className="max-w-[680px]">
                    <h1 className="text-[32px] leading-[1.1] text-fg">{f.name}</h1>
                    {f.purpose && <p className="mt-3 text-[18px] leading-snug text-fg">{f.purpose}</p>}
                    {f.archived ? <div className="mt-6 flex items-center gap-3"><button className={botonLleno} onClick={onArchive}>Volver a usarlo</button><span className="text-[13.5px] text-fg-muted">Está archivado.</span></div> : (
                        <>
                            <div className="mt-6 flex flex-wrap items-center gap-2">
                                <button className={botonLleno} onClick={copy}>{copied === "si" ? "Copiado" : "Copiar pedido para Claude"}</button>
                                <button className={botonLinea} onClick={onEdit}>Editar</button>
                                <button className="ml-2 text-[13px] text-fg-muted hover:text-fg cursor-pointer" onClick={onArchive}>Archivar</button>
                            </div>
                            {copied === "si" && <p role="status" className="mt-2.5 text-[13.5px] text-fg-muted">Pegalo en un chat de Claude conectado a Studio.</p>}
                            {copied === "no" && <textarea readOnly rows={5} aria-label="Pedido para copiar" className={cn(campo, "mt-3 leading-normal")} value={order} onFocus={(e) => e.target.select()} />}
                        </>
                    )}
                    {error && <p role="alert" className="mt-3 text-[13.5px] text-[var(--color-error)]">{error}</p>}
                    <div className="mt-7">
                        {!!f.needs.length && row("Qué hace falta", f.needs.length === 1 ? f.needs[0] : <ul className="grid gap-1">{f.needs.map((x) => <li key={x}>{x}</li>)}</ul>)}
                        {f.recipe ? row("Cómo se hace", <p className="whitespace-pre-wrap">{f.recipe}</p>) : !f.archived && row("Cómo se hace", <button className="text-fg-muted hover:text-fg cursor-pointer" onClick={onEdit}>Falta escribirlo</button>)}
                        {f.link && row("De dónde salió", <a href={f.link} target="_blank" rel="noreferrer" className="text-fg underline underline-offset-2 break-all">{f.link.replace(/^https:\/\/(www\.)?/, "")}</a>)}
                        {!!f.pieces.length && row("Piezas hechas", (
                            <ul className="grid gap-3">
                                {f.pieces.map((p) => (
                                    <li key={p.id}>
                                        <Link to={`/dashboard/entregas?id=${p.id}`} className="text-fg underline-offset-2 hover:underline">{p.title}</Link>
                                        <span className="text-fg-muted"> · {ESTADO[p.status] ?? p.status}</span>
                                        {p.results && <p className="text-[14px] text-fg-muted whitespace-pre-wrap">{p.results}</p>}
                                    </li>
                                ))}
                            </ul>
                        ))}
                    </div>
                </div>
            </div>
        </>
    );
}
