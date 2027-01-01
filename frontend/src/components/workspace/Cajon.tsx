import { useState, type ReactNode } from "react";
import type { useConfirm } from "../../lib/useConfirm";
import { botonLinea, botonLleno, PanelLado } from "./PanelLado";

/** Formulario en el panel del costado: guarda con el botón y avisa antes de perder lo escrito. */
export function Cajon<T extends object>({ title, start, ready, save, onClose, children, extra, error, ask }: {
    title: string; start: T; ready: (d: T) => boolean; save: (d: T) => Promise<void>; onClose: () => void; extra?: ReactNode; error: string | null;
    ask: ReturnType<typeof useConfirm>[1]; children: (d: T, set: (c: Partial<T>) => void) => ReactNode;
}) {
    const [d, setD] = useState(start);
    const [dirty, setDirty] = useState(false);
    const [busy, setBusy] = useState(false);
    const close = async () => { if (!dirty || (await ask({ title: "¿Cerrar sin guardar?", confirm: "Cerrar sin guardar" })) === true) onClose(); };
    return (
        <PanelLado title={title} onClose={close} footer={
            <div className="flex items-center gap-2">
                <button className={botonLleno} disabled={busy || !ready(d)} onClick={async () => { setBusy(true); await save(d); setBusy(false); }}>{busy ? "Guardando…" : "Guardar"}</button>
                <button className={botonLinea} onClick={close}>Cancelar</button>
                {error ? <span role="alert" className="text-[13px] text-[var(--color-error)]">{error}</span> : extra}
            </div>
        }>
            {children(d, (c) => { setDirty(true); setD((x) => ({ ...x, ...c })); })}
        </PanelLado>
    );
}
