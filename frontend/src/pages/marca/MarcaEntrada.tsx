import type { ReactNode } from "react";
import { Navigate, useSearchParams } from "react-router";
import { useBrand } from "../../lib/BrandContext";
import { usePanel } from "../../lib/panel";
import { MarcaPage } from "../MarcaPage";
import { CerebroPage } from "./CerebroPage";

/** Marca: el cerebro para las marcas con panel; la pantalla de siempre para las demás (y para los links `?marca=`, que primero cambian de marca). */
export function MarcaEntrada() {
    const panel = usePanel();
    const { activeBrand } = useBrand();
    const [params] = useSearchParams();
    if (!panel || params.has("marca")) return <MarcaPage />;
    return activeBrand ? <CerebroPage key={activeBrand.id} brand={activeBrand} /> : null;
}

/** Pantallas que sólo existen con el panel: si la marca no lo tiene, a su Marca. */
export function SoloPanel({ children }: { children: ReactNode }) {
    return usePanel() ? <>{children}</> : <Navigate to="/dashboard/marca" replace />;
}
