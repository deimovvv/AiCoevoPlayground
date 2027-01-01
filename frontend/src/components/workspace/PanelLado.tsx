import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";

/** Panel que abre al costado para editar algo sin salir de la pantalla (regla del repo: al costado, nunca hacia abajo). */
export function PanelLado({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
    useEffect(() => {
        const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
        document.addEventListener("keydown", key);
        return () => document.removeEventListener("keydown", key);
    }, [onClose]);
    return (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={title}>
            <button aria-label="Cerrar" onClick={onClose} className="absolute inset-0 bg-black/25 cursor-default" />
            <div className="relative w-full max-w-[460px] h-full flex flex-col bg-[var(--color-canvas)] border-l border-edge">
                <div className="shrink-0 h-14 px-6 flex items-center justify-between border-b border-edge">
                    <h2 className="text-[17px] text-fg">{title}</h2>
                    <button onClick={onClose} aria-label="Cerrar" className="w-8 h-8 flex items-center justify-center text-fg-muted hover:text-fg cursor-pointer"><X size={17} /></button>
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto p-6">{children}</div>
                {footer && <div className="shrink-0 px-6 py-4 border-t border-edge">{footer}</div>}
            </div>
        </div>
    );
}

export const campo = "w-full rounded-[var(--radius-md)] border border-edge bg-[var(--color-surface-1)] px-3 py-2 text-[14px] text-fg placeholder:text-fg-faint outline-none focus:border-fg";
export const botonLleno = "h-9 px-4 inline-flex items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-fg)] text-[var(--color-canvas)] text-[13.5px] font-medium no-underline cursor-pointer hover:opacity-85 disabled:opacity-40 disabled:cursor-default";
export const botonLinea = "h-9 px-3.5 inline-flex items-center justify-center rounded-[var(--radius-md)] border border-edge bg-[var(--color-surface-1)] text-[13.5px] text-fg no-underline cursor-pointer hover:border-fg disabled:opacity-40 disabled:cursor-default";

export function Campo({ label, children }: { label: string; children: ReactNode }) {
    return <label className="block"><span className="block mb-1.5 text-[12.5px] text-fg-muted">{label}</span>{children}</label>;
}
