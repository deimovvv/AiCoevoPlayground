---
proyecto: AiCoevoPlayground
organismo: Coevo
marca_studio: 
pregunta: ¿Studio puede producir el contenido de cada marca con su memoria guardada, sin rehacer el criterio cada vez?
actualizado: 2026-11-09
url: https://claude.ai/artifact/5hKZbU2L4BL5Ja5ySgSPFn
---

## Systems
<!-- Nombre | hecho / a medias / falta / no aplica | link al documento | fecha | nota.
     «hecho» sólo con link y fecha (si no, cuenta como a medias). Lo detectado solo queda «a medias»: revisarlo. -->
- Foundation System | a medias | docs/negocio/que-es-coevo-studio.md | 2026-11-09 | qué es Studio; falta el porqué escrito como foundation
- Brand Audit | a medias | docs/negocio/auditoria-coevo-studio.md | 2026-11-09 | hecha desde adentro: vale como hipótesis
- Industry Study | falta |  |  | 
- Market System | a medias | docs/negocio/mapa-de-mercado-coevo-studio.md | 2026-11-09 | 27 jugadores verificados; falta que Gonzalo lo apruebe
- Audience System | falta |  |  | 
- Brand System | falta |  |  | 
- Voice System | falta |  |  | 
- Design System | a medias | frontend/src/index.css | 2026-10-09 | tokens en código; falta el DESIGN.md
- Offer System | a medias | docs/negocio/pricing-credits.md | 2026-10-13 | detectado solo: revisar
- Roadmap System | a medias | docs/negocio/rumbo-2026-2028.md | 2026-10-16 | detectado solo: revisar
- Content System | falta |  |  | 
- Sales System | falta |  |  | 
- Operation System | falta |  |  | 
- Web System | no aplica |  |  | es herramienta interna; la web es de coevo-web
- Care System | falta |  |  | 
- Metrics System | falta |  |  | 

## Decisiones
- 2026-12-02 · Gonzalo · Tope de gasto por persona en Accesos: se registra quién generó cada cosa; los admin no tienen tope (`openspec/changes/tope-por-persona`). En producción.
- 2026-12-02 · Gonzalo · El storyboard se crea desde la campaña («Nuevo storyboard»); la marca abre en el tablero, con sus links y su estrategia. En producción.
<!-- AAAA-MM-DD · quién · qué se decidió · (reemplaza: …) — la más nueva arriba -->
- 2026-11-24 · Gonzalo · Studio se usa desde cualquier Claude (claude.ai y Claude Code) con el login de cada uno: `openspec/changes/studio-en-claude`, por pasos. La nota de versión de una entrega es una frase (la ve el cliente); lo interno va en la ficha.
- 2026-11-09 · Gonzalo · Aprobado el change `modulos`. Fase 1 hecha: lo producido va a Entregas desde Producción y las reglas aprendidas entran al prompt de las tools.
- 2026-11-09 · Gonzalo · La herramienta es como Genera (brief, inputs al costado, resultados); los nodos son la vista del equipo. El tablero de Pinterest es clave, sobre todo para Campaña: se importa pegando el link de un tablero público (comprobado: feed .rss, 25 pines, imágenes en original) y queda en Marca. PDP carga una carpeta entera y genera de a una prenda.
- 2026-11-09 · Gonzalo · Las pantallas usan el design system de Coevo (coevo-web/docs/design-system.md) y no muestran nombres de herramientas: se ven módulos. Se llaman playbooks: PDP, Campaña, Motion, Casting, Talking, Retail Kit, Material Lab (a confirmar). Cada uno se ve en nodos con fotos. Sin amarillo.
- 2026-11-09 · Claude (propuesta) · Change `openspec/changes/modulos`: un motor (skill + modulo.json, corre igual desde Studio y desde el chat), todo a Entregas, el rechazo se vuelve regla, pipeline en nodos. Trae el roadmap de Studio en cuatro fases.
- 2026-11-09 · Gonzalo · Producción se ordena en módulos de tres columnas (brief con lo de Marca · lienzo · estilos de la marca), tomando la estructura de Genera.space, no su marca. Maqueta: https://claude.ai/artifact/TmwZbNqejZNEVMqCxi3pb6
- 2026-11-09 · Gonzalo · Los módulos no se construyen de cero: juntan las 19 herramientas que Studio ya tiene (15 escondidas). Lo único que falta es Colores y materiales.
- 2026-11-09 · Gonzalo · Un motor, varias puertas: Coevo Studio es la central; un estudio de moda con nombre propio sería otra puerta al mismo motor, sólo cuando haya marcas pagando por usarlo solas. Morph necesita otro nombre (Morph Studio existe).
- 2026-11-09 · Gonzalo · «Neexis para moda» no se hace aparte (ya existe: CLO-SET AI Visualizer, Style3D). Sí: aceptar un render 3D como entrada de Fotos de producto.
- 2026-11-09 · Gonzalo · Se dice «módulo», no «receta».
- 2026-11-09 · Gonzalo · La Bandeja pide lo que falta en vez de hacer clasificar cada imagen a mano. Marca se lee entera y se edita en el lugar: https://claude.ai/artifact/4EeBQpPVJcCdS9M862ZvKS

## Esta semana
- **Storyboard en Entregas, en producción (2026-11-28):** tipo «storyboard» con cuadros numerados por clip, aprobar o pedir cambio por cuadro, guías 9:16 y 4:5, y por el conector (`subir_entrega` con `cuadros`). Falta probarlo con una pieza real de Koxis.
- **Storyboard y mesas, propuesto (2026-11-28):** después de mirar Piko, la campaña pasa a tener mesas (el Lab adentro, por persona o escena) y el storyboard es una entrega con cuadros numerados, variantes por cuadro y «Ir a la mesa». Claude trabaja desde el chat de cada uno. Boceto y pasos en `openspec/changes/storyboard-y-mesas/`.
- **Studio en claude.ai, paso 1 en producción (2026-11-24):** el MCP en `app.coevoagency.com/mcp` con el login de cada uno (OAuth sobre Cloudflare), sólo leer; un cliente ve sólo su marca (probado). Falta sumar `oauth/authorize` en Cloudflare (Gonzalo, guía `docs/guias/studio-en-claude.md`) y la prueba con Keyla. Avisado a autopoiesis, morph-site, alguna-web y coevo-web. También: la puerta reacomodada (tres tamaños, nada pisado) y la nota de versión corta.
- **Tablero de Pinterest, listo en Marca (2026-11-09):** se pega el link de un tablero público; imágenes en buena calidad, sin duplicados, y «Actualizar» trae sólo los pines nuevos. Probado con un tablero real y desplegado en app.coevoagency.com. De paso se borró código muerto en Video Ad Creator (7 imports y una función sin uso): los errores de TypeScript bajaron de 14 a 7, todos viejos.
- **Lo que está conectado y lo que no (revisado en el código, 2026-11-09):**
  - Marca → Producción: **sí.** Las 17 herramientas con pantalla leen la marca activa.
  - Producción → Entregas: **ahora sí** (2026-11-09). Antes ninguna tool mandaba (el «2 de 19» de la primera revisión estaba mal); ahora Producción lista lo terminado y se manda con un botón.
  - Rechazo → regla de la marca: **sí**, en Entregas (tipo de comentario, candidato a la tercera, «Hacer regla»). Desde 2026-11-09 las reglas también entran al prompt de las tools.
  - Skills → Studio: **por un solo lado.** Por el MCP, una skill lee la marca, sube entregas y anota costos, pero no puede correr un módulo. Las herramientas de Studio y las skills de coevo-skills hacen el mismo trabajo con código distinto: hay **dos motores**.
  - Tamaño: `backend/main.py` tiene 7.017 líneas y 198 rutas; `ToolRunPage.tsx` unas 15.300.
- **Mapa de mercado (2026-11-09):** video de moda en español ya no es hueco (8 de 12 lo tienen; Curva y Estudio Atlas cobran en pesos). Ninguno de los 12 de moda aprende de los resultados. El más peligroso: Delfi (servicio, cobra por foto aprobada, Falabella/Ripley/Liverpool, app en Tiendanube).
- Maquetas de Marca y de Producción (Koxis) publicadas; Genera.space estudiado módulo por módulo.

## Próximo
- Fase 2 del change `modulos`: pantalla de tres columnas empezando por PDP (carpeta, una prenda por vez, reglas en su prompt).
- Que todo módulo termine en Entregas, y que tres rechazos con el mismo motivo propongan una regla en Marca.
- Revisar el mapa de mercado: el diferencial pasa de «video en español» (ya lo tienen 8 de 12) a «la memoria que aprende». Mirar Delfi de cerca.
- Ordenar el catálogo de Koxis (52 fotos subidas, catálogo vacío).

## Historial
<!-- ### AAAA-MM-DD y abajo lo que pasó. El estado de arriba se reescribe; esto sólo crece. -->
### 2026-11-09
- Se armó el informe. Reset de Marca, Producción y Bandeja en maquetas; auditoría de Studio (el diferencial es el sistema de criterio).
