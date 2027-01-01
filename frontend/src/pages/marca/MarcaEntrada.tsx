import { useEffect, type ReactNode } from "react";
import { Navigate, useSearchParams } from "react-router";
import { useBrand } from "../../lib/BrandContext";
import { usePanel } from "../../lib/panel";
import { MarcaPage } from "../MarcaPage";
import { InicioPage } from "../InicioPage";
import { InicioMarcaPage } from "../InicioMarcaPage";
import { CerebroPage } from "./CerebroPage";

/** Marca: el cerebro para las marcas con panel; la pantalla de siempre para las demás (y para los links `?marca=`, que primero cambian de marca). */
export function MarcaEntrada() {
    const panel = usePanel();
    const { activeBrand } = useBrand();
    const [params] = useSearchParams();
    if (!panel || params.has("marca")) return <MarcaPage />;
    return activeBrand ? <CerebroPage key={activeBrand.id} brand={activeBrand} /> : null;
}

/** Inicio: lo que hay que hacer en la marca elegida. Sin panel, el de siempre, con todas las marcas (`/dashboard/todas`). */
export function InicioEntrada() {
    const panel = usePanel();
    const { activeBrand, setActiveBrandId } = useBrand();
    const [params, setParams] = useSearchParams();
    const wanted = params.get("marca")?.replace(/[^\w-]+$/, "");      // links directos, como en Marca
    useEffect(() => {
        if (!wanted) return;
        setActiveBrandId(wanted);
        setParams({}, { replace: true });
    }, [wanted, setActiveBrandId, setParams]);
    if (!panel) return <InicioPage />;
    return activeBrand ? <InicioMarcaPage key={activeBrand.id} brand={activeBrand} /> : null;
}

/** Pantallas que sólo existen con el panel: si la marca no lo tiene, a su Marca. */
export function SoloPanel({ children }: { children: ReactNode }) {
    const panel = usePanel();
    // Hasta saber qué marca es no se decide: si no, un link directo terminaba en Marca.
    if (useBrand().loading) return null;
    return panel ? <>{children}</> : <Navigate to="/dashboard/marca" replace />;
}
