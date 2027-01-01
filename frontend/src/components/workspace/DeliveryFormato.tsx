import { useEffect, useState } from "react";
import { Link } from "react-router";
import { addFormat, listFormats, setDeliveryFormat, type BrandFormat, type Delivery } from "../../lib/api";
import { usePanel } from "../../lib/panel";
import { useConfirm } from "../../lib/useConfirm";

/**
 * Con qué formato se hizo una entrega (changes/panel-y-cerebro 4.1). Si salió bien y la forma es nueva, se guarda
 * como formato: así crece la memoria visual. Sólo el equipo, y sólo en las marcas con el panel nuevo.
 */
const NEW = "__nuevo";

export function DeliveryFormato({ delivery, onSaved }: { delivery: Delivery; onSaved: (formatId: string | null) => void }) {
    const panel = usePanel();
    const [list, setList] = useState<BrandFormat[] | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [dialog, ask] = useConfirm();
    useEffect(() => {
        if (!panel) return;
        let on = true;
        listFormats(delivery.brandId).then((r) => on && setList(r.own)).catch((e) => on && setError(e.message));
        return () => { on = false; };
    }, [panel, delivery.brandId]);
    if (!panel) return null;

    const pick = async (v: string) => {
        const name = v === NEW ? await ask({ title: "Guardar esta pieza como formato", body: "Queda de ejemplo en Formatos, para hacer otras con la misma forma.", input: "Nombre", placeholder: "Historia con personaje", confirm: "Guardar" }) : null;
        if (v === NEW && typeof name !== "string") return;
        setBusy(true); setError(null);
        try {
            if (v === NEW) {
                const f = await addFormat(delivery.brandId, { name: (name as string).slice(0, 80), deliveryId: delivery.id });
                setList((l) => [...(l ?? []), f]);
                onSaved(f.id);
            } else {
                await setDeliveryFormat(delivery.id, v || null);
                onSaved(v || null);
            }
        } catch (e) { setError((e as Error).message); }
        setBusy(false);
    };
    const now = delivery.formatId ?? "";
    return (
        <div className="px-5 pt-4 pb-5 border-t border-edge flex flex-col gap-2">
            {dialog}
            <div className="flex items-baseline justify-between gap-2">
                <p className="font-mono text-[10px] uppercase tracking-[.12em] text-fg-faint">Formato</p>
                {now && <Link to={`/dashboard/formatos?id=${now}`} className="text-[12px] text-fg-muted hover:text-fg no-underline">Abrirlo</Link>}
            </div>
            <select aria-label="Con qué formato se hizo" disabled={busy || !list} value={now} onChange={(e) => pick(e.target.value)}
                className="w-full h-9 px-2 text-[13px] text-fg bg-[var(--color-surface-1)] rounded-[var(--radius-md)] border border-edge outline-none focus:border-fg disabled:opacity-60">
                <option value="">Ninguno</option>
                {(list ?? []).filter((f) => !f.archived || f.id === now).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                <option value={NEW}>+ Guardarla como formato nuevo</option>
            </select>
            {error && <p role="alert" className="text-[12px] text-[var(--color-error)]">{error}</p>}
        </div>
    );
}
