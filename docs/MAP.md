# Coevo Studio — Mapa

**El documento de entrada.** Qué es la app, qué hace hoy, y hacia dónde va en
funcionalidad. Si hay que leer un solo archivo para orientarse, es este.

**Actualizado:** 2026-10-03 · **Verificado contra el código** (no de memoria).

> Reemplaza como overview a `architecture.md`, `planning.md`, `product_vision_ux.md`
> y `pipeline.md` (en `docs/archive/`) y a `stack.md` y `tools.md` (borrados).
> Lo que el sistema hace, en detalle, está en `openspec/specs/`; lo propuesto, en
> `openspec/changes/`.

---

## 1. Qué es

Plataforma interna de Coevo para producir contenido de marca con IA — foco en
**moda en video, en español, con calce real** (ver
[market-positioning.md](negocio/market-positioning.md)). Cada marca carga sus assets
una vez (modelos, prendas, productos, fondos, looks) y todas las herramientas
los heredan.

Primero se usa para **vender output** a clientes (Koxis, PROMAN). El SaaS para
artistas de IA y marcas es una etapa posterior, no el plan actual.

### Tools, editor y skills — tres cosas distintas (2026-10-09)

| Qué | Para qué | Dónde vive |
|---|---|---|
| **Tool** | **genera** material nuevo, con pasos que el operador aprueba | la app (`tools/`) |
| **Editor** | **monta** un video con material que ya existe. Uno solo, para todo | la app (`components/workspace/VideoTimeline`) |
| **Skill** | Claude produciendo en la terminal y **descubriendo** qué funciona | `coevo-skills` |
| **MCP `coevo-studio`** | el puente: las skills **leen** la memoria de la marca y **escriben** en Studio (token de servicio de Access) | `mcp/coevo-studio/` |

A veces se genera material nuevo (tool → editor) y a veces se parte de material que ya
existe (directo al editor). Lo que una skill valida pasa a la app como **plantilla del
editor** o **receta de una tool** — no como una tool nueva. El editor y las skills comparten
el formato de proyecto `timeline.json`, para que Claude y la UI editen el mismo video.
Contrato: `openspec/specs/video-editor/` (con la referencia de `timeline.json` y la API).

---

## 2. Las pantallas (lo que ve el usuario)

| Sidebar | Ruta | Qué hace |
|---|---|---|
| **Inicio** | `/dashboard` | home |
| **Campañas** | `/dashboard/campanas` | el pedido de un cliente: brief → plan de tomas → piezas. Contenedor de entregables, imagen y video |
| **Entregas** | `/dashboard/entregas` | lo que se le entrega a la marca: láminas en fila, comentarios anclados, rondas, aprobación. Claude sube y corrige por el MCP |
| **Plan** | `/dashboard/entregas/plan` | el calendario de la marca (semana con horas, mes, tablero por fase): cuándo y en qué redes sale cada pieza, «Distribuir», «Confirmar la semana» (Postiz pendiente). Arriba, el claim y el ángulo del mes de la estrategia |
| **Marca (cerebro)** · **Pasarle contexto** · **Estrategia** | `/dashboard/marca` · `/dashboard/marca/contexto` · `/dashboard/estrategia` | sólo equipo y sólo las marcas de `frontend/src/lib/panel.ts` (hoy, Coevo), que además llevan el **panel a la izquierda** en lugar de la barra. Partes de la marca con aprobación e historial, distintas en cada una; contexto que Studio ubica y una persona confirma; pilares, semanas e ideas del mes. En esas marcas, Inicio es la lista de lo que hay que hacer en la marca (el de siempre, en `/dashboard/todas`) y hay **Storyboards** (`/dashboard/storyboards`). La Marca de siempre queda en `/dashboard/referencias`. Para probarlo en todas las marcas en local: `VITE_PANEL=todas`. `openspec/changes/panel-y-cerebro` |
| **Formatos** | `/dashboard/formatos` | sólo equipo y marcas con panel. La memoria visual: cada formato con su ejemplo, para qué sirve, qué hace falta y cómo se hace. La pieza la hace Claude (`ver_formatos` en el conector); la entrega apunta a su formato. `routers/formatos.py`, tabla `brand_formats` |
| **Referencias** | `/dashboard/referencias` | sólo equipo y marcas con panel. En **carpetas por lo que es cada cosa** (Motion, Video y escenas, Foto, Gráfica y las que invente la marca; lo nuevo de Pinterest entra en «Sin ordenar»). En cada una conviven las piezas con nota (qué le miramos, el original, a qué formato nuestro se parece; columna `folder`) y las imágenes sueltas de `brand.moodboards`, cuya carpeta es su `board`: por eso las campañas eligen una carpeta como moodboard. Claude las lee y las suma (`ver_referencias`, `guardar_referencia`). `routers/referencias.py`, tabla `brand_references` |
| **Perfil** | `/dashboard/perfil` | sólo equipo y marcas con panel. La grilla de Instagram de la marca, 3:4 y en su orden: arriba lo que viene (entregas que van a Instagram, e ideas de Estrategia con fecha que todavía no tienen pieza), abajo lo publicado (entregas marcadas y posteos hechos por afuera de Studio, tabla `brand_posts`). Se cambia el día (el de la idea lo acompaña), se marca «Ya se publicó» y se dice qué posteo es qué pieza. **No publica nada.** Claude la mira antes de proponer (`ver_perfil`: la lista y una imagen de la grilla). `routers/perfil.py` |
| **Material y documentos** | `/dashboard/marca/material` | la pantalla de Marca de siempre (documentos, material, tableros, campañas), para las marcas con panel. Se abre desde Marca |
| **Inicio** | `/dashboard` (logo «coevo») | lo primero al entrar: «Te toca» de todas las marcas (cambios, material nuevo, sin mandar, esperando al cliente) y las marcas con sus fotos, por tipo de trabajo |
| **Vista de cliente** | `/cliente` (equipo: «Ver como cliente») | Inicio · Entregas · **Calendario** (sólo plan mensual, para mirar) · **Mandar algo** (qué hay de nuevo → Bandeja del equipo) · Mi marca · Equipo. Selector de marca y claro/oscuro arriba |
| **Aprendizaje** | `/dashboard/entregas/plan` → Aprendizaje | correcciones por tipo (se clasifican solas), candidatos a regla (lo repetido 3 veces, con la lámina), reglas de la marca (las lee Claude en `ver_marca`), y por ángulo: piezas, a la primera, vueltas |
| **Marcas** | `/dashboard/brands` | Brand Kit: assets, DNA, voces, logos, looks |
| **Generar** | `/dashboard/generate` | catálogo de tools con pipeline |
| **Contenido** | `/dashboard/content` | biblioteca de todo lo generado |
| **Lab** | `/dashboard/lab` | sandbox libre de imagen y video (`ManualLabV2.tsx`) |
| **Ajustes** | | |

Fuera del sidebar: **Portal de cliente** (por token, sin login) para que el
cliente revise y apruebe piezas.

---

## 3. Arquitectura en una pantalla

```
FRONTEND  React 19 + Vite + Tailwind v4          BACKEND  FastAPI (Python 3.9 en el venv)
  pages/ (29)                                      main.py — 196 endpoints, 6.616 líneas
  tools/<id>/ (17) ── handlers por paso            services/ (39)
  lib/api.ts ── TODO pasa por acá                  tools/registry.json ── orden de pasos
  components/workspace/ ── patrón compartido       data/ ── JSON, sin base de datos
         │                                                │
         └────────────── HTTP 127.0.0.1:8000 ─────────────┘
                                                          │
                ┌────────────┬──────────────┬─────────────┼──────────────┐
              Fal          kie.ai        Google        ElevenLabs     OpenAI
         Kling, FLUX 3,   Seedance     Gemini (texto,    voz        GPT Image
         Nano Banana,   (siempre acá)  visión), Veo
         lip-sync, SAM2
```

**Gotchas que cuestan caro:**
- `ToolRunPage.tsx` tiene **15.291 líneas**. No sumarle lógica nueva: extraer a
  `components/workspace/` o a `tools/<id>/`.
- Una tool se registra en **dos lados**: `frontend/src/tools/registry.ts` (los
  handlers y aprobaciones) y `backend/tools/registry.json` (el orden de pasos y
  `hidden`). Un paso que esté en uno y no en el otro es código muerto.
- Key de Google: sólo `GEMINI_API_KEY` (proyecto de Coevo), o falla. `NANOBANANA_API_KEY`
  y la generación de imágenes por Google directo se eliminaron el 2026-10-06: era la key de
  Pixel (Monks). `veo_video.py` también usa `GEMINI_API_KEY`.

---

## 4. Estado actual por capacidad

`✅` funciona · `◐` parcial · `○` propuesto, sin implementar · `✕` a sacar

### Plataforma
| Capacidad | | Notas |
|---|---|---|
| Brand Kit (assets, DNA, multi-foto por prenda, logos) | ✅ | |
| Campañas: brief → plan → piezas, con `history[]` por pieza | ✅ | |
| Campañas: Dirección creativa (lee moodboard y luz antes de generar, sin brief) · un dueño por dominio · fondo literal | ✅ | `specs/campaigns` |
| Portal de cliente por token + reviews | ✅ | sin login de usuarios |
| Ledger de costos (estimador por corrida) | ✅ | `lib/pricing.ts`, `costLedger.ts` |
| Persistencia del estado de pipeline | ◐ | `data/pipeline_states/` |
| Login / multi-usuario | ○ | |
| Base de datos | ○ | hoy JSON en `backend/data/` |

### Patrón de pantalla — [workspace-template.md](producto/workspace-template.md)
| | | |
|---|---|---|
| Controles · selector al costado · canvas que no desaparece | ✅ | Lab, Campañas, Fashion Reel, Ecommerce Pack |
| Parámetros abajo del panel, junto a Generar | ✅ | Lab, Campañas |
| Resto de las tools | ○ | siguen con el layout viejo |
| `EditOverlay` dentro del canvas (hoy pantalla completa) | ○ | |

### Lab
| | | |
|---|---|---|
| Imagen y video, refs con `@img1`, dictado, Look & Feel | ✅ | |
| Inpaint con máscara (caja / varita SAM2 / pincel) | ✅ | sólo GPT Image |
| Consistencia (anclar identidad) | ⏸ | pausada a propósito; la lógica sigue en el código |

### Tools — [tools-audit.md](producto/tools-audit.md)
| Tool | | Nota |
|---|---|---|
| `ugc_creator` | ✅ | 6 pasos, 5 aprobaciones |
| `video_ad_creator` | ✅ | 8 pasos, 7 aprobaciones |
| `fashion_reel` | ✅ | + recetas de formato en UI (◐, ver §5) |
| `product_clip` | ✅ | |
| `content_analyzer` | ✅ | |
| `avatar_creator` · `product_sheet` · `product_spotlight` | ✅ | |
| `ecommerce_pack` | ◐ | la más usada; **le faltan las aprobaciones por toma** |
| `video_swap` · `carousel_creator` | ? | dudosas: definir si quedan |
| `scene_reconstruct` · `screen_mockup` · `fooh_subway` | ✕ | pasan a presets de Campañas |
| `fashion_editorial` | ✕ | **hecho**: oculta, sus cláusulas en `data/system/` |
| `static_ad` · `ad_creative_lab` | ✕ | ocultas; a borrar |

### Modelos (verificados en septiembre–octubre)
| Uso | Modelo | Vía |
|---|---|---|
| Imagen | Nano Banana 2 · GPT Image 2 | Fal · OpenAI |
| Video, default | **Kling V3 Pro** ($0.56 / 5s) | Fal |
| Video, más barato | Kling V3 Std · V2.6 Pro · V2.5 Turbo | Fal |
| Video, multi-referencia | **Seedance 2.5** (hasta 1080p) | **kie.ai, siempre** |
| Video, nuevo | FLUX 3 (una imagen) | Fal |
| Voz | ElevenLabs (español rioplatense) | |
| Lip-sync | Sync Lipsync v3 · HeyGen · OmniHuman | Fal / HeyGen |

**Candidatos a migrar** (research 2026-09-25): GPT Image 2.5 Flare — mejor
rankeado que lo que usamos, más barato y con máscara. FASHN para fidelidad de
estampado.

---

## 5. Hacia dónde va (funcionalidad)

La dirección de fondo: **menos tools, más pipelines con pasos que aprobás, y que
cada corrección enseñe al sistema.** Tres capas:

```
  PREPARAR           PRODUCIR                    TERMINAR            ENTREGAR
  ────────           ────────                    ────────            ────────
  Casting  ───────▶  Campañas (imagen) ───┐
  (look aprobado)    Fashion Reel  ───────┼───▶  Editor de video ──▶ Campaña ──▶ Portal
                     Product Clip  ───────┤      (timeline +                     del cliente
                     UGC / Video Ad ──────┘       comentarios)
```

### Las propuestas abiertas, en orden de dependencia

Cada una tiene su change en `openspec/changes/` (proposal · tasks · spec delta).

| # | Cambio | Qué resuelve | Spec | Estado |
|---|---|---|---|---|
| 1 | **Recetas de formato en Fashion Reel** | elegís un video conocido y lo completás, en vez de llenar campos | [fashion-reel-recipes.md](producto/fashion-reel-recipes.md) | ◐ **conectada** (movimiento, clips, encuadre, fondo del usuario); falta validar generando |
| 1b | **Fashion Reel desde una foto** | subís una foto, es el cuadro 1 tal cual, y los otros planos salen anclados a ella | `openspec/changes/fashion-reel-from-photo` | ◐ **construido**; falta validar generando |
| 2 | **Editor de video** | monta el video: recortes, notas que regeneran un clip, textos anclados, música, revisión automática, proyectos `timeline.json` que editan Claude y la UI | `openspec/specs/video-editor/` (vigente) · `changes/video-editor-next` | ● **hecho** en Fashion Reel y proyectos de carpeta · ○ resto en `video-editor-next` |
| 3 | **Campañas como centro del pedido** | imagen adentro; video corto animando una pieza; video largo lanzando la tool con todo precargado, y vuelve a la campaña | `openspec/changes/campaigns-as-hub` | ○ decidido, sin implementar |
| 4 | **Casting** | armar el look una vez (outfit sheet → character sheet con ropa) y reusarlo; ataca el drift de identidad y prenda | `openspec/changes/casting` | ○ absorbe `avatar_creator` y `product_sheet` |
| 5 | **Gates de Ecommerce Pack** | una toma → mostrar → confirmar → siguiente | [tools-audit.md](producto/tools-audit.md) §3 | ○ |
| 6 | **Presets de Campañas** | migrar scene_reconstruct, screen_mockup, fooh_subway | [tools-audit.md](producto/tools-audit.md) | ○ |
| 7 | **Capa de marca por código** | precio, prenda, logo animado sobre el video; el texto generativo se deforma | `openspec/specs/video-editor/` | ◐ textos hechos · bloques animados en `video-editor-next` |
| 8 | **Videos (sección por marca) y timeline generativo** | armar un video con la biblioteca de la marca; plantillas; tramos generados que se regeneran por prompt; un proyecto en 16:9 y 9:16 | `openspec/changes/video-editor-next` (§7) | ○ propuesto · primer caso: video catálogo de Morph |
| 9 | **Fotos de ficha con poses curadas** | librería de poses de Coevo por plano y género, selector por toma, estilo Catálogo / Editorial | `openspec/changes/catalog-poses-quality` | ○ propuesto |
| 10 | **Integraciones: Meta y Postiz** | métricas de la marca que se actualizan solas; lo programado y lo publicado, con sus números | `openspec/changes/brand-integrations` | ○ propuesto (hoy son pantallas de muestra) |

**El ciclo que conecta todo:** las recetas proponen, el editor muestra, el
comentario corrige y queda guardado en la receta. Es el mismo principio en
recetas, editor y casting: *la máquina propone, el humano aprueba, y lo aprobado
se reusa.*

---

## 6. Dónde está cada cosa

| Para saber… | Leer |
|---|---|
| Por qué algo está como está | [decisions-log.md](decisions-log.md) |
| El patrón de pantalla | [workspace-template.md](producto/workspace-template.md) |
| Qué tools se justifican | [tools-audit.md](producto/tools-audit.md) |
| Cómo correrlo en local | [setup.md](guias/setup.md) |
| Mercado, competencia, números | [market-positioning.md](negocio/market-positioning.md) · [competitive-research.md](negocio/competitive-research.md) · [financial-model.md](negocio/financial-model.md) |
| El estado de cada doc | [docs-audit.md](archive/docs-audit.md) |
