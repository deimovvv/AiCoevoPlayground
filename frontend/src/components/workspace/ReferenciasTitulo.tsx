import type { ReactNode } from "react";
import { Link } from "react-router";
import { cn } from "../../lib/utils";

const PARTES = [{ id: "ideas", label: "Ideas", to: "/dashboard/referencias" }, { id: "moodboards", label: "Moodboards", to: "/dashboard/referencias?ver=moodboards" }] as const;

/** El título de Referencias y sus dos partes: Ideas (una pieza, qué le miramos) y Moodboards (muchas imágenes, un clima). */
export function ReferenciasTitulo({ on, texto, accion }: { on: "ideas" | "moodboards"; texto: string; accion?: ReactNode }) {
    return (
        <div>
            <h1 className="text-[32px] leading-[1.1] text-fg">Referencias</h1>
            <nav aria-label="Partes de Referencias" className="mt-4 flex gap-6 border-b border-edge">
                {PARTES.map((p) => (
                    <Link key={p.id} to={p.to} aria-current={p.id === on ? "page" : undefined}
                        className={cn("-mb-px pb-2.5 border-b-2 text-[15.5px] no-underline", p.id === on ? "border-fg text-fg" : "border-transparent text-fg-muted hover:text-fg")}>{p.label}</Link>
                ))}
            </nav>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                <p className="text-[15px] text-fg-muted">{texto}</p>
                {accion}
            </div>
        </div>
    );
}
