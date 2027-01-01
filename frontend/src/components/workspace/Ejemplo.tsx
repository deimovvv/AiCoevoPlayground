import { useEffect, useRef } from "react";
import { backendUrl, type DeliveryItem } from "../../lib/api";
import { cn } from "../../lib/utils";

/** Un video o una imagen de la memoria de la marca (Formatos, Referencias). El video se mueve solo mientras se ve en pantalla, sin sonido; con `controls` se puede escuchar. */
export function Ejemplo({ item, controls, className }: { item?: DeliveryItem; controls?: boolean; className?: string }) {
    const ref = useRef<HTMLVideoElement>(null);
    useEffect(() => {
        const v = ref.current;
        if (!v || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) v.play().catch(() => {}); else v.pause(); }, { threshold: 0.25 });
        io.observe(v);
        return () => io.disconnect();
    }, [item?.id]);
    if (!item) return <span className={cn("flex items-center justify-center p-4 text-center text-[13px] text-fg-muted", className)}>Falta un ejemplo</span>;
    if (item.kind !== "video") return <img src={backendUrl(item.view || item.url)} alt="" loading="lazy" className={cn(className, "object-contain")} />;
    return <video key={item.id} ref={ref} src={backendUrl(item.preview || item.url)} poster={item.poster ? backendUrl(item.poster) : undefined} muted loop playsInline preload="none" controls={controls} className={className} />;
}
