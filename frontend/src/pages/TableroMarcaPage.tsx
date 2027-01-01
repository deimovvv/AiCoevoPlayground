import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ArrowLeft, Download, ExternalLink, Loader2, Trash2, Upload, X } from "lucide-react";
import { useConfirm } from "../lib/useConfirm";
import { usePanel } from "../lib/panel";
import { useBrand } from "../lib/BrandContext";
import {
    addTableroItems, backendUrl, deleteTablero, deleteTableroItem, getTablero, updateTablero, updateTableroItem,
    type Tablero, type TableroFicha, type TableroItem,
} from "../lib/api";

/**
 * Un tablero de referencias (openspec/changes/tableros, paso 2): un tema de una marca, sin campaña y sin el
 * tope de 24 del moodboard. Se suben imágenes arrastrándolas a cualquier parte de la pantalla; cada una
 * abre su ficha al costado (qué es, fuente, link, licencia, por qué), que se guarda al salir de cada campo.
 * Sin licencia, la imagen dice «derechos sin confirmar»: sirve para mirar, no para publicar.
 */

const mono = "font-mono text-[10px] uppercase tracking-[0.06em]";
const who = (a: string | null) => (a ?? "").split("@")[0] || "alguien";
const FIELDS: { key: keyof TableroFicha; label: string; placeholder: string; long?: boolean }[] = [
    { key: "what", label: "Qué es", placeholder: "Lámina de Undaria, 1890" },
    { key: "source", label: "Fuente", placeholder: "Autor, archivo o sitio" },
    { key: "link", label: "Link", placeholder: "https://…" },
    { key: "license", label: "Licencia", placeholder: "Dominio público, CC BY, propia…" },
    { key: "why", label: "Por qué está", placeholder: "El trazo fino, para la etiqueta", long: true },
];

function when(iso: string | null): string {
    return iso ? new Date(iso).toLocaleDateString("es-AR", { day: "numeric", month: "short" }) : "";
}

export function TableroMarcaPage() {
    const home = usePanel() ? "/dashboard/marca/material" : "/dashboard/marca";      // donde está la lista de tableros
    const { tableroId = "" } = useParams();
    const navigate = useNavigate();
    const [t, setT] = useState<Tablero | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const [open, setOpen] = useState<TableroItem | null>(null);
    const [drag, setDrag] = useState(false);
    const fileRef = useRef<HTMLInputElement>(null);
    const [dialog, ask] = useConfirm();
    const { brands } = useBrand();
    const brandName = (id: string) => brands.find((x) => x.id === id)?.name ?? id;

    useEffect(() => {
        let on = true;
        getTablero(tableroId).then((x) => on && setT(x)).catch((e) => on && setError(e.message));
        return () => { on = false; };
    }, [tableroId]);

    const run = useCallback(async (label: string, fn: () => Promise<void>) => {
        setBusy(label); setError(null);
        try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
    }, []);

    const upload = (list: FileList | null) => {
        const files = Array.from(list ?? []).filter((f) => f.type.startsWith("image/"));
        if (!files.length || !t) return;
        run(`Subiendo ${files.length}…`, async () => setT(await addTableroItems(t.id, files, (p) => setBusy(`Subiendo… ${Math.round(p * 100)}%`))));
    };

    const saveField = (item: TableroItem, key: keyof TableroFicha, value: string) => {
        if ((item[key] ?? "") === value.trim()) return;
        run("Guardando…", async () => {
            const next = await updateTableroItem(item.id, { [key]: value });
            setT((cur) => cur && { ...cur, itemsList: cur.itemsList.map((i) => (i.id === next.id ? next : i)) });
            setOpen(next);
        });
    };

    if (error && !t) return <p className="p-8 text-[13px] text-[var(--color-error)]">{error}</p>;
    if (!t) return <p className="p-8 text-[13px] text-fg-faint">Cargando…</p>;

    const team = t.shared.includes("equipo");
    const people = t.shared.filter((x) => x !== "equipo");
    const noLicense = t.itemsList.filter((i) => !i.license).length;

    return (
        <div className="h-full flex"
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
            onDragLeave={(e) => { if (e.currentTarget === e.target) setDrag(false); }}
            onDrop={(e) => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files); }}>
            {dialog}
            <main className="relative flex-1 min-w-0 overflow-y-auto px-5 md:px-8 py-6">
                <Link to={home} className="inline-flex items-center gap-1 text-[12px] text-fg-muted no-underline hover:text-fg"><ArrowLeft size={12} /> Marca</Link>

                <header className="mt-3 mb-6 flex flex-wrap items-end gap-x-6 gap-y-3 border-b border-edge pb-5">
                    <div className="flex-1 min-w-[260px]">
                        <h1 className="text-[28px] leading-none tracking-[-0.02em] text-fg">
                            {t.canEdit ? (
                                <button onClick={async () => {
                                    const name = await ask({ title: "Nombre del tablero", input: "Nombre", placeholder: t.name });
                                    if (typeof name === "string") run("Guardando…", async () => setT(await updateTablero(t.id, { name })));
                                }} className="text-left cursor-text hover:opacity-80">{t.name}</button>
                            ) : t.name}
                        </h1>
                        <button disabled={!t.canEdit} onClick={async () => {
                            const purpose = await ask({ title: "Qué busca este tablero", input: "Una línea", placeholder: t.purpose ?? "" });
                            if (typeof purpose === "string") run("Guardando…", async () => setT(await updateTablero(t.id, { purpose })));
                        }} className="mt-2 block text-left text-[13.5px] text-fg-muted enabled:cursor-pointer enabled:hover:text-fg">
                            {t.purpose || (t.canEdit ? "Qué busca este tablero (una línea)" : "")}
                        </button>
                        {/* Un tablero se ve en otras marcas sin copiarse (ej. las láminas de algas, de ALGÜNA y Fermenting). */}
                        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[12px]">
                            <span className="text-fg-muted mr-0.5">De {brandName(t.brandId)}{t.brands.length ? ", también en:" : ""}</span>
                            {t.brands.map((id) => (
                                <span key={id} className="inline-flex items-center gap-1 h-6 pl-2 pr-1.5 rounded-full border border-edge text-fg">
                                    {brandName(id)}
                                    {t.canEdit && <button aria-label={`Sacar de ${brandName(id)}`} disabled={!!busy}
                                        onClick={() => run("Guardando…", async () => setT(await updateTablero(t.id, { brands: t.brands.filter((x) => x !== id) })))}
                                        className="text-fg-faint hover:text-fg cursor-pointer"><X size={11} /></button>}
                                </span>
                            ))}
                            {t.canEdit && (
                                <select value="" disabled={!!busy} aria-label="Mostrar también en otra marca"
                                    onChange={(e) => { const id = e.target.value; if (id) run("Guardando…", async () => setT(await updateTablero(t.id, { brands: [...t.brands, id] }))); }}
                                    className="h-6 px-1.5 rounded-full border border-dashed border-edge bg-transparent text-[12px] text-fg-muted hover:text-fg cursor-pointer">
                                    <option value="">+ otra marca</option>
                                    {brands.filter((x) => !x.isSandbox && x.id !== t.brandId && !t.brands.includes(x.id))
                                        .map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                                </select>
                            )}
                        </div>
                        <p className="mt-2 text-[12px] text-fg-faint">
                            {t.items} {t.items === 1 ? "imagen" : "imágenes"}{noLicense ? ` · ${noLicense} sin licencia` : ""} · de {t.mine ? "vos" : who(t.owner)}
                        </p>
                    </div>

                    <div className="flex items-center gap-3">
                        {t.canEdit ? (
                            <div className="flex rounded-[var(--radius-sm)] border border-edge overflow-hidden text-[12px]" title="Quién lo ve">
                                {([[false, "Sólo yo"], [true, "Todo el equipo"]] as [boolean, string][]).map(([v, label]) => (
                                    <button key={label} disabled={!!busy}
                                        onClick={() => run("Guardando…", async () => setT(await updateTablero(t.id, { shared: v ? [...people, "equipo"] : people })))}
                                        className={`h-8 px-3 cursor-pointer border-r border-edge last:border-0 ${team === v ? "bg-fg text-[var(--color-canvas)]" : "text-fg-muted hover:text-fg"}`}>{label}</button>
                                ))}
                            </div>
                        ) : <span className="text-[12px] text-fg-muted">{team ? "Lo ve todo el equipo" : "Compartido con vos"}</span>}
                        <button onClick={() => fileRef.current?.click()} disabled={!!busy}
                            className="h-8 px-3 flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-fg text-[var(--color-canvas)] text-[12.5px] cursor-pointer disabled:opacity-60">
                            {busy ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />} {busy ?? "Subir imágenes"}
                        </button>
                        <input ref={fileRef} type="file" multiple hidden accept="image/*" onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />
                    </div>
                </header>

                {error && <p className="mb-4 text-[12px] text-[var(--color-error)] flex items-center gap-2">{error} <button onClick={() => setError(null)} className="cursor-pointer"><X size={12} /></button></p>}

                {t.itemsList.length === 0 ? (
                    <button onClick={() => fileRef.current?.click()}
                        className="w-full py-20 rounded-[var(--radius-md)] border border-dashed border-edge text-[13px] text-fg-muted hover:text-fg cursor-pointer">
                        Arrastrá imágenes acá o tocá para elegirlas. Sin límite: el moodboard de la marca sigue siendo de 24.
                    </button>
                ) : (
                    <div className="columns-2 sm:columns-3 lg:columns-4 2xl:columns-5 gap-3">
                        {t.itemsList.map((it) => (
                            <button key={it.id} onClick={() => setOpen(it)}
                                className={`group relative mb-3 block w-full break-inside-avoid rounded-[var(--radius-md)] overflow-hidden border cursor-pointer ${open?.id === it.id ? "border-fg" : "border-edge hover:border-fg/50"}`}>
                                <img src={backendUrl(it.thumb)} alt={it.what ?? ""} loading="lazy" className="block w-full h-auto bg-[var(--color-surface-2)]"
                                    style={it.width && it.height ? { aspectRatio: `${it.width} / ${it.height}` } : undefined} />
                                {(it.what || !it.license) && (
                                    <span className="absolute inset-x-0 bottom-0 px-2.5 py-1.5 text-left bg-gradient-to-t from-black/60 to-transparent opacity-0 group-hover:opacity-100 transition-opacity">
                                        {it.what && <span className="block text-[12px] text-white truncate">{it.what}</span>}
                                        {!it.license && <span className={`${mono} text-white/80`}>derechos sin confirmar</span>}
                                    </span>
                                )}
                            </button>
                        ))}
                    </div>
                )}

                {t.canEdit && (
                    <button onClick={async () => {
                        if (await ask({ title: `¿Borrar el tablero «${t.name}»?`, body: `Se borran sus ${t.items} imágenes. No se puede deshacer.`, confirm: "Borrar el tablero", danger: true }))
                            run("Borrando…", async () => { await deleteTablero(t.id); navigate(home); });
                    }} className="mt-10 flex items-center gap-1.5 text-[11px] text-fg-faint hover:text-[var(--color-error)] cursor-pointer"><Trash2 size={11} /> Borrar el tablero</button>
                )}

                {drag && (
                    <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-[var(--color-canvas)]/80 border-2 border-dashed border-fg/40">
                        <p className="text-[15px] text-fg">Soltá para sumar al tablero</p>
                    </div>
                )}
            </main>

            {/* La ficha de la imagen: al costado, nunca abajo. */}
            {open && (
                <aside key={open.id} className="w-[360px] shrink-0 border-l border-edge overflow-y-auto p-5 flex flex-col gap-4 bg-[var(--color-surface-1)]">
                    <div className="flex items-center">
                        <p className={`${mono} flex-1 text-fg-faint`}>Ficha</p>
                        <button onClick={() => setOpen(null)} aria-label="Cerrar" className="text-fg-faint hover:text-fg cursor-pointer"><X size={14} /></button>
                    </div>
                    <a href={backendUrl(open.url)} target="_blank" rel="noreferrer" title="Ver el original">
                        <img src={backendUrl(open.thumb)} alt="" className="w-full rounded-[var(--radius-sm)] border border-edge" />
                    </a>
                    {!open.license && <p className="text-[12px] text-[var(--color-brand)]">Derechos sin confirmar: sirve para mirar, no para publicar.</p>}
                    {FIELDS.map((f) => (
                        <label key={f.key} className="flex flex-col gap-1">
                            <span className={`${mono} text-fg-faint`}>{f.label}</span>
                            {f.long ? (
                                <textarea defaultValue={open[f.key] ?? ""} placeholder={f.placeholder} rows={3}
                                    onBlur={(e) => saveField(open, f.key, e.target.value)}
                                    className="bg-[var(--color-control-bg)] border border-edge rounded-[var(--radius-sm)] px-2.5 py-2 text-[13px] text-fg placeholder:text-fg-faint outline-none focus:border-fg/40 resize-none" />
                            ) : (
                                <input defaultValue={open[f.key] ?? ""} placeholder={f.placeholder}
                                    onBlur={(e) => saveField(open, f.key, e.target.value)}
                                    className="h-8 bg-[var(--color-control-bg)] border border-edge rounded-[var(--radius-sm)] px-2.5 text-[13px] text-fg placeholder:text-fg-faint outline-none focus:border-fg/40" />
                            )}
                        </label>
                    ))}
                    {open.link && <a href={open.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[12px] text-fg no-underline hover:underline"><ExternalLink size={11} /> Abrir el link</a>}
                    <p className="text-[11.5px] text-fg-faint">La sumó {who(open.addedBy)} · {when(open.createdAt)}{open.width ? ` · ${open.width}×${open.height}` : ""}</p>
                    <div className="mt-auto flex items-center gap-4 pt-2 border-t border-edge">
                        <a href={backendUrl(open.url)} download className="inline-flex items-center gap-1.5 text-[12px] text-fg-muted no-underline hover:text-fg"><Download size={12} /> Original</a>
                        <button onClick={async () => {
                            if (await ask({ title: "¿Sacar esta imagen del tablero?", confirm: "Sacar", danger: true }))
                                run("Sacando…", async () => {
                                    await deleteTableroItem(open.id);
                                    setT((cur) => cur && { ...cur, items: cur.items - 1, itemsList: cur.itemsList.filter((i) => i.id !== open.id) });
                                    setOpen(null);
                                });
                        }} className="inline-flex items-center gap-1.5 text-[12px] text-fg-faint hover:text-[var(--color-error)] cursor-pointer"><Trash2 size={12} /> Sacar</button>
                    </div>
                </aside>
            )}
        </div>
    );
}
