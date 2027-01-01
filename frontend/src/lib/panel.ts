import { useBrand } from "./BrandContext";

/**
 * Marcas que ya usan el Studio nuevo (panel a la izquierda, cerebro y estrategia): changes/panel-y-cerebro.
 * Las demás siguen con la barra de arriba, igual que siempre. Sumar una marca = sumar su id acá.
 * El cliente nunca lo ve: entra por /cliente, que tiene su propio marco.
 */
const PANEL_BRANDS = ["coevo"];
/** Sólo para probar en la compu: `VITE_PANEL=todas` lo prende en todas las marcas. */
const ALL = import.meta.env.VITE_PANEL === "todas";

export function usePanel(): boolean {
    const { activeBrand, loading } = useBrand();
    // Mientras cargan las marcas, la última elegida: así el marco no cambia a mitad de camino.
    const id = activeBrand?.id ?? (loading ? localStorage.getItem("coevo-active-brand-id") : null);
    return !!id && (ALL || PANEL_BRANDS.includes(id));
}
