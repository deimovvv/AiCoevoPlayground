import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { ArrowLeft, Check, Plus } from "lucide-react";
import { addReference, backendUrl, deleteMoodboard, importPinterest, listFormats, listReferences, moveReferences, renameReferenceFolder, saveReference, uploadMoodboard, type Brand, type BrandFormat, type BrandReference } from "../lib/api";
import { useBrand } from "../lib/BrandContext";
import { cn } from "../lib/utils";
import { useConfirm } from "../lib/useConfirm";
import { Vacio } from "../components/workspace/Bloque";
import { Cajon } from "../components/workspace/Cajon";
import { Ejemplo } from "../components/workspace/Ejemplo";
import { botonLinea, Campo, campo } from "../components/workspace/PanelLado";
import { BASE, carpetasDe, cuenta, juntar, SIN_ORDENAR, type Cosa } from "./referencias/carpetas";
import { CarpetaCampo } from "./referencias/CarpetaCampo";
import { Detalle } from "./referencias/Detalle";

/**
 * Referencias (changes/panel-y-cerebro 4.1.h): lo que nos gustó de otros, en carpetas por lo que es, no por de dónde vino.
 * En cada carpeta conviven las piezas con nota («qué le miramos») y las imágenes sueltas de la marca, que son las que usan
 * las campañas. Es material de otros: se estudia, no se publica. Claude las lee y las suma por el conector.
 */
interface Draft { id: string | null; version: number; files: File[]; folder: string; what: string; why: string; source: string; link: string; formatId: string }
const blank = (folder: string): Draft => ({ id: null, version: 0, files: [], folder, what: "", why: "", source: "", link: "", formatId: "" });
const draftOf = (r: BrandReference): Draft => ({ id: r.id, version: r.version, files: [], folder: r.folder, what: r.what, why: r.why || "", source: r.source || "", link: r.link || "", formatId: r.formatId || "" });
const ARCHIVADAS = "__archivadas";
const isVideo = (f: File) => f.type.startsWith("video/") || /\.(mp4|mov|webm|m4v)$/i.test(f.name);
const fotos = (n: number) => `${n} ${n === 1 ? "imagen" : "imágenes"}`;
const volver = "mb-6 flex items-center gap-1.5 text-[14px] text-fg-muted hover:text-fg cursor-pointer";

export function ReferenciasPage() {
    const { activeBrand } = useBrand();
    return activeBrand ? <Referencias key={activeBrand.id} brand={activeBrand} /> : null;
}

function Referencias({ brand }: { brand: Brand }) {
    const { refreshBrands } = useBrand();
    const [refs, setRefs] = useState<BrandReference[] | null>(null);
    const [formats, setFormats] = useState<BrandFormat[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [note, setNote] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [draft, setDraft] = useState<Draft | null>(null);
    const [pin, setPin] = useState<{ url: string } | null>(null);
    const [name, setName] = useState<{ name: string } | null>(null);
    const [picked, setPicked] = useState<string[] | null>(null);      // eligiendo varias para mover
    const [dialog, ask] = useConfirm();
    const [params, setParams] = useSearchParams();

    const load = useCallback(async () => { const [r] = await Promise.all([listReferences(brand.id), refreshBrands()]); setRefs(r); }, [brand.id, refreshBrands]);
    useEffect(() => {
        let on = true;
        listReferences(brand.id).then((r) => on && setRefs(r)).catch((e) => on && setError(e.message));
        // Sin la lista de formatos la pantalla anda igual: sólo no se puede elegir a cuál se parece.
        listFormats(brand.id).then((f) => on && setFormats(f.own.filter((x) => !x.archived))).catch(() => {});
        return () => { on = false; };
    }, [brand.id]);

    const images = brand.moodboards || [];
    const all = refs ? juntar(refs, images) : [];
    const gone: Cosa[] = (refs ?? []).filter((r) => r.archived).map((ref) => ({ id: ref.id, folder: ref.folder, ref }));
    const folders = carpetasDe(all);
    const id = params.get("id");
    const one = id ? [...all, ...gone].find((c) => c.id === id) : undefined;
    // Un link a una sola cosa (el que da Claude) abre su carpeta.
    const wanted = params.get("carpeta") ?? (one ? (one.ref?.archived ? ARCHIVADAS : one.folder) : null);
    const old = wanted === ARCHIVADAS;
    const folder = wanted === null || old ? wanted : folders.find((f) => f.toLowerCase() === wanted.toLowerCase()) ?? null;
    const inside = old ? gone : all.filter((c) => c.folder === folder);
    const pinterest = images.find((m) => m.source)?.source ?? "";

    const go = (f: string | null, item?: string) => { setError(null); setParams({ ...(f ? { carpeta: f } : {}), ...(item ? { id: item } : {}) }); };
    const enter = (f: string | null) => { setNote(null); setPicked(null); go(f); };
    /** Hace algo, vuelve a cargar todo y muestra el error si falló. */
    const run = async (fn: () => Promise<unknown>) => {
        setBusy(true); setError(null); setNote(null);
        try { await fn(); return true; } catch (e) { setError((e as Error).message); return false; } finally { await load().catch(() => {}); setBusy(false); }
    };
    const move = async (ids: string[], to: string) => {
        let dest = to;
        const body = { refs: ids.filter((i) => refs?.some((r) => r.id === i)), images: ids.filter((i) => images.some((m) => m.id === i)), folder: to };
        const ok = await run(async () => { dest = (await moveReferences(brand.id, body)).folder; });
        if (!ok) return;
        setPicked(null); setNote(`${ids.length === 1 ? "Pasó" : `Pasaron ${ids.length}`} a «${dest}».`);
        // Si la carpeta quedó vacía ya no existe: se sigue en la nueva.
        if (inside.length === ids.length || one) go(dest, one?.id);
    };
    const erase = async (ids: string[]) => {
        if (await ask({ title: `¿Borrar ${ids.length === 1 ? "esta imagen" : fotos(ids.length)} de Studio?`, body: "En Pinterest no cambia nada.", confirm: "Borrar", danger: true }) !== true) return;
        const left = inside.length - ids.length;
        if (await run(async () => { for (const i of ids) await deleteMoodboard(brand.id, i); })) { setPicked(null); go(left ? folder : null); }
    };
    const archive = async (r: BrandReference) => {
        const left = inside.length - 1;
        if (await run(() => saveReference(brand.id, r.id, r.version, { archived: !r.archived }))) go(r.archived ? r.folder : left ? folder : null, r.archived ? r.id : undefined);
    };
    const save = async (d: Draft) => {
        const typed = d.folder.trim() || SIN_ORDENAR;
        const dest = [...folders, ...BASE, SIN_ORDENAR].find((f) => f.toLowerCase() === typed.toLowerCase()) ?? typed;
        const c = { what: d.what, why: d.why, source: d.source, link: d.link, formatId: d.formatId, folder: dest };
        let saved: string | undefined;
        const ok = await run(async () => {
            if (d.id) saved = (await saveReference(brand.id, d.id, d.version, c)).id;
            else if (d.what.trim()) saved = (await addReference(brand.id, d.files[0], c)).id;
            // De a una: cada imagen se guarda en la ficha de la marca, y dos a la vez se pisarían.
            else for (const f of d.files) await uploadMoodboard(brand.id, f.name, f, `Referencia · ${dest}`, dest);
        });
        if (ok) { setDraft(null); go(dest, saved); }
    };
    const bring = async (d: { url: string }) => {
        let text = "", added = 0;
        const ok = await run(async () => {
            const r = await importPinterest(brand.id, { url: d.url.trim(), board: SIN_ORDENAR, dest: "moodboard" });
            added = r.added;
            text = [r.added ? `${r.added === 1 ? "Llegó" : "Llegaron"} ${fotos(r.added)}. Falta ponerles carpeta.` : "Ya estaba al día.", r.failed ? `${fotos(r.failed)} no se ${r.failed === 1 ? "pudo" : "pudieron"} bajar.` : ""].join(" ").trim();
        });
        if (ok) { setPin(null); setNote(text); if (added) { go(SIN_ORDENAR); setPicked([]); } }
    };
    const rename = async (d: { name: string }) => { let to = ""; if (await run(async () => { to = (await renameReferenceFolder(brand.id, folder!, d.name)).folder; })) { setName(null); go(to); } };

    const sumar = <button className={botonLinea} disabled={busy} onClick={() => { setError(null); setDraft(blank(folder && !old ? folder : SIN_ORDENAR)); }}><Plus size={15} className="mr-1.5" /> Sumar</button>;
    const traer = <button className={botonLinea} disabled={busy} onClick={() => { setError(null); setPin({ url: pinterest }); }}>Traer de Pinterest</button>;
    const say = (
        <>
            {note && <p role="status" className="mt-4 text-[14px] text-fg">{note}</p>}
            {error && !draft && !pin && !name && <p role="alert" className="mt-4 text-[13.5px] text-[var(--color-error)]">{error}</p>}
        </>
    );
    const canErase = !!picked?.length && picked.every((i) => images.some((m) => m.id === i));

    return (
        <div className="md:h-full md:overflow-y-auto">
            {dialog}
            <div className="mx-auto max-w-[1240px] px-5 py-7 md:px-10 md:py-10">
                {folder === null ? (
                    <>
                        <h1 className="text-[32px] leading-[1.1] text-fg">Referencias</h1>
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                            <p className="text-[15px] text-fg-muted">Lo que nos gustó de otros. Claude y las campañas lo usan.</p>
                            {!!all.length && <div className="flex flex-wrap gap-2">{traer}{sumar}</div>}
                        </div>
                        {say}
                        {!refs && !error && <p className="mt-8 text-[14px] text-fg-muted">Cargando…</p>}
                        {refs && ((id && !one) || (wanted && !old)) && <p className="mt-6 text-[14px] text-fg-muted">Eso ya no está en {brand.name}.</p>}
                        {refs && !all.length && (
                            <div className="mt-3">
                                <Vacio titulo="Todavía no hay ninguna." texto="Subí un video o una imagen que te haya gustado, o pegá el link de un tablero público de Pinterest.">
                                    <div className="flex flex-wrap gap-2">{sumar}{traer}</div>
                                </Vacio>
                            </div>
                        )}
                        <div className="mt-7 pt-7 border-t border-edge grid gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 empty:hidden">
                            {folders.map((f) => { const xs = all.filter((c) => c.folder === f); return <Carpeta key={f} name={f} cosas={xs} onOpen={() => enter(f)} />; })}
                        </div>
                        {!!gone.length && <button onClick={() => enter(ARCHIVADAS)} className="mt-10 text-[13.5px] text-fg-muted hover:text-fg cursor-pointer">Archivadas · {gone.length}</button>}
                    </>
                ) : (
                    <>
                        {/* En el celular, lo elegido ocupa la pantalla; en la compu se abre al lado de la carpeta. */}
                        <div className={cn(one && "hidden md:block")}>
                            <button onClick={() => enter(null)} className={volver}><ArrowLeft size={15} /> Referencias</button>
                            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
                                <div>
                                    <h1 className="text-[32px] leading-[1.1] text-fg">{old ? "Archivadas" : folder}</h1>
                                    <p className="mt-2 text-[15px] text-fg-muted">{cuenta(inside)}</p>
                                </div>
                                {!old && (
                                    <div className="flex flex-wrap items-center gap-2">
                                        {folder !== SIN_ORDENAR && <button className="mr-2 text-[13px] text-fg-muted hover:text-fg cursor-pointer" onClick={() => { setError(null); setName({ name: folder }); }}>Cambiar nombre</button>}
                                        <button className={botonLinea} aria-pressed={!!picked} onClick={() => { setPicked(picked ? null : []); if (one) go(folder); }}>{picked ? "Listo" : "Mover varias"}</button>
                                        {sumar}
                                    </div>
                                )}
                            </div>
                            {say}
                        </div>
                        <div className={cn("md:mt-7 md:pt-7 md:border-t border-edge", !one && "mt-6 pt-6 border-t", one && "grid gap-10 md:grid-cols-[minmax(0,1fr)_300px] lg:grid-cols-[minmax(0,1fr)_340px] items-start")}>
                            <div className={cn("columns-2 gap-4", one ? "hidden md:block xl:columns-3" : "md:columns-3 xl:columns-4")}>
                                {inside.map((c) => (
                                    <Tarjeta key={c.id} cosa={c} on={picked ? picked.includes(c.id) : c.id === id} picking={!!picked}
                                        onClick={() => picked ? setPicked(picked.includes(c.id) ? picked.filter((x) => x !== c.id) : [...picked, c.id]) : go(folder, c.id === id ? undefined : c.id)} />
                                ))}
                            </div>
                            {one && <Detalle key={one.id} cosa={one} archived={old} folders={folders} busy={busy} onBack={() => go(folder)} onMove={(f) => move([one.id], f)}
                                onEdit={(r) => { setError(null); setDraft(draftOf(r)); }} onArchive={archive} onDelete={() => erase([one.id])} />}
                        </div>
                        {picked && (
                            <div role="region" aria-label="Mover lo elegido" className="sticky bottom-4 z-10 mt-4 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[10px] border border-edge bg-[var(--color-canvas)] px-4 py-3 shadow-lg">
                                <span className="text-[14px] text-fg">{picked.length ? `${picked.length} ${picked.length === 1 ? "elegida" : "elegidas"}` : "Tocá las que querés mover."}</span>
                                {!!picked.length && <CarpetaCampo mover value="" placeholder="Mover a…" folders={folders} disabled={busy} onChange={(f) => move(picked, f)} />}
                                {canErase && <button className="text-[13px] text-fg-muted hover:text-fg cursor-pointer" disabled={busy} onClick={() => erase(picked)}>Borrar</button>}
                            </div>
                        )}
                    </>
                )}
            </div>

            {name && (
                <Cajon title="Cambiar nombre" start={name} ask={ask} error={error} onClose={() => { setError(null); setName(null); }} ready={(d) => !!d.name.trim() && d.name.trim() !== folder} save={rename}>
                    {(d, set) => <Campo label="Nombre de la carpeta"><input autoFocus className={campo} value={d.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} /></Campo>}
                </Cajon>
            )}
            {pin && (
                <Cajon title="Traer de Pinterest" start={pin} ask={ask} error={error} onClose={() => { setError(null); setPin(null); }} ready={(d) => !!d.url.trim()} save={bring}>
                    {(d, set) => (
                        <div className="grid gap-4">
                            <Campo label="Link del tablero"><input autoFocus type="url" placeholder="https://pinterest.com/cuenta/tablero" className={campo} value={d.url} onChange={(e) => set({ url: e.target.value })} /></Campo>
                            <p className="-mt-2 text-[13px] leading-normal text-fg-muted">Tiene que ser público. Llegan las últimas 25 imágenes que no estén ya, a «{SIN_ORDENAR}». De un video llega un cuadro quieto: si lo que importa es el movimiento, subí el video con «Sumar».</p>
                        </div>
                    )}
                </Cajon>
            )}
            {draft && (
                <Cajon title={draft.id ? "Editar referencia" : "Sumar a Referencias"} start={draft} ask={ask} error={error} onClose={() => { setError(null); setDraft(null); }} save={save}
                    ready={(d) => d.id ? !!d.what.trim() : d.files.length === 1 ? !!d.what.trim() || !isVideo(d.files[0]) : d.files.length > 1 && !d.files.some(isVideo)}>
                    {(d, set) => {
                        const many = d.files.length > 1, video = d.files.some(isVideo);
                        return (
                            <div className="grid gap-4">
                                {!d.id && (
                                    <label className="flex items-center gap-3 rounded-[var(--radius-md)] border border-edge px-3 py-3 text-[14px] text-fg hover:border-fg cursor-pointer focus-within:border-fg">
                                        <Plus size={16} className="shrink-0" /> <span className="min-w-0 truncate">{many ? `${d.files.length} archivos` : d.files[0]?.name ?? "Elegir un video, o una o varias imágenes"}</span>
                                        <input type="file" multiple accept="image/*,video/*" className="sr-only" onChange={(e) => { const fs = Array.from(e.target.files || []); if (fs.length) set({ files: fs, ...(fs.length > 1 ? { what: "" } : {}) }); e.target.value = ""; }} />
                                    </label>
                                )}
                                {many && video && <p role="alert" className="text-[13px] text-[var(--color-error)]">Los videos se suman de a uno, con qué le miramos.</p>}
                                <div className="text-[14px] text-fg-muted"><span className="mb-1.5 block">Carpeta</span><CarpetaCampo value={d.folder} folders={folders} onChange={(f) => set({ folder: f })} /></div>
                                {!many && (
                                    <>
                                        <Campo label={d.id || video || !d.files.length ? "Qué le miramos" : "Qué le miramos (opcional)"}><input className={campo} value={d.what} maxLength={160} placeholder="Toma fija desde arriba" onChange={(e) => set({ what: e.target.value })} /></Campo>
                                        {!!d.what.trim() && (
                                            <>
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
                                            </>
                                        )}
                                    </>
                                )}
                            </div>
                        );
                    }}
                </Cajon>
            )}
        </div>
    );
}

const tapa = (c: Cosa) => backendUrl(c.img ? c.img.imageUrl : c.ref.item.poster || c.ref.item.view || c.ref.item.url);

function Carpeta({ name, cosas, onOpen }: { name: string; cosas: Cosa[]; onOpen: () => void }) {
    const n = cosas.length > 2 ? 3 : cosas.length;
    return (
        <button onClick={onOpen} className="group block self-start text-left cursor-pointer">
            <span className={cn("grid gap-1 aspect-[4/3] rounded-[8px] overflow-hidden", n > 2 ? "grid-cols-3 grid-rows-2" : n === 2 && "grid-cols-2")}>
                {cosas.slice(0, n).map((c, i) => <img key={c.id} src={tapa(c)} alt="" loading="lazy" className={cn("w-full h-full min-h-0 object-cover bg-[var(--color-surface-2)]", n > 2 && !i && "col-span-2 row-span-2")} />)}
            </span>
            <span className="mt-2.5 block text-[17px] font-medium text-fg group-hover:underline underline-offset-2">{name}</span>
            <span className="mt-0.5 block text-[14px] text-fg-muted">{cuenta(cosas)}</span>
        </button>
    );
}

function Tarjeta({ cosa, on, picking, onClick }: { cosa: Cosa; on: boolean; picking: boolean; onClick: () => void }) {
    const r = cosa.ref;
    return (
        <button onClick={onClick} aria-pressed={on} aria-label={r ? r.what : "Imagen"} className="group mb-5 block w-full break-inside-avoid p-[3px] text-left cursor-pointer">
            <span className={cn("relative block rounded-[8px] overflow-hidden bg-[var(--color-surface-2)]", r && "aspect-[9/16]", on && "outline outline-2 outline-offset-1 outline-fg")}>
                {r ? <Ejemplo item={r.item} className="w-full h-full object-cover" /> : <img src={backendUrl(cosa.img!.imageUrl)} alt="" loading="lazy" className="block w-full" />}
                {picking && <span className={cn("absolute top-2 right-2 w-7 h-7 flex items-center justify-center rounded-full border border-edge", on ? "bg-fg text-[var(--color-canvas)]" : "bg-[var(--color-canvas)]")}>{on && <Check size={15} />}</span>}
            </span>
            {r && <span className="mt-2 block text-[15px] leading-snug font-medium text-fg group-hover:underline underline-offset-2">{r.what}</span>}
            {r?.source && <span className="mt-0.5 block text-[13.5px] text-fg-muted">{r.source}</span>}
        </button>
    );
}
