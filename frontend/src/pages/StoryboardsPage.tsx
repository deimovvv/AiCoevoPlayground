import { useEffect, useState } from "react";
import { Link } from "react-router";
import { backendUrl, listDeliveries, type DeliverySummary } from "../lib/api";
import { useBrand } from "../lib/BrandContext";
import { botonLinea } from "../components/workspace/PanelLado";

/** Los storyboards de la marca. Se aprueban cuadro por cuadro en su entrega, que es donde viven. */
const ESTADO: Record<string, string> = { en_revision: "Falta aprobarlo", cambios: "Con cambios pedidos", aprobada: "Aprobado" };

export function StoryboardsPage() {
    const { activeBrand } = useBrand();
    const id = activeBrand?.id;
    const [list, setList] = useState<DeliverySummary[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    useEffect(() => {
        if (!id) return;
        let on = true;
        setList(null); setError(null);
        listDeliveries(id).then((d) => on && setList(d.filter((x) => x.kind === "storyboard"))).catch((e) => on && setError(e.message));
        return () => { on = false; };
    }, [id]);

    return (
        <div className="md:h-full md:overflow-y-auto">
            <div className="mx-auto max-w-[1240px] px-5 py-7 md:px-10 md:py-10">
                <h1 className="text-[32px] leading-[1.1] text-fg">Storyboards</h1>
                <p className="mt-2 text-[15px] text-fg-muted">Cada video, cuadro por cuadro, antes de producirlo.</p>
                {error && <p role="alert" className="mt-6 text-[13.5px] text-[var(--color-error)]">{error}</p>}
                {list && !list.length && (
                    <div className="mt-9 pt-6 border-t border-edge">
                        <p className="text-[17px] text-fg">Todavía no hay ninguno.</p>
                        <p className="mt-1 mb-4 max-w-[52ch] text-[14.5px] text-fg-muted">Se arman adentro de una campaña, con «Nuevo storyboard». Después aparecen acá para aprobar cada cuadro.</p>
                        <Link to="/dashboard/campanas" className={botonLinea}>Ir a Campañas</Link>
                    </div>
                )}
                {!!list?.length && (
                    <div className="mt-9 pt-6 border-t border-edge grid gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
                        {list.map((d) => (
                            <Link key={d.id} to={`/dashboard/entregas?id=${d.id}`} className="group block no-underline">
                                <span className="block aspect-video rounded-[8px] overflow-hidden bg-[var(--color-surface-2)]">
                                    {d.cover && <img src={backendUrl(d.cover)} alt="" className="w-full h-full object-cover object-top" />}
                                </span>
                                <span className="mt-2.5 block text-[15.5px] font-medium text-fg group-hover:underline underline-offset-2">{d.title}</span>
                                <span className="block text-[13.5px] text-fg-muted">{d.items} {d.items === 1 ? "cuadro" : "cuadros"} · {ESTADO[d.status] ?? d.status}</span>
                            </Link>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
