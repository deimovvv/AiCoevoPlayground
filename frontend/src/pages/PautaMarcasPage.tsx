import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { ChevronRight } from "lucide-react";
import { useBrand } from "../lib/BrandContext";
import { getAllPauta, type AdStage, type AllPauta } from "../lib/api";
import { day, num, plural, reading, usd } from "../lib/pauta";
import { ReportesTabs } from "../components/workspace/ReportesTabs";

/**
 * La pauta de todas las marcas (changes/brand-integrations §6): dónde hay plata puesta y cuál pide una decisión.
 * Arriba lo que hay que decidir; abajo una fila por prueba, y al tocarla se abre la pauta de esa marca.
 * Sólo equipo: el servidor se lo niega a un cliente.
 */

type Row = AllPauta["tests"][number];
const mono = "font-mono text-[10px] uppercase tracking-[0.1em]";
const DECIDE: AdStage[] = ["frenar", "cambiar", "faltan_llamadas", "seguir"];
/** Las mismas columnas en el encabezado y en cada fila. */
const cols = "md:grid md:grid-cols-[minmax(0,1.5fr)_minmax(0,1.3fr)_minmax(0,1.2fr)_90px_110px_20px] md:gap-6 md:items-center";

function Money({ t }: { t: Row }) {
    const { spend } = t.totals;
    const pct = spend !== null ? Math.min(100, (spend / t.budgetUsd) * 100) : 0;
    return (
        <span className="block">
            <span className="block text-[14px] tabular-nums text-fg">{spend !== null ? usd(spend) : "—"} <span className="text-fg-muted">de {usd(t.budgetUsd)}</span></span>
            <span aria-hidden className="mt-1.5 block h-[3px] bg-[var(--color-surface-2)]"><span className="block h-full bg-fg" style={{ width: `${pct}%` }} /></span>
        </span>
    );
}

/** El titular: cuántas piden una decisión o, si ninguna, cuántas hay andando. */
function headline(rows: Row[]): string {
    const decide = rows.filter((t) => DECIDE.includes(t.verdict.stage)).length;
    if (decide) return `${plural(decide, "prueba", "pruebas")} para decidir`;
    const live = rows.filter((t) => t.verdict.stage !== "sin_empezar").length;
    return live ? `${plural(live, "prueba", "pruebas")} en marcha` : "Nada en marcha todavía";
}

export function PautaMarcasPage() {
    const { setActiveBrandId } = useBrand();
    const go = useNavigate();
    const [data, setData] = useState<AllPauta | null>(null);
    const [err, setErr] = useState<string | null>(null);

    useEffect(() => {
        let alive = true;
        getAllPauta().then((x) => alive && setData(x)).catch((e) => alive && setErr((e as Error).message));
        return () => { alive = false; };
    }, []);

    const open = (brandId: string) => { setActiveBrandId(brandId); go("/dashboard/pauta"); };
    const rows = data?.tests ?? [];
    const decide = rows.filter((t) => DECIDE.includes(t.verdict.stage));

    return (
        <div className="h-full overflow-y-auto">
            <div className="max-w-[1080px] mx-auto pb-20">
                <ReportesTabs />
                {err && <p role="alert" className="text-[13px] text-[var(--color-error)]">{err}</p>}
                {!data && !err && <p className="text-[13px] text-fg-faint">Cargando…</p>}
                {data && (
                    <>
                        <h1 className="text-[34px] md:text-[44px] leading-[1.02] font-light tracking-[-0.04em] text-fg">{rows.length ? headline(rows) : "Ninguna marca tiene pauta"}</h1>
                        <p className="mt-3 max-w-[60ch] text-[15px] leading-relaxed text-fg-muted">
                            {rows.length ? "" : "Elegí una marca para anotar su primera prueba. "}Cada marca paga en Meta, con su propia cuenta.
                        </p>

                        {decide.length > 0 && (
                            <section className="mt-12">
                                <h2 className={`${mono} min-h-11 flex items-center gap-3 border-t border-fg text-fg`}>Para decidir <span className="text-fg-faint">{decide.length}</span></h2>
                                <ul>
                                    {decide.map((t) => (
                                        <li key={t.id} className="border-t border-edge">
                                            <button onClick={() => open(t.brandId)} className="w-full py-3.5 flex gap-3 text-left cursor-pointer group">
                                                <span aria-hidden className="mt-[7px] w-1.5 h-1.5 shrink-0 rounded-full bg-[var(--color-brand)]" />
                                                <span className="flex-1 text-[14.5px] leading-snug text-fg"><span className="font-medium group-hover:underline underline-offset-4">{t.brandName}</span> · {reading(t).title}. <span className="text-fg-muted">{reading(t).body}</span></span>
                                                <ChevronRight size={15} className="mt-0.5 shrink-0 text-fg-faint" />
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        )}

                        {rows.length > 0 && (
                            <section className="mt-12">
                                <div className={`${mono} min-h-11 flex items-center border-t border-fg text-fg-faint ${cols}`}>
                                    <h2 className="text-fg">Pruebas <span className="ml-2 text-fg-faint">{rows.length}</span></h2>
                                    <span className="hidden md:block">En qué está</span>
                                    <span className="hidden md:block">Gastado</span>
                                    <span className="hidden md:block">Llamadas</span>
                                    <span className="hidden md:block">Cada una costó</span>
                                </div>
                                {rows.map((t) => {
                                    const { calls, costPerCall } = t.totals;
                                    const { stage, decideOn } = t.verdict;
                                    return (
                                        <div key={t.id} className="relative border-t border-edge">
                                            <button onClick={() => open(t.brandId)} className={`w-full py-4 text-left cursor-pointer group ${cols}`}>
                                                <span className="block min-w-0 pr-7 md:pr-0">
                                                    <span className="block text-[16px] text-fg group-hover:underline underline-offset-4">{t.brandName}</span>
                                                    <span className="block mt-0.5 text-[13px] text-fg-muted truncate">{t.name}</span>
                                                </span>
                                                <span className="block mt-2 md:mt-0 text-[14px] leading-snug text-fg">
                                                    {DECIDE.includes(stage) ? `Terminaron los ${t.days} días` : reading(t).title}
                                                    {(stage === "mirar" || stage === "en_curso") && <span className="block text-[12px] text-fg-muted">{stage === "mirar" ? "se mira y no se toca" : `se decide el ${day(decideOn!)}`}</span>}
                                                </span>
                                                <span className="block mt-3 md:mt-0"><Money t={t} /></span>
                                                <span className="mt-3 md:mt-0 inline-block md:block text-[14px] tabular-nums text-fg">{calls !== null ? num(calls) : "—"} <span className="text-fg-muted">de {t.goalCalls}<span className="md:hidden"> llamadas</span></span></span>
                                                <span className={`mt-3 md:mt-0 md:block text-[14px] tabular-nums text-fg ${costPerCall === null ? "hidden" : "inline-block"}`}><span className="md:hidden text-fg-muted">&nbsp;· </span>{costPerCall !== null ? usd(costPerCall) : "—"}<span className="md:hidden text-fg-muted"> cada una</span></span>
                                                <ChevronRight size={15} className="absolute right-0 top-5 md:static text-fg-faint" />
                                            </button>
                                        </div>
                                    );
                                })}
                            </section>
                        )}

                        {data.idle.length > 0 && (
                            <section className="mt-12">
                                <h2 className={`${mono} min-h-11 flex items-center gap-3 border-t border-fg text-fg`}>Sin pauta <span className="text-fg-faint">{data.idle.length}</span></h2>
                                <div className="pt-1 flex flex-wrap gap-2">
                                    {data.idle.map((b) => <button key={b.id} onClick={() => open(b.id)} className="h-9 px-3 rounded-[4px] border border-edge text-[13px] text-fg-muted hover:text-fg hover:border-fg cursor-pointer">{b.name}</button>)}
                                </div>
                            </section>
                        )}
                    </>
                )}
            </div>
        </div>
    );
}
