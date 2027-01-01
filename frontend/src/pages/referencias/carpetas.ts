import type { BrandReference, MoodboardItem } from "../../lib/api";

export const SIN_ORDENAR = "Sin ordenar";
/** Las que se ofrecen siempre, en este orden. El resto lo inventa cada marca (las mismas en `routers/referencias.py`). */
export const BASE = ["Motion", "Video y escenas", "Foto", "Gráfica"];

/** Lo que hay en una carpeta: una referencia con nota, o una imagen suelta de la marca (las que usan las campañas). */
export type Cosa = { id: string; folder: string; ref: BrandReference; img?: undefined } | { id: string; folder: string; img: MoodboardItem; ref?: undefined };

export function juntar(refs: BrandReference[], images: MoodboardItem[]): Cosa[] {
    return [
        ...refs.filter((r) => !r.archived).map((ref) => ({ id: ref.id, folder: ref.folder, ref })),
        ...images.map((img) => ({ id: img.id, folder: img.board || SIN_ORDENAR, img })),
    ];
}

/** Las carpetas con algo adentro: las de siempre, las de la marca por nombre y, al final, lo que falta ordenar. */
export function carpetasDe(cosas: Cosa[]): string[] {
    const used = [...new Set(cosas.map((c) => c.folder))];
    const own = used.filter((f) => !BASE.includes(f) && f !== SIN_ORDENAR).sort((a, b) => a.localeCompare(b));
    return [...BASE.filter((f) => used.includes(f)), ...own, ...(used.includes(SIN_ORDENAR) ? [SIN_ORDENAR] : [])];
}

/** «3 videos · 6 imágenes», sin lo que está en cero. */
export function cuenta(cosas: Cosa[]): string {
    const v = cosas.filter((c) => c.ref?.item.kind === "video").length, i = cosas.length - v;
    return [v && `${v} ${v === 1 ? "video" : "videos"}`, i && `${i} ${i === 1 ? "imagen" : "imágenes"}`].filter(Boolean).join(" · ");
}
