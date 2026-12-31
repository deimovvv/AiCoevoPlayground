import type { AdState, AdTest } from "./api";

/** Textos y formatos de la pauta, compartidos por la pantalla Pauta y por la entrega. */
export const usd = (n: number) => `USD ${n.toLocaleString("es-AR", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
export const num = (n: number) => n.toLocaleString("es-AR");
export const plural = (n: number, one: string, many: string) => `${num(n)} ${n === 1 ? one : many}`;
/** Fecha sola (AAAA-MM-DD) o con hora, sin que el huso corra el día. */
export const day = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString("es-AR", { day: "numeric", month: "long" });

export const STATE_LABEL: Record<AdState, string> = { por_cargar: "Falta cargarlo en Meta", activo: "En pauta", pausado: "Pausado" };
export const CHANNEL_LABEL = { meta: "Meta", chatgpt: "ChatGPT", linkedin: "LinkedIn", otro: "Otro" } as const;

/** El Administrador de anuncios de Meta, en la cuenta de la marca si se sabe cuál es. */
export const metaLink = (accountId: string | null) => `https://adsmanager.facebook.com/adsmanager/manage/campaigns${accountId ? `?act=${accountId}` : ""}`;

/** En qué está la prueba: un titular y qué corresponde hacer, según su propio plan. */
export function reading(t: AdTest): { title: string; body: string } {
    const { stage, day: d, decideOn, handsOffUntil } = t.verdict;
    const goal = plural(t.goalCalls, "llamada", "llamadas");
    const calls = t.totals.calls ?? 0;
    switch (stage) {
        case "cerrada": return { title: "Terminada", body: t.decision ?? "" };
        case "sin_empezar": return {
            title: t.startsOn ? `Empieza el ${day(t.startsOn)}` : "Todavía no empezó",
            body: `${usd(t.dailyUsd)} por día durante ${t.days} días. Sigue si trae ${goal} o más.`,
        };
        case "mirar": return { title: `Día ${d} de ${t.days}`, body: `Meta está aprendiendo: hasta el ${day(handsOffUntil!)} se mira y no se toca.` };
        case "en_curso": return { title: `Día ${d} de ${t.days}`, body: `Se decide el ${day(decideOn!)}: sigue con ${goal} o más.` };
        case "faltan_llamadas": return { title: "Toca decidir", body: "Falta anotar cuántas llamadas hubo." };
        case "seguir": return { title: "Conviene seguir", body: `Trajo ${plural(calls, "llamada", "llamadas")}. La meta era ${goal}.` };
        case "cambiar": return { title: "Conviene cambiar la pieza", body: `Trajo ${plural(calls, "llamada", "llamadas")} de ${t.goalCalls}. El plan dice probar otro comienzo.` };
        case "frenar": return { title: "Conviene frenar", body: "No trajo llamadas. El plan dice parar y seguir a mano." };
    }
}
