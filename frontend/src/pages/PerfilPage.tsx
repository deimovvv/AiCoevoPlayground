import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { ArrowLeft, Plus } from "lucide-react";
import { addProfilePost, backendUrl, getProfile, linkProfilePost, placeProfilePiece, removeProfilePost, saveIdea, type Brand, type Profile, type ProfileCell, type ProfileState } from "../lib/api";
import { useBrand } from "../lib/BrandContext";
import { cn } from "../lib/utils";
import { useConfirm } from "../lib/useConfirm";
import { Vacio } from "../components/workspace/Bloque";
import { Cajon } from "../components/workspace/Cajon";
import { Ejemplo } from "../components/workspace/Ejemplo";
import { botonLinea, botonLleno, Campo, campo } from "../components/workspace/PanelLado";

/**
 * Perfil (changes/panel-y-cerebro 4.1.i): el Instagram de la marca como va a quedar. Lo que viene arriba, con su día; lo
 * publicado abajo, limpio. Studio no publica: acá se ordena y se marca lo que ya salió. Claude la mira con `ver_perfil`.
 */
const ESTADO: Record<ProfileState, string> = {
    falta_hacerla: "Falta hacerla", en_desarrollo: "En desarrollo", por_aprobar: "Falta aprobarla", aprobada: "Aprobada", programada: "Programada", publicada: "Publicada",
};
const fecha = (day: string, o: Intl.DateTimeFormatOptions) => new Date(`${day}T12:00:00`).toLocaleDateString("es-AR", o);
const corta = (day: string) => fecha(day, { day: "numeric", month: "short" }).replace(".", "");
const larga = (day: string) => fecha(day, { weekday: "long", day: "numeric", month: "long", ...(day.slice(0, 4) !== hoy().slice(0, 4) ? { year: "numeric" } : {}) });
const hoy = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" });
const tapa = (c: ProfileCell) => c.item && backendUrl(c.item.poster || c.item.view || c.item.url);
const suave = "text-[13px] text-fg-muted hover:text-fg cursor-pointer disabled:opacity-40";
interface Nuevo { file: File | null; postedAt: string; text: string; link: string }

export function PerfilPage() {
    const { activeBrand } = useBrand();
    return activeBrand ? <Perfil key={activeBrand.id} brand={activeBrand} /> : null;
}

function Perfil({ brand }: { brand: Brand }) {
    const [data, setData] = useState<Profile | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [draft, setDraft] = useState<Nuevo | null>(null);
    const [dialog, ask] = useConfirm();
    const [params, setParams] = useSearchParams();
    const id = params.get("id");

    const load = useCallback(async () => setData(await getProfile(brand.id)), [brand.id]);
    useEffect(() => {
        let on = true;
        getProfile(brand.id).then((d) => on && setData(d)).catch((e) => on && setError(e.message));
        return () => { on = false; };
    }, [brand.id]);

    const grid = data ? [...data.upcoming, ...data.published] : [];
    const one = id ? [...grid, ...(data?.undated ?? [])].find((c) => c.id === id) : undefined;
    const open = (c?: string) => { setError(null); setParams(c ? { id: c } : {}); };
    const run = async (fn: () => Promise<unknown>) => {
        setBusy(true); setError(null);
        try { await fn(); await load(); return true; } catch (e) { setError((e as Error).message); return false; } finally { setBusy(false); }
    };
    const place = (c: ProfileCell, day: string, published: boolean) =>
        run(() => c.type === "idea" ? saveIdea(brand.id, c.id, { day }) : placeProfilePiece(brand.id, c.id, { day, published }));
    const remove = async (c: ProfileCell) => {
        if (await ask({ title: "¿Sacarlo de la grilla?", body: "En Instagram no cambia nada. Para volver a verlo acá hay que subirlo otra vez.", confirm: "Sacarlo", danger: true }) !== true) return;
        if (await run(() => removeProfilePost(brand.id, c.id))) open();
    };
    const save = async (d: Nuevo) => {
        let added = "";
        if (await run(async () => { added = (await addProfilePost(brand.id, d.file!, { postedAt: d.postedAt, text: d.text, link: d.link.trim() })).id; })) { setDraft(null); open(added); }
    };

    const sumar = <button className={botonLinea} disabled={busy} onClick={() => { setError(null); setDraft({ file: null, postedAt: hoy(), text: "", link: "" }); }}><Plus size={15} className="mr-1.5" /> Sumar algo publicado</button>;
    const sinDia = !!data?.undated.length && (
        <section aria-label="Falta ponerles día" className="mb-7 md:mb-0 md:mt-8">
            <h2 className="mb-3 text-[14px] text-fg">{data.undated.length === 1 ? "Hay una pieza sin día" : `Hay ${data.undated.length} piezas sin día`}</h2>
            <div className="flex md:flex-wrap gap-2 overflow-x-auto p-[3px] -m-[3px]">
                {data.undated.map((c) => <div key={c.id} className="w-[96px] shrink-0"><Celda c={c} on={false} onClick={() => open(c.id)} /></div>)}
            </div>
        </section>
    );
    const piezas = data ? [...data.undated, ...data.upcoming].filter((c) => c.type === "pieza" && c.state !== "programada") : [];
    return (
        <div className="md:h-full md:overflow-y-auto">
            {dialog}
            <div className="mx-auto max-w-[940px] px-5 py-7 md:px-10 md:py-10">
                <div className={cn(one && "hidden md:block")}>
                    <h1 className="text-[32px] leading-[1.1] text-fg">Perfil</h1>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                        <p className="text-[15px] text-fg-muted">Cómo va quedando el Instagram. Lo que viene lleva su día.</p>
                        {!!grid.length && sumar}
                    </div>
                    {error && !draft && !one && <p role="alert" className="mt-4 text-[13.5px] text-[var(--color-error)]">{error}</p>}
                    {!data && !error && <p className="mt-8 text-[14px] text-fg-muted">Cargando…</p>}
                    {data && id && !one && <p className="mt-6 text-[14px] text-fg-muted">Eso ya no está en el perfil de {brand.name}.</p>}
                </div>
                {data && !grid.length && !data.undated.length && (
                    <Vacio titulo="Todavía no hay nada para mostrar." texto="Sumá lo último que publicó la marca. Lo que viene aparece solo, desde Estrategia y Entregas.">{sumar}</Vacio>
                )}
                {data && !!(grid.length || data.undated.length) && (
                    <div className="md:mt-7 md:pt-7 md:border-t border-edge grid gap-10 md:grid-cols-[minmax(0,1fr)_260px] lg:grid-cols-[minmax(0,500px)_minmax(0,1fr)] items-start">
                        <div className={cn("mt-6 md:mt-0", one && "hidden md:block")}>
                            <div className="md:hidden">{sinDia}</div>
                            <div className="grid grid-cols-3 gap-[3px]">
                                {grid.map((c) => <Celda key={c.id} c={c} on={c.id === id} onClick={() => open(c.id === id ? undefined : c.id)} />)}
                            </div>
                        </div>
                        {one ? <Ficha key={`${one.id}${one.state}${one.day}`} c={one} busy={busy} error={draft ? null : error} onBack={() => open()} onPlace={(d, p) => place(one, d, p)} onRemove={() => remove(one)}
                            piezas={piezas} onLink={(d) => run(() => linkProfilePost(brand.id, one.id, d))} />
                            : <div className="hidden md:block md:sticky md:top-6"><p className="text-[14px] leading-normal text-fg-muted">Tocá una pieza para verla, cambiarle el día o marcar que ya salió.</p>{sinDia}</div>}
                    </div>
                )}
            </div>
            {draft && (
                <Cajon title="Sumar algo publicado" start={draft} ask={ask} error={error} onClose={() => { setError(null); setDraft(null); }} ready={(d) => !!d.file && !!d.postedAt} save={save}>
                    {(d, set) => (
                        <div className="grid gap-4">
                            <label className="flex items-center gap-3 rounded-[var(--radius-md)] border border-edge px-3 py-3 text-[14px] text-fg hover:border-fg cursor-pointer focus-within:border-fg">
                                <Plus size={16} className="shrink-0" /> <span className="min-w-0 truncate">{d.file?.name ?? "Elegir la portada o el video"}</span>
                                <input type="file" accept="image/*,video/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) set({ file: f }); e.target.value = ""; }} />
                            </label>
                            <Campo label="Qué día salió"><input type="date" max={hoy()} className={campo} value={d.postedAt} onChange={(e) => set({ postedAt: e.target.value })} /></Campo>
                            <Campo label="Texto del posteo (opcional)"><textarea rows={4} maxLength={4000} className={cn(campo, "resize-y leading-normal")} value={d.text} onChange={(e) => set({ text: e.target.value })} /></Campo>
                            <Campo label="Link (opcional)"><input type="url" placeholder="https://www.instagram.com/p/…" maxLength={1000} className={campo} value={d.link} onChange={(e) => set({ link: e.target.value })} /></Campo>
                        </div>
                    )}
                </Cajon>
            )}
        </div>
    );
}

/** Una celda, recortada 3:4 como en Instagram. Lo publicado va limpio; lo que viene, con su día. */
function Celda({ c, on, onClick }: { c: ProfileCell; on: boolean; onClick: () => void }) {
    const img = tapa(c), soon = c.state !== "publicada";
    return (
        <button onClick={onClick} aria-pressed={on} aria-label={`${c.title}. ${ESTADO[c.state]}${c.day ? `, ${larga(c.day)}` : ""}`}
            className={cn("group relative block w-full aspect-[3/4] overflow-hidden text-left bg-[var(--color-surface-2)] cursor-pointer", on && "z-10 outline outline-2 outline-offset-1 outline-fg")}>
            {img ? <img src={img} alt="" loading="lazy" className="w-full h-full object-cover transition-opacity group-hover:opacity-90" />
                : <span className="absolute inset-0 border border-dashed border-edge p-2.5 pt-10 md:p-4 md:pt-12 text-[12px] md:text-[15px] leading-snug text-fg overflow-hidden [overflow-wrap:anywhere]">{c.title}</span>}
            {soon && c.day && <span className="absolute top-1.5 left-1.5 md:top-2 md:left-2 rounded-full bg-[var(--color-canvas)] border border-edge px-2 py-0.5 text-[11px] md:text-[12px] text-fg">{corta(c.day)}</span>}
        </button>
    );
}

/** Lo elegido, al costado: verlo entero, su día, y si ya salió. */
function Ficha({ c, piezas, busy, error, onBack, onPlace, onRemove, onLink }: {
    c: ProfileCell; piezas: ProfileCell[]; onLink: (deliveryId: string | null) => void; busy: boolean; error: string | null; onBack: () => void; onPlace: (day: string, published: boolean) => void; onRemove: () => void;
}) {
    const top = useRef<HTMLElement>(null);
    useEffect(() => { if (window.innerWidth < 768) top.current?.scrollIntoView({ block: "start" }); }, []);
    const [day, setDay] = useState(c.day ?? "");
    const today = hoy(), out = c.state === "publicada", late = !out && !!c.day && c.day < today;
    const dated = c.day && larga(c.day);
    const body = c.text?.startsWith(c.title) ? c.text.slice(c.title.length).trim() : c.text;      // el título es su primera línea
    const line: ReactNode = out ? `Publicada el ${dated}` : late ? `Era para el ${dated}. ¿Ya salió?` : `${ESTADO[c.state]}${dated ? ` · ${dated}` : ""}`;
    return (
        <aside ref={top} className="scroll-mt-28 md:sticky md:top-6">
            <button onClick={onBack} className="mb-5 flex items-center gap-1.5 text-[14px] text-fg-muted hover:text-fg cursor-pointer"><ArrowLeft size={15} /> Perfil</button>
            {c.item && <span className="mb-5 block max-w-[260px] md:max-w-[min(260px,calc((100vh-500px)*9/16))] rounded-[10px] overflow-hidden bg-[var(--color-surface-2)]"><Ejemplo item={c.item} controls className="w-full" /></span>}
            <h2 className="text-[20px] leading-tight text-fg [overflow-wrap:anywhere]">{c.title}</h2>
            <p className="mt-1.5 text-[14px] text-fg-muted">{line}{c.pieces > 1 && ` · ${c.pieces} ${c.kind === "carrusel" ? "láminas" : "archivos"}`}</p>
            {c.type === "posteo" && body && <p className="mt-3 max-h-[220px] overflow-y-auto text-[14px] leading-normal text-fg whitespace-pre-wrap [overflow-wrap:anywhere]">{body}</p>}
            {c.type === "idea" && c.text && <p className="mt-3 text-[14px] leading-normal text-fg">Qué falta: {c.text}</p>}
            {error && <p role="alert" className="mt-4 text-[13.5px] text-[var(--color-error)]">{error}</p>}
            {c.type !== "posteo" && c.state !== "programada" && (
                <div className="mt-5 max-w-[260px]">
                    <Campo label={out ? "Qué día salió" : "Qué día sale"}>
                        <span className="flex gap-2">
                            <input type="date" className={campo} value={day} max={out ? today : undefined} disabled={busy} onChange={(e) => setDay(e.target.value)} />
                            {day && day !== c.day && <button className={botonLinea} disabled={busy} onClick={() => onPlace(day, out)}>Guardar</button>}
                        </span>
                    </Campo>
                </div>
            )}
            {c.type === "posteo" && !c.delivery && !!piezas.length && (
                <div className="mt-5 max-w-[260px]">
                    <Campo label="¿Es una pieza de Studio?">
                        <select className={campo} value="" disabled={busy} onChange={(e) => onLink(e.target.value)}>
                            <option value="" disabled>Elegir cuál</option>
                            {piezas.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                        </select>
                    </Campo>
                </div>
            )}
            <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3">
                {c.type === "pieza" && !out && c.state !== "programada" && <button className={botonLleno} disabled={busy} onClick={() => onPlace(c.day && c.day < today ? c.day : today, true)}>Ya se publicó</button>}
                {c.type === "pieza" && <Link className={botonLinea} to={`/dashboard/entregas?id=${c.id}`}>Ver la entrega</Link>}
                {c.type === "idea" && <Link className={botonLinea} to={`/dashboard/estrategia?mes=${c.day!.slice(0, 7)}&idea=${c.id}`}>Abrir en Estrategia</Link>}
                {c.link && <a className={botonLinea} href={c.link} target="_blank" rel="noreferrer">Ver en Instagram</a>}
                {c.type === "pieza" && out && <button className={suave} disabled={busy} onClick={() => onPlace(c.day!, false)}>Todavía no salió</button>}
                {c.delivery && <Link className={botonLinea} to={`/dashboard/entregas?id=${c.delivery.id}`}>Ver la entrega</Link>}
                {c.delivery && <button className={suave} disabled={busy} onClick={() => onLink(null)}>No es «{c.delivery.title}»</button>}
                {c.type === "posteo" && <button className={suave} disabled={busy} onClick={onRemove}>Sacar de la grilla</button>}
            </div>
        </aside>
    );
}
