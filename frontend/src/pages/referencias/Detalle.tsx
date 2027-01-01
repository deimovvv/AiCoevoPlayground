import { useEffect, useRef } from "react";
import { Link } from "react-router";
import { ArrowLeft } from "lucide-react";
import { backendUrl, type BrandReference } from "../../lib/api";
import { Ejemplo } from "../../components/workspace/Ejemplo";
import { botonLinea, botonLleno } from "../../components/workspace/PanelLado";
import { CarpetaCampo } from "./CarpetaCampo";
import type { Cosa } from "./carpetas";

const suave = "text-[13px] text-fg-muted hover:text-fg cursor-pointer disabled:opacity-40";
const https = (s: string) => (/^https?:/.test(s) ? s : `https://${s}`);

/** Lo elegido, al lado de su carpeta: verlo entero, de dónde salió y cambiarlo de carpeta. */
export function Detalle({ cosa, archived, folders, busy, onBack, onMove, onEdit, onArchive, onDelete }: {
    cosa: Cosa; archived: boolean; folders: string[]; busy: boolean; onBack: () => void; onMove: (folder: string) => void;
    onEdit: (r: BrandReference) => void; onArchive: (r: BrandReference) => void; onDelete: () => void;
}) {
    const top = useRef<HTMLElement>(null);
    // En el celular reemplaza a la carpeta: arranca desde arriba.
    useEffect(() => { if (window.innerWidth < 768) top.current?.scrollIntoView({ block: "start" }); }, []);
    const r = cosa.ref;
    const link = r ? r.link : cosa.img!.source && https(cosa.img!.source);
    return (
        <aside ref={top} className="scroll-mt-20 md:sticky md:top-6">
            <button onClick={onBack} className="mb-5 md:hidden flex items-center gap-1.5 text-[14px] text-fg-muted hover:text-fg cursor-pointer"><ArrowLeft size={15} /> {archived ? "Archivadas" : cosa.folder}</button>
            <span className="block max-w-[300px] md:max-w-none md:w-[min(100%,calc((100vh-540px)*9/16))] md:min-w-[200px] rounded-[10px] overflow-hidden bg-[var(--color-surface-2)]">
                {r ? <Ejemplo item={r.item} controls className="w-full" />
                    : <a href={backendUrl(cosa.img!.imageUrl)} target="_blank" rel="noreferrer" aria-label="Abrir la imagen entera"><img src={backendUrl(cosa.img!.imageUrl)} alt="" className="block w-full" /></a>}
            </span>
            {r && <h2 className="mt-5 text-[22px] leading-tight text-fg">{r.what}</h2>}
            {(r?.source || link) && (
                <p className={r ? "mt-1 text-[14px] text-fg-muted" : "mt-4 text-[14px] text-fg-muted"}>
                    {r?.source}{r?.source && link && " · "}
                    {link && <a href={link} target="_blank" rel="noreferrer" className="text-fg underline underline-offset-2">{r ? "Ver el original" : "Ver el tablero en Pinterest"}</a>}
                </p>
            )}
            {r?.why && <p className="mt-3 text-[15px] leading-normal text-fg whitespace-pre-wrap">{r.why}</p>}
            {r?.formatName && <p className="mt-3 text-[15px] leading-normal text-fg">Se parece a nuestro formato «{r.formatName}».</p>}
            {!archived && (
                <div className="mt-4 text-[14px] text-fg-muted"><span className="mb-1.5 block">Carpeta</span><CarpetaCampo mover value={cosa.folder} folders={folders} disabled={busy} onChange={onMove} /></div>
            )}
            <div className="mt-4 flex flex-wrap items-center gap-2">
                {!r ? <button className={suave} disabled={busy} onClick={onDelete}>Borrar la imagen</button>
                    : archived ? <button className={botonLleno} disabled={busy} onClick={() => onArchive(r)}>Volver a mostrarla</button> : (
                        <>
                            {r.formatName && <Link className={botonLleno} to={`/dashboard/formatos?id=${r.formatId}`}>Ver ese formato</Link>}
                            <button className={botonLinea} onClick={() => onEdit(r)}>Editar</button>
                            <button className={`ml-2 ${suave}`} disabled={busy} onClick={() => onArchive(r)}>Archivar</button>
                        </>
                    )}
            </div>
        </aside>
    );
}
