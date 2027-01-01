import { useEffect, useState } from "react";
import { Link } from "react-router";
import { backendUrl, getBrain, getInicio, getMonthStrategy, type Brain, type Brand, type InicioTask, type MonthStrategy } from "../lib/api";
import { cn } from "../lib/utils";
import { botonLinea, botonLleno } from "../components/workspace/PanelLado";

/**
 * Inicio de una marca con panel (changes/panel-y-cerebro): todo lo que hay que hacer, en una lista. Junta tres
 * cosas que vivían separadas: lo que espera en Entregas y la Bandeja, las piezas del mes y las partes de la marca.
 */
interface Todo { key: string; title: string; detail: string; late?: boolean; href: string; action: string; cover?: string | null; day?: string }

const pad = (n: number) => String(n).padStart(2, "0");
const now = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const dia = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString("es-AR", { weekday: "long", day: "numeric" }).replace(",", ""); };
const WHAT: Record<InicioTask["kind"], [string, string]> = {
    cambios: ["Hacer los cambios de", "Ver cambios"], material: ["Mirar lo que llegó:", "Abrir"],
    sin_mandar: ["Revisar", "Revisar"], esperando: ["Falta la respuesta de la marca:", "Abrir"],
};

export function InicioMarcaPage({ brand }: { brand: Brand }) {
    const today = now(), month = today.slice(0, 7);
    const [tasks, setTasks] = useState<InicioTask[] | null>(null);
    const [plan, setPlan] = useState<MonthStrategy | null>(null);
    const [brain, setBrain] = useState<Brain | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let on = true;
        const fail = (e: Error) => { if (on) setError(e.message); };
        getInicio(brand.id).then((x) => on && setTasks(x.today)).catch(fail);
        getMonthStrategy(brand.id, month).then((x) => on && setPlan(x)).catch(fail);
        getBrain(brand.id).then((x) => on && setBrain(x)).catch(fail);
        return () => { on = false; };
    }, [brand.id, month]);

    const name = new Date().toLocaleDateString("es-AR", { month: "long" });
    const title = `${name[0].toUpperCase()}${name.slice(1)} de ${brand.name}`;
    const ready = tasks && plan && brain;

    // Una pieza aprobada no es tarea; una con entrega en revisión sí, y lleva derecho a la entrega.
    const pieces: Todo[] = (plan?.ideas ?? []).filter((i) => i.delivery?.status !== "aprobada").map((i) => {
        const late = i.day < today;
        return {
            key: i.id, day: i.day, title: i.title, late, cover: i.delivery?.cover,
            detail: `${i.nextStep || (i.delivery ? "Falta aprobarla" : "Falta empezarla")} · ${late ? "tenía que salir" : "sale"} el ${dia(i.day)}`,
            href: i.delivery ? `/dashboard/entregas?id=${i.delivery.id}` : `/dashboard/estrategia?idea=${i.id}`, action: i.delivery ? "Ver la pieza" : "Abrir",
        };
    }).sort((a, b) => a.day!.localeCompare(b.day!));
    const linked = new Set((plan?.ideas ?? []).map((i) => i.delivery?.id).filter(Boolean));
    const waiting: Todo[] = (tasks ?? []).filter((t) => !linked.has(t.href.split("id=")[1])).map((t, i) => ({
        key: `t${i}`, title: `${WHAT[t.kind][0]} «${t.title}»`, detail: t.detail[0].toUpperCase() + t.detail.slice(1), late: t.urgency === 0, href: t.href, action: WHAT[t.kind][1], cover: t.cover,
    }));
    const shown = (brain?.parts ?? []).filter((p) => !p.hidden);
    const isEmpty = (p: (typeof shown)[number]) => !p.lead && !p.sections.length;
    const blank = shown.filter(isEmpty), toApprove = shown.filter((p) => !p.approved && !isEmpty(p));
    const list = (ps: typeof shown) => ps.map((p) => p.title).join(", ");
    const ofBrand: Todo[] = [
        ...(blank.length ? [{ key: "b", title: `Completar ${blank.length === 1 ? "una parte" : `${blank.length} partes`} de la marca`, detail: list(blank), href: `/dashboard/marca?parte=${blank[0].key}`, action: "Completar" }] : []),
        ...(toApprove.length ? [{ key: "a", title: `Aprobar ${toApprove.length === 1 ? "una parte" : `${toApprove.length} partes`} de la marca`, detail: list(toApprove), href: `/dashboard/marca?parte=${toApprove[0].key}`, action: "Leerlas" }] : []),
        ...(plan && !plan.ideas.length ? [{ key: "p", title: `Armar ${name}`, detail: "Todavía no hay ninguna pieza planeada.", href: "/dashboard/estrategia", action: "Ir a Estrategia" }] : []),
    ];
    const next = pieces.find((p) => !p.late);
    const total = plan?.ideas.length ?? 0;
    const groups: { title: string; items: Todo[] }[] = [
        { title: "Esperan una respuesta", items: waiting }, { title: `Piezas de ${name}`, items: pieces }, { title: "La marca", items: ofBrand },
    ].filter((g) => g.items.length);
    const first = groups[0]?.items[0]?.key;

    return (
        <div className="mx-auto max-w-[1100px]">
            <h1 className="text-[34px] leading-[1.1] text-fg">{title}</h1>
            {ready && <p className="mt-2 text-[15px] text-fg-muted">{total ? `${total} ${total === 1 ? "pieza planeada" : "piezas planeadas"}.${next ? ` La próxima sale el ${dia(next.day!)}.` : ""}` : groups.length ? "Esto es lo que falta." : "No hay nada pendiente."}</p>}
            {error && <p role="alert" className="mt-4 text-[13.5px] text-[var(--color-error)]">{error}</p>}
            {!ready && !error && <p className="mt-8 text-[14px] text-fg-muted">Cargando…</p>}
            {ready && groups.map((g) => (
                <section key={g.title} className="mt-9 pt-4 border-t border-edge">
                    <h2 className="mb-1 text-[21px] text-fg">{g.title} <span className="text-[14px] text-fg-muted">{g.title === "La marca" ? "" : g.items.length}</span></h2>
                    {g.items.map((t) => (
                        <div key={t.key} className="py-3.5 border-b border-edge flex flex-wrap items-center gap-x-4 gap-y-3">
                            {t.cover && <img src={backendUrl(t.cover)} alt="" className="w-[48px] h-[60px] shrink-0 rounded-[5px] object-cover bg-[var(--color-surface-2)]" />}
                            <div className="flex-1 min-w-[200px]">
                                <p className="text-[15.5px] leading-snug font-medium text-fg">{t.title}</p>
                                <p className={cn("mt-0.5 text-[13.5px]", t.late ? "text-[var(--color-brand)]" : "text-fg-muted")}>{t.detail}</p>
                            </div>
                            <Link to={t.href} className={cn(t.key === first ? botonLleno : botonLinea, "shrink-0")}>{t.action}</Link>
                        </div>
                    ))}
                </section>
            ))}
        </div>
    );
}
