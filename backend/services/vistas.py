"""
Versión liviana de las láminas de Entregas (openspec/changes/brand-integrations)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Los originales pesan mucho (una entrega de 17 láminas: 107 MB) y en el celular no terminaban de aparecer. En
pantalla se muestra una copia WebP; el original queda intacto y es el que se descarga.

La copia se hace la primera vez que alguien la pide y se guarda al lado del original (`<archivo>.m.webp`), así
sirve igual para las que entran por Studio, por Claude o desde una mesa, y se borra con la entrega.
"""
import os
import threading
import uuid
from functools import lru_cache
from pathlib import Path
from typing import Optional, Tuple

from PIL import Image, ImageOps

FILES_DIR = Path(__file__).parent.parent / "data" / "deliveries"
STATIC = "/static/deliveries/"
VIEW = "/static/deliveries-vista/"
IMAGE_EXT = {".png", ".jpg", ".jpeg", ".webp", ".gif"}
SIZES = {"m": 800, "g": 1600}      # ancho máximo: m = grilla y portadas · g = lámina abierta
_slots = threading.Semaphore(2)    # abrir un PNG de 6000 px ocupa memoria: de a dos


def view(url: Optional[str], size: str = "m") -> Optional[str]:
    """La URL de la copia liviana de una imagen de Entregas. Lo que no es eso, vuelve igual."""
    if not url or not url.startswith(STATIC) or Path(url).suffix.lower() not in IMAGE_EXT:
        return url
    return f"{VIEW}{size}/{url[len(STATIC):]}"


@lru_cache(maxsize=20000)
def _size(path: str, mtime: float) -> Optional[Tuple[int, int]]:
    try:
        with Image.open(path) as im:
            w, h = im.size
            return (h, w) if im.getexif().get(274) in (5, 6, 7, 8) else (w, h)   # foto de celular girada
    except Exception:
        return None


def size(url: Optional[str]) -> Optional[Tuple[int, int]]:
    """Ancho y alto (lee sólo el encabezado): la pantalla reserva el lugar antes de que cargue la imagen."""
    if not url or not url.startswith(STATIC):
        return None
    p = FILES_DIR / url[len(STATIC):]
    try:
        return _size(str(p), p.stat().st_mtime)
    except OSError:
        return None


def make(src: Path, size_key: str) -> Path:
    """La copia liviana, en disco. Si el original ya es liviano o no se puede leer, el original."""
    if src.stat().st_size < 150_000:
        return src
    out = src.with_name(f"{src.name}.{size_key}.webp")
    if out.exists():
        return out
    with _slots:
        if out.exists():
            return out
        tmp = src.with_name(f".{uuid.uuid4().hex[:8]}.tmp")
        try:
            with Image.open(src) as im:
                w = SIZES[size_key]
                im.draft("RGB", (w * 2, w * 2 * max(1, im.height // max(1, im.width))))   # JPEG grande: abre ya achicado
                icc = im.info.get("icc_profile")
                im = ImageOps.exif_transpose(im)
                alpha = "A" in im.getbands() or "transparency" in im.info
                if im.mode == "CMYK":
                    icc = None
                im = im.convert("RGBA" if alpha else "RGB")
                if im.width > w:
                    im = im.resize((w, max(1, round(im.height * w / im.width))), Image.LANCZOS)
                im.save(tmp, "WEBP", quality=84, method=4, **({"icc_profile": icc} if icc else {}))
            os.replace(tmp, out)
            return out
        except Exception as e:
            print(f"[vistas] no se pudo achicar {src.name}: {type(e).__name__}")
            return src
        finally:
            tmp.unlink(missing_ok=True)


def resolve(size_key: str, rel: str) -> Optional[Path]:
    """El original que corresponde a un pedido, sólo si es una imagen adentro de la carpeta de Entregas."""
    if size_key not in SIZES:
        return None
    root = FILES_DIR.resolve()
    p = (root / rel).resolve()
    if root not in p.parents or p.suffix.lower() not in IMAGE_EXT or not p.is_file():
        return None
    return p
