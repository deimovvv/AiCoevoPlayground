import { useState } from "react";
import { cn } from "../../lib/utils";
import { botonLinea, campo } from "../../components/workspace/PanelLado";
import { BASE, SIN_ORDENAR } from "./carpetas";

const NUEVA = "__nueva";

/** Elegir una carpeta o escribir una nueva. Con `mover`, elegir ya mueve y la nueva lleva su botón; sin él, es un campo de formulario. */
export function CarpetaCampo({ value, folders, onChange, mover, placeholder, disabled }: {
    value: string; folders: string[]; onChange: (folder: string) => void; mover?: boolean; placeholder?: string; disabled?: boolean;
}) {
    const [nueva, setNueva] = useState<string | null>(null);
    const options = [...new Set([...BASE, ...folders.filter((f) => f !== SIN_ORDENAR), ...(value && value !== SIN_ORDENAR && nueva === null ? [value] : []), SIN_ORDENAR])];
    return (
        <span className="flex flex-wrap gap-2">
            <select aria-label="Carpeta" disabled={disabled} className={cn(campo, mover && "w-auto min-w-[170px]")} value={nueva !== null ? NUEVA : value}
                onChange={(e) => { if (e.target.value === NUEVA) { setNueva(""); if (!mover) onChange(""); } else { setNueva(null); onChange(e.target.value); } }}>
                {placeholder && <option value="" disabled>{placeholder}</option>}
                {options.map((f) => <option key={f} value={f}>{f}</option>)}
                <option value={NUEVA}>Carpeta nueva…</option>
            </select>
            {nueva !== null && <input autoFocus aria-label="Nombre de la carpeta nueva" placeholder="Nombre de la carpeta" maxLength={80} className={cn(campo, mover && "w-auto")} value={nueva}
                onChange={(e) => { setNueva(e.target.value); if (!mover) onChange(e.target.value); }} />}
            {mover && nueva !== null && <button type="button" className={botonLinea} disabled={disabled || !nueva.trim()} onClick={() => { onChange(nueva.trim()); setNueva(null); }}>Mover</button>}
        </span>
    );
}
