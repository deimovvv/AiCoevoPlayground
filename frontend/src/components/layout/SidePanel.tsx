import { Link, useLocation } from "react-router";
import { Brain, CalendarDays, ChartNoAxesColumn, Film, Grid3x3, House, Images, LayoutGrid, Inbox, Megaphone, Moon, Send, Sparkles, Sun, type LucideIcon } from "lucide-react";
import { useTheme } from "../../lib/theme";
import { useMe } from "../../lib/useMe";
import { cn } from "../../lib/utils";
import { BrandPicker } from "./BrandPicker";

/**
 * El panel de la izquierda (changes/panel-y-cerebro): la marca arriba y el recorrido del trabajo abajo,
 * pensar → hacer → medir. Sólo tiene lo que ya funciona: una sección nueva entra cuando existe.
 * Celular: la misma lista, en una fila que se desplaza.
 */
interface Item { label: string; href: string; icon: LucideIcon; match: string[] }

const GROUPS: { title?: string; items: Item[] }[] = [
    { items: [{ label: "Inicio", href: "/dashboard", icon: House, match: [] }] },
    {
        title: "Pensar", items: [
            { label: "Marca", href: "/dashboard/marca", icon: Brain, match: ["/dashboard/marca", "/dashboard/brand", "/dashboard/brands", "/dashboard/tableros"] },
            { label: "Estrategia", href: "/dashboard/estrategia", icon: CalendarDays, match: ["/dashboard/estrategia"] },
            { label: "Referencias", href: "/dashboard/referencias", icon: Images, match: ["/dashboard/referencias"] },
            { label: "Formatos", href: "/dashboard/formatos", icon: LayoutGrid, match: ["/dashboard/formatos"] },
        ],
    },
    {
        title: "Hacer", items: [
            { label: "Campañas", href: "/dashboard/campanas", icon: Megaphone, match: ["/dashboard/campanas", "/dashboard/campaigns", "/dashboard/mesas"] },
            { label: "Storyboards", href: "/dashboard/storyboards", icon: Film, match: ["/dashboard/storyboards"] },
            { label: "Crear", href: "/dashboard/produccion", icon: Sparkles, match: ["/dashboard/produccion", "/dashboard/generate", "/dashboard/content", "/dashboard/lab", "/dashboard/lab-v2",
                "/dashboard/editor", "/dashboard/ecommerce-batch", "/dashboard/voice-lab", "/dashboard/chat", "/dashboard/tools", "/dashboard/pipeline"] },
            { label: "Entregas", href: "/dashboard/entregas", icon: Send, match: ["/dashboard/entregas"] },
            { label: "Perfil", href: "/dashboard/perfil", icon: Grid3x3, match: ["/dashboard/perfil"] },
            { label: "Bandeja", href: "/dashboard/bandeja", icon: Inbox, match: ["/dashboard/bandeja"] },
        ],
    },
    {
        title: "Medir", items: [
            { label: "Resultados", href: "/dashboard/reporte", icon: ChartNoAxesColumn, match: ["/dashboard/reporte", "/dashboard/pauta", "/dashboard/integrations", "/dashboard/automations"] },
        ],
    },
];

export function SidePanel() {
    const { pathname } = useLocation();
    const { theme, toggle } = useTheme();
    const me = useMe();
    const isOn = (i: Item) => pathname === i.href || i.match.some((m) => pathname === m || pathname.startsWith(m + "/"));
    const small = [
        { label: "Todas las marcas", href: "/dashboard/todas" },
        { label: "Ver como cliente", href: "/cliente" },
        ...(me.role === "admin" ? [{ label: "Resumen", href: "/dashboard/clientes" }, { label: "Accesos", href: "/dashboard/accesos" }] : []),
    ];
    const themeButton = (
        <button onClick={toggle} aria-label={theme === "light" ? "Pasar a modo oscuro" : "Pasar a modo claro"}
            className="w-8 h-8 shrink-0 flex items-center justify-center rounded-full text-fg-muted hover:text-fg hover:bg-[var(--color-surface-2)] cursor-pointer">
            {theme === "light" ? <Moon size={15} /> : <Sun size={15} />}
        </button>
    );
    const logo = <Link to="/dashboard" title="Inicio" className="text-[20px] font-semibold tracking-[-0.045em] text-fg no-underline">coevo</Link>;

    return (
        <>
            <header className="md:hidden shrink-0 border-b border-edge bg-[var(--color-canvas)]">
                <div className="h-14 px-4 flex items-center gap-4">{logo}<BrandPicker top /><span className="ml-auto">{themeButton}</span></div>
                <nav aria-label="Secciones" className="h-11 px-2 flex items-center overflow-x-auto border-t border-edge">
                    {GROUPS.flatMap((g) => g.items).map((i) => (
                        <Link key={i.href} to={i.href} aria-current={isOn(i) ? "page" : undefined}
                            className={cn("h-full shrink-0 flex items-center px-3 text-[13px] no-underline border-b-[1.5px]", isOn(i) ? "text-fg border-fg" : "text-fg-muted border-transparent")}>
                            {i.label}
                        </Link>
                    ))}
                </nav>
            </header>

            <aside className="hidden md:flex w-[220px] shrink-0 flex-col rounded-[10px] border border-edge bg-[var(--color-surface-1)] py-4">
                <div className="px-5 mb-4">{logo}</div>
                {/* Afuera de la lista que se desplaza: el desplegable de marcas no se corta. */}
                <div className="px-3 mb-1 relative z-40 [&>div>button]:w-full [&>div>button>svg]:ml-auto"><BrandPicker top /></div>
                <nav aria-label="Secciones" className="flex-1 min-h-0 overflow-y-auto px-3 pt-2">
                    {GROUPS.map((g, n) => (
                        <div key={n} className="flex flex-col gap-px">
                            {g.title && <p className="px-2.5 pt-4 pb-1 text-[12px] text-fg-muted">{g.title}</p>}
                            {g.items.map((i) => (
                                <Link key={i.href} to={i.href} aria-current={isOn(i) ? "page" : undefined}
                                    className={cn("h-9 px-2.5 flex items-center gap-3 rounded-[var(--radius-md)] text-[14px] no-underline transition-colors",
                                        isOn(i) ? "bg-[color-mix(in_srgb,var(--color-warm)_22%,var(--color-surface-1))] text-fg font-medium" : "text-fg-muted hover:text-fg hover:bg-[var(--color-surface-2)]")}>
                                    <i.icon size={17} strokeWidth={1.6} /> {i.label}
                                </Link>
                            ))}
                        </div>
                    ))}
                </nav>
                <div className="mx-3 pt-3 border-t border-edge flex flex-col gap-1">
                    {small.map((l) => (
                        <Link key={l.href} to={l.href} className={cn("px-2.5 py-1 text-[13px] no-underline", pathname === l.href ? "text-fg" : "text-fg-muted hover:text-fg")}>{l.label}</Link>
                    ))}
                    <div className="pl-2.5 flex items-center justify-between">
                        <span className="text-[13px] text-fg-muted truncate" title={me.email ?? ""}>{me.email === "local" ? "local" : me.email?.split("@")[0]}</span>
                        {themeButton}
                    </div>
                </div>
            </aside>
        </>
    );
}
