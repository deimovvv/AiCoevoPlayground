import { Link, useLocation } from "react-router";

/** Reportes para el equipo: el mes de producción, la pauta de la marca y la de todas las marcas juntas. */
const TABS = [
    { label: "El mes", to: "/dashboard/reporte" },
    { label: "Pauta", to: "/dashboard/pauta" },
    { label: "Todas las marcas", to: "/dashboard/pauta/marcas" },
];

export function ReportesTabs() {
    const { pathname } = useLocation();
    return (
        <nav className="h-12 mb-8 flex items-center gap-6 border-b border-edge" aria-label="Reportes">
            {TABS.map((t) => (
                <Link key={t.to} to={t.to} aria-current={pathname === t.to ? "page" : undefined}
                    className={`relative h-12 flex items-center text-[13px] no-underline transition-colors ${pathname === t.to ? "text-fg" : "text-fg-muted hover:text-fg"}`}>
                    {t.label}
                    {pathname === t.to && <span className="absolute inset-x-0 bottom-0 h-[2px] bg-fg" />}
                </Link>
            ))}
        </nav>
    );
}
