import type { ReactNode } from "react";

/**
 * Un bloque de pantalla (regla del equipo, 2026-12-05: «cada pantalla la entiende una persona en cinco
 * segundos»). Etiqueta chica, cantidad si hay, una acción a la derecha y una línea de 1px arriba que lo
 * separa del anterior. El mismo en todas las pantallas de Studio: no inventar otro título por pantalla.
 */
export function Bloque({ title, count, action, children, first, hot }: {
    title: string;
    count?: number;
    action?: ReactNode;
    children: ReactNode;
    /** El primero de la columna va sin línea arriba. */
    first?: boolean;
    /** La cantidad en color de señal (algo espera una respuesta). */
    hot?: boolean;
}) {
    return (
        <section className={first ? "" : "pt-5 border-t border-edge"}>
            <div className="mb-3 flex items-baseline gap-2">
                <h2 className="font-mono text-[10px] uppercase tracking-[0.09em] text-fg-muted">{title}</h2>
                {!!count && <span className={`font-mono text-[10px] ${hot ? "text-[var(--color-brand)]" : "text-fg-faint"}`}>{count}</span>}
                {action && <span className="ml-auto">{action}</span>}
            </div>
            {children}
        </section>
    );
}

/** El estilo de la acción chica de la derecha («+ Nueva», «Editar», «Ver todas»). */
export const accionChica = "text-[12px] text-fg-muted hover:text-fg cursor-pointer no-underline";

/** Un solo aviso cuando no hay nada: qué pasa y la acción que lo destraba. */
export function Vacio({ titulo, texto, children }: { titulo: string; texto?: string; children?: ReactNode }) {
    return (
        <div className="py-6 flex flex-col items-start gap-3">
            <p className="text-[15px] text-fg">{titulo}</p>
            {texto && <p className="text-[13px] text-fg-muted max-w-[52ch]">{texto}</p>}
            {children}
        </div>
    );
}

export const botonPrincipal = "h-9 px-4 inline-flex items-center rounded-[var(--radius-md)] border border-fg text-[13px] text-fg no-underline hover:bg-[var(--color-surface-2)] cursor-pointer";
