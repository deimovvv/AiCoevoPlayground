# Coevo Studio — Decisions Log

Bitácora cronológica de **decisiones de diseño / producto** que no son obvias en el código.
El "qué" está en el repo. Este archivo guarda el "por qué" y el "qué considerás antes de cambiarlo".

Cada entrada tiene fecha, contexto, decisión tomada, alternativas descartadas y "qué pasó después".

---

## Índice — decisiones vigentes

Este log es **cronológico** y algunas entradas viejas quedaron superadas: están
marcadas con ⚠️ **SUPERADA** donde aparecen. Para saber qué rige **hoy**, empezar
por acá. Lo que el sistema hace está en `openspec/specs/`; lo propuesto, en
`openspec/changes/`.

| Tema | Decisión vigente | Entrada |
|---|---|---|
| Modelo de negocio | Vender output primero; el SaaS es una etapa posterior | 2026-09 "Output primero" |
| Qué es una tool | Pipeline con pasos que el operador aprueba; lo demás es preset de Campañas | 2026-09-25 · `specs/tool-catalog` |
| Pantalla | Controles · selector al costado · canvas que no desaparece | 2026-09 "Workspace de 3 columnas" · `specs/workspace-layout` |
| Visual | **Paleta «sistema», la misma de la web** (grises fríos, celeste para lo fino, salmón como señal, Instrument Sans, títulos livianos); menú arriba. `?paleta=papel` vuelve a la anterior. El oscuro (rosa) sigue disponible | 2026-10-31 (antes: papel cálido + rojo, 2026-10-19) |
| Panel y cerebro de marca | Panel a la izquierda por lista de marcas (hoy, Coevo); cada marca con sus propias partes y estrategia; las herramientas de Crear son las mismas para todas | 2027-01-01 · `changes/panel-y-cerebro` |
| Formatos | Memoria visual abierta, por marca; no es una herramienta: la pieza la hace Claude leyendo el formato | 2027-01-01 "Formatos" |
| Referencias | En carpetas por lo que es cada cosa, con qué le miramos; los tableros siguen siendo de cada persona | 2027-01-01 "Referencias" |
| Perfil | La grilla de Instagram sale de Entregas, Estrategia y lo ya publicado; «publicada» es una marca a mano, Studio no publica | 2027-01-01 "Perfil" |
| Seedance | Siempre por kie.ai | 2026-10-01 · `specs/video-generation` |
| Lab | v2 es el único; v1 borrado | 2026-06 "Lab v2 reemplaza a Lab v1" |
| Portal | Por token, sin cuentas; el cliente no encarga trabajo | 2026-08 "Accesos al portal" |
| Pose y calce | Endpoints especializados, no pelear por prompt | 2026-09 "Pose y calce" |
| Fashion Editorial | Convertida en preset de Campañas (hecho) | 2026-09-25 |
| Campañas | Centro del pedido: imagen adentro, video lanzando la tool | 2026-10-03 · `changes/campaigns-as-hub` |
| Diseño gráfico por marca | Lo hace **Claude Design** con un Design System por marca que arma y controla Coevo (el cliente no lo ve). Studio no diseña: guarda el link y la memoria que no es gráfica (foto, caras, catálogo, aprobaciones) | 2026-10-21 · `changes/studio-v2` M.5 (pendiente) |
| Archivos de Claude Design por marca | Tres, siempre con el mismo nombre: **«Marca · Design system»** (manual aprobado, un solo responsable), **«Marca · Aplicaciones»** (formatos y pruebas por aprobar, diseño; reemplaza a «Exploraciones») y **«Marca · Piezas»** (trabajo real, equipo) | 2026-11-03 · `producto/operacion.md` §10 |
| Marca, no cliente | En Studio la unidad es siempre la **marca**; el cliente (empresa o persona que paga) sólo aparece en la ficha comercial. La vista de todas las marcas se llama «Resumen» | 2026-10-21 · `changes/studio-v2` O.7 |
| Nombre «Proyecto» | En pantalla se dice **Proyecto**, no «Campaña»: sirve para moda, concesionarias e inmobiliarias. En código, base y MCP sigue siendo `campaign`; el editor dice «video», no «proyecto» | 2026-10-20 · `changes/studio-v2` |
| Referencias de Campañas | Un dueño por dominio; el moodboard se lee (texto), el fondo se usa literal | 2026-10-12 · `specs/campaigns` |
| Keys de Google | Sólo la de Coevo (`GEMINI_API_KEY`) o falla; nunca una de Monks | 2026-10-06 |
| Timeline | Sección **Videos** por marca; tramos generados que se regeneran por prompt; un proyecto, 16:9 y 9:16 | 2026-10-15 · `changes/video-editor-next` §7 |
| Fotos de ficha | Poses curadas de Coevo por plano y género; estilo Catálogo / Editorial | 2026-10-15 · `changes/catalog-poses-quality` |
| Estrategia | Un motor (skills + criterio + memoria de marca + circuito), cuatro líneas (Morph, Coevo Studio, sistemas, arte y tecnología); no SaaS | 2026-10-16 · `docs/negocio/estrategia-motor.md` |
| Curva (self-serve de moda, AR) | No cambia el rumbo: no SaaS. Es el piso de precio de Morph y la vara de comparación | 2026-10-24 · `negocio/competitive-research.md` |
| Infraestructura | FastAPI + PostgreSQL + SQLAlchemy 2 + Alembic; archivos en R2; migrar de a una | 2026-10-09 · `changes/infra-v1` |
| Servidor de producción | Hostinger VPS KVM 2 (2 vCPU/8 GB) + Cloudflare (Pages, Access, Tunnel, R2) | 2026-10-13 · `infra-v1`, `docs/guias/produccion.md` |
| Remotion | Gratis hasta 3 empleados; después US$100/mes mínimo → reemplazarlo antes de crecer | 2026-10-13 · `infra-v1` |
| Reportes a clientes | Se leen de Postiz (ya resuelve Meta orgánico); una plataforma multi-marca, nunca un dashboard por cliente | 2026-10-09 · `changes/brand-integrations` |
| Tools / editor / skills | Tool genera · editor monta (uno solo) · skill descubre; lo validado pasa a la app como plantilla o receta | 2026-10-09 |
| Dónde se trabaja | En `app.coevoagency.com` (servidor = fuente de verdad); lo local es sólo desarrollo | 2026-10-17 |
| Login | Equipo: Cloudflare Access (PIN por mail) + el backend verifica el JWT | 2026-10-17 · `docs/guias/produccion.md` |
| Tipo de trabajo | Cada marca es **proyectos** (encargos, sin calendario; ángulo = proyecto) o **plan mensual** (Coevo Studio: ángulos, calendario, publicación). Aprendizaje para las dos | 2026-10-31 |
| Ficha de marca | **Primero lo que la marca es** (Quién es · Cómo habla), después Cómo se ve, Estrategia y, abajo y chico, Productos o servicios · Personas · Formatos aprobados. «Para completar» con su acción reemplaza el «2 de 6» y los 4 botones. Sin «FALTA» para lo que no aplica; el cliente no ve alarmas | 2026-10-31 · M.14 |
| Al entrar | **Inicio** (`/dashboard`, el logo): «Te toca» de todas las marcas + las marcas con sus fotos, por tipo de trabajo. Sin plata (eso sigue en Resumen, admin) | 2026-10-31 |
| Lo que ve el cliente | Calendario **de sólo lectura** si tiene plan mensual (las fechas las arma Coevo; si algo no va, lo dice en la pieza). «Mandar material» → **«Mandar algo»**: qué es + para qué + archivos, con el circuito a la vista. Selector de marca por tipo de trabajo | 2026-10-31 |
| Circuito de una pieza | Ángulo + fase por pieza; Plan (calendario, propuesta hasta confirmar); voz y escritos se clasifican solos; regla = la decide una persona | 2026-10-31 · `changes/brand-integrations` |
| Cómo funciona Studio | **Recordar** (Marca), **mostrar** (Entregas), **aprender** (Plan). Lo que no entra ahí va a una skill. Producción queda, a revisar. Es descripción, no venta: la frase que vende vive en `coevo-web` | 2026-10-31 · `docs/producto/operacion.md` §1b |
| Rol de Studio | Casa de la marca + vitrina del cliente; se produce en el taller (Claude). Sin canvas propio (salvo video); la crew es relato, no pantalla | 2026-10-18 · `changes/studio-v2` |
| Campaña y storyboard | Campaña = espacio de trabajo con **mesas** (el Lab adentro, sin canvas nodal); storyboard = entrega con cuadros numerados; el número de cuadro une mesa y storyboard; Claude trabaja desde el chat de cada uno | 2026-11-28 · `changes/storyboard-y-mesas` |

---

## 2026-11-13 — El aviso al cliente sale por WhatsApp, desde una persona

**Contexto:** el aviso por mail existía (`mailer.py`, Resend), pero producción no tiene la key de Resend: Koxis nunca recibió nada.
**Decisión:** en una entrega ya mandada, el botón «Avisar por WhatsApp» abre el WhatsApp de quien la manda con el mensaje y el link listos. No cuesta nada y llega de una persona, no de un sistema. El mail queda de respaldo cuando se cargue la key.
**Antes de cambiarlo:** el WhatsApp automático (API de Meta: cobra por mensaje y pide plantillas aprobadas) se evalúa cuando haya más clientes.

## 2026-11-01 — Onboarding: nosotros proponemos, el cliente corrige

**Contexto.** La primera prueba con ALGÜNA terminó en un mensaje con tareas para el cliente. Gonzalo: eso no puede ser el onboarding; el servicio es interpretar la marca y sugerir.
**Decisión.** Once pasos, con una sola numeración, en `docs/negocio/onboarding-cliente.md`; la lectura corta es gratis y la auditoría completa se cobra: se lee lo que existe, se propone «Así los entendemos» con 15 referencias, el cliente corrige en 15 minutos y recién después se pide lo que falta. Reemplaza la idea de pedirle las referencias al cliente.
**También.** Lo que manda el cliente tenía la Bandeja escondida: pasa al menú. Un link se valida al mandarlo y se puede guardar como referencia con un botón.
**Antes de cambiarlo.** La parte agéntica y visual se construye después de correrlo con ALGÜNA y Cocucci. Falta confirmar con Keila los pasos 4 y 7.

---

## 2026-11-01 — Cómo le hablamos al cliente: sin «marca» en cada línea

**Contexto.** Gonzalo: la vista del cliente repetía «marca» y lo mismo en varios lugares (rótulo, pestaña, selector, título y pasos).
**Decisión.** La pestaña «Mi marca» pasa a «Perfil» y el selector del cliente no lleva rótulo. Se sacan los rótulos que repetían la pestaña y los pasos de «Mandar algo». En el panel de material, cada tipo dice en una línea para qué es.
**Antes de cambiarlo.** Al cliente se le habla de lo suyo («te entendemos»), no de «tu marca»; «marca» queda para el equipo.

---

## 2026-11-01 — Referencias de marca: un link al arrancar; lo de Pinterest no lo ve el cliente

**Contexto.** Cada marca arrancaba sin saber de dónde sacar lo que le gusta. Se evaluó un «Banco» por marca que guardara pruebas en Studio, pero contradice `coevo-skills/SISTEMA.md`: las pruebas viven en `~/cov/archivos`, y Studio guarda lo terminado.
**Decisión.** La ficha de Studio es el master y `docs/negocio/onboarding-cliente.md` es la lista de lo que se pide. Las referencias se piden una vez: un link con 10 a 20 imágenes y una línea de qué gusta de cada una. Se guarda en Archivos con el tipo «Referencias» y lo da `ver_marca`. Es opcional: aparece en «Para completar», pero no cuenta ni frena nada.
**Lo que se corrigió.** Lo importado de Pinterest aparecía en «Cómo se ve» del cliente. Son fotos de otros: el servidor se las saca (`_brand_for`) y la vista previa también las oculta.
**Antes de cambiarlo.** Marcar piezas como «elegidas» para las skills queda para cuando el link no alcance.

---

## 2026-11-01 — La puerta muestra trabajo real, sin filtros

**Contexto.** La portada (`frontend/public/puerta/`) era una pared de imágenes genéricas, oscurecidas e inclinadas, con reloj, «En línea» y una lista de secciones que no eran links. Gonzalo: tiene que verse más pro, fino y curado, con moda y producto.
**Decisión.** Fondo claro (como la app), dos piezas reales de Koxis aprobadas (una de moda, una de producto) a toda altura y sin filtros, un titular, un botón y un pie mínimo. Díptico porque las piezas son verticales: una sola a pantalla completa se recortaba demasiado. El titular deja «Producción con IA»: Studio recuerda, muestra y aprende, y la producción pasa en las skills (decisión del 18/10).
**Antes de cambiarlo.** La portada es pública: usar sólo piezas aprobadas y con permiso de la marca para mostrarlas.

---

## 2026-10-31 — La ficha de marca: primero lo que es (M.14)

**Contexto:** Gonzalo, mirando ALGÜNA: los botones sin borde, «Quién es» que al editarlo es un textarea con
`**` y `---`, «Configuración completa» que lleva a otra pantalla, y Catálogo / Caras / Plantillas en rojo
para una marca que no los usa: «hay algo que no me cierra». La ficha estaba hecha para moda (M.14, 28/10).

**Decisión:**
- **Orden:** Quién es (una frase grande + a quién le habla + «Leer todo» formateado) y Cómo habla (tono,
  nunca dice) arriba; Cómo se ve (reglas de foto + una tira de referencias); Estrategia y lo aprendido;
  abajo, chico, **Productos o servicios · Personas · Formatos aprobados** (antes Catálogo, Caras, Plantillas).
- **«Para completar»** en la columna izquierda: sólo lo que toda marca necesita (quién es, cómo habla, logo y
  colores, cómo se ve; estrategia sólo si es plan mensual), cada cosa con sus botones. Reemplaza el «2 de 6»
  y los cuatro botones sueltos. Lo opcional nunca dice «FALTA»: dice qué es y «+ Sumar».
- **Editar «Quién es»:** campos separados (en una frase, a quién le habla, tono, nunca usa) y el texto largo se
  **lee formateado** (`MiniMarkdown`); «Editar» lo abre crudo. Se fue «Configuración completa».
- **El cliente** ve sólo lo que hay: sin «FALTA», sin bloques vacíos ni frases para el equipo.

---

## 2026-10-31 — Al entrar, un Inicio (no la ficha de la última marca)

**Contexto:** Gonzalo: «la estética del dashboard cuando apenas entrás, ¿qué onda?». Se entraba a la Marca
de la última marca abierta (una ficha llena de «FALTA»); lo que pasaba entre marcas estaba en el Resumen
(chiquito, sólo admin, con plata); y Marcas, el selector y el Resumen agrupaban con tres criterios distintos.
Las pantallas del cliente (Mandar algo, Equipo, Calendario) eran una columna de 620px centrada.

**Decisión:**
- **Inicio** en `/dashboard` (y en el logo «coevo»), para todo el equipo: saludo, **Te toca** (cambios pedidos,
  material del cliente sin ordenar, piezas sin mandar, piezas esperando al cliente; lo urgente primero, con la
  tapa) y **las marcas con sus fotos** (tapas de las últimas piezas; si no hay, su moodboard o catálogo),
  agrupadas como el selector: Plan mensual · Proyectos · Por cargar. Cada tarjeta: Marca · Entregas · (Calendario).
- Mismos criterios que el semáforo (`GET /api/inicio` reusa sus funciones). Sin fee ni margen: eso es del Resumen.
- **Pantallas del cliente en dos columnas**, como su Inicio: a la izquierda qué es y para qué; a la derecha lo que se hace.

**Sigue:** el arranque de una marca nueva como lista guiada (M.14) y pasar la pantalla Marcas a los mismos grupos.

---

## 2026-10-31 — Lo que ve el cliente: calendario para mirar, «Mandar algo» y el selector

**Contexto:** Gonzalo, mirando la vista de cliente: «¿tiene sentido que el cliente vea el calendario?»;
«Mandar material es raro, no se entiende: ¿cómo lo recibiríamos? ¿para qué?»; «no sé cómo
seleccionar la marca»; en la vista de cliente no había modo claro/oscuro.

**Decisión:**
- **Calendario: sí, para mirar.** Sólo las marcas con plan mensual (a una de proyectos no se le programa
  nada). Ve qué sale, cuándo, dónde y con qué ángulo; no arrastra ni cambia fechas. Si algo no le
  sirve lo dice en la pieza (el comentario ya es dato). Es lo que hace NORA/Morfeus: el cliente ve
  «Publicaciones (cola por red)» y aprueba piezas; el armado del calendario es de la agencia.
- **«Mandar material» → «Mandar algo».** El circuito ya existía (mail al equipo → Bandeja → se suma a
  la marca o a un proyecto → el cliente ve el estado), pero la pantalla no lo contaba. Ahora: «¿Qué hay
  de nuevo?», los tres pasos a la vista, **qué es** (producto nuevo, fecha, fotos para usar, referencia,
  algo que cambiar) y **para qué**; archivos y link acompañan. Es el «Requerimientos» de NORA, sin
  convertirlo en un sistema de tickets.
- **Selector de marca:** agrupado por **tipo de trabajo** (Plan mensual · Proyectos · Por cargar) en lugar
  de «tiene caras/prendas» (criterio de moda que dejaba a Mi Saluteca como «sin configurar»). Rótulo
  «MARCA» en el chip, lista más ancha, búsqueda siempre y teclado. Está también en la vista de cliente.
- **Modo claro/oscuro** también en la vista de cliente.

**Descartado:** que el cliente mueva fechas (dos personas editando el mismo calendario = nadie sabe cuál
vale); un formulario de pedidos con prioridades y plazos (más fricción de la que el cliente acepta).

---

## 2026-10-31 — Dos tipos de trabajo: proyectos y plan mensual

**Decisión (Gonzalo):** Coevo vende dos cosas y las dos pasan por Studio. Cada marca dice cuál compró
(`workType` en la ficha; se cambia en Entregas, arriba a la derecha) y eso decide qué ve.

| | **Proyectos** (casa creativa) | **Plan mensual** (venture Coevo Studio) |
|---|---|---|
| Qué compra | piezas y campañas por encargo | sistema mensual: formatos fijos, USD 800/1.600, publicamos |
| Ejemplos | Koxis, Geely, PROMAN | Mi Saluteca |
| Entregas | Piezas · Aprendizaje | Piezas · **Calendario** · Aprendizaje |
| Estrategia | contexto; **el ángulo de una pieza es su proyecto/campaña** | cada pieza responde a **un ángulo** de la estrategia y va al calendario |
| Publicar | lo hace la marca | Coevo (Postiz), con «Confirmar la semana» |

- **El Aprendizaje vale para las dos:** las correcciones de Koxis mejoran la próxima foto igual que las de un plan.
- Sin dato, una marca es **proyectos** (no se le pide calendario ni ángulos que no compró).
- La estrategia y las reglas aprendidas se ven en **Marca → 06 Estrategia y lo aprendido**.
- Coherente con `coevo-web` (`docs/oferta.md`, `/ventures/studio`): la casa hace obra y encargos; el venture vende el sistema.

---

## 2026-10-31 — El circuito de una pieza: plan, voz y aprendizaje

**Decisión (Gonzalo):** no instalar el planner de Paul (Morfeo); Studio es el lugar donde la marca revisa,
y le suma sus ideas. Ver `openspec/changes/brand-integrations` §2–5 y `docs/guias/probar-el-circuito.md`.

- **Cada pieza lleva el ángulo de la estrategia** y una **fase**: en desarrollo → por revisar → lista →
  en Postiz → publicada (+ pausada, descartada). La fase se deduce; a mano sólo se pausa o descarta.
- **Plan = calendario**: semana con horas, mes, tablero. Fecha, hora y redes son una **propuesta**; nada
  llega a Postiz sin «Confirmar la semana». Distribuir: lo aprobado sin fecha a días hábiles libres, primero
  el ángulo del mes.
- **Notas de voz** del cliente y del equipo: Gemini las transcribe y clasifica. **Los escritos también se
  clasifican solos** (texto, color, encuadre, tono, dato, imagen, otro).
- **Aprender no es automático:** Studio cuenta; lo repetido 3 veces se propone; **una persona** lo hace regla.
  Las reglas viven en la ficha (`ver_marca` → `reglas_aprendidas`) y Claude las respeta.
- **Fotos, no sólo gráfico:** el aprendizaje muestra las láminas corregidas y las tapas por ángulo.
- **Gemini:** la key va en el header (nunca en la URL); los modelos en un solo lugar (`llm_router.gemini_model()`,
  alias `-latest`), con reintento si Google satura.

---

## 2026-10-31 — Studio usa la paleta de la web

**Decisión (Gonzalo, «me gusta»):** Studio toma el design system v3 de `coevo-web` (`/es/sistema`,
`coevo-web/docs/design-system.md`): grises fríos, celeste para líneas y foco, salmón como señal, Instrument
Sans y títulos sin negrita. Web y Studio pasan a ser la misma casa.

- Se adoptan los **tokens y las reglas, no la escala**: Studio es una herramienta y necesita densidad
  (nada de títulos de 96 px).
- El salmón de la web (`#e78787`) no se lee como texto chico (2,6:1): la señal en Studio es `#c95f5f`.
- Está como capa (`[data-paleta="sistema"]` en `index.css`) sobre «papel», que se puede volver a ver con
  `?paleta=papel`. Cuando nadie lo use, los valores pasan al tema claro y «papel» se borra.
- A mirar: Instrument Sans en 12–13 px rinde menos que Geist en listas densas. Si molesta, Instrument
  en títulos y Geist en el resto.

---

## 2026-10-24 — Curva no cambia el rumbo: es el piso de precio de Morph

**Contexto.** Apareció Curva (curva-studio.com), un self-serve argentino de fotos de moda con IA:
la marca sube su prenda, elige una modelo y genera la colección. Cobra ≈ ARS 650–775 por foto
Estándar y declara +20 marcas. La pregunta de Gonzalo: *"¿tendría sentido ir a ese modelo de
negocio? El nuestro podría estar diez veces mejor."*

**Decisión.** Se mantiene la del 2026-10-16 (`estrategia-motor.md`): **no** SaaS self-serve.

**Por qué.**
- Curva compite por precio de foto, y generar cuesta centavos (~US$0,08–0,16). El modelo
  financiero ya mostró que cobrar por pieza da LTV/CAC 2,6×, debajo del mínimo.
- "Más lindo" no es ventaja: las marcas pagan la foto, no la pantalla, y una UI se copia.
- Curva **no tiene video** ni calce verificado, que es el nicho escrito de Coevo
  (video × español × calce).

**Lo que sí aporta.**
- Es la primera evidencia local de que hay marcas que generan solas: el dato que faltaba en
  `market-positioning.md`. Si se quiere medir demanda propia, el experimento sigue siendo el mismo:
  acceso directo a 2–3 clientas de Morph, sin construir nada.
- **Fija el piso de precio de Morph**: una foto terminada no puede costar menos que la foto que la
  marca opera sola en Curva.

**Abierto.** El nombre "Morph" coincide con otras marcas (incluida "Morph Studios"). Antes de
invertir en la marca: consulta de registro en INPI (clase de servicios de publicidad), dominio y
usuario de Instagram.

---

## 2026-10-17 — El servidor es la fuente de verdad

**Contexto:** la app quedó online en `app.coevoagency.com` con los 3,5 GB de datos copiados
desde la Mac. A partir de ahí hay dos copias que se separan si se trabaja en las dos.

**Decisión:** el trabajo real (marcas, runs, proyectos) se hace **en la app online**. La copia
local queda para desarrollo; no se vuelve a sincronizar hacia el servidor.

**Login:** el equipo entra por Cloudflare Access (PIN por mail, policy "Equipo Coevo") y el
backend exige el JWT de Access (`services/access_guard.py`), por si Access queda mal configurado.
Los clientes **no** entran a Studio: siguen con el portal por token (entrada 2026-08 "Accesos al portal").
Online eso exige abrir **sólo** las rutas del portal por fuera de Access (pendiente).

**Pendiente que esto vuelve urgente:** backups fuera del VPS (R2).

---

## 2026-10-15 — Catálogo de Morph: poses curadas, GPT Image 2 y el timeline generativo

**Qué pasó:** se rehicieron las fotos y el video de `morphaiagency.com/catalogo` por script
(`~/cov/reels/catalogo-morph/`). La primera versión, sin pose de referencia, salió dura
(*"está pésima"*). Con las poses curadas de `~/Documents/POSES-*` y los bloques de prompt del
Ecommerce Pack salió bien. Se compararon Nano Banana 2 y GPT Image 2 en la misma toma.

**Decisiones:**
- **Las poses son de Coevo, no de cada marca**, y se eligen por toma (plano + género). Hoy la app
  sólo tiene la librería por marca. → `changes/catalog-poses-quality`.
- **Catálogo / Editorial es un estilo de la ficha** (fondo + luz + poses), no otra tool. La campaña
  con escenario sigue en Campañas.
- **GPT Image 2 en Final para la ficha del catálogo**, elegido por el usuario (mejor tela y largo de
  prenda). Nano copia mejor la pose y el fondo: queda como opción; elige el operador.
- **Video de ficha = tres planos de 4 s** (general, detalle, medio) con Kling V3 Pro (Kling 4 en Fal
  está en acceso anticipado). US$1,34 por ficha a la primera.
- **El timeline no es una herramienta nueva:** es el editor que ya existe, que pasa a ser la
  sección **Videos** de la marca y suma tramos generados (prompt, modelo, referencias, versiones)
  que se regeneran desde el timeline. Primer caso: el video catálogo de Morph (hero 16:9 sin voz
  + pauta 9:16 con voz), guion en `morph-site/docs/reference/GUION-VIDEO-CATALOGO.md`.
  → `changes/video-editor-next` §7.

**Descartado:** una tool "video catálogo" aparte (repetía el editor); recortar el 16:9 para sacar
el 9:16 (se pierde el fotógrafo o la modelo).

---

## 2026-10-12 — Campañas: un dueño por dominio y el moodboard como texto

**Problema.** *"Le pasé fondo y el fondo no lo agarró."* Todas las referencias
llegaban al generador en un array y el prompt solo explicaba modelo, producto y
prenda. Nadie leía el moodboard (el planner solo lee el brief, y con 15+ caracteres)
y la luz tenía tres dueños: preset, Look & feel y la luz del moodboard.

**Decisión (patrón de Invent, cliente confidencial: se adaptan patrones, no código).**
Cada referencia tiene un solo dominio y el input específico le gana al moodboard en
el suyo. El moodboard se **lee** antes de generar (Dirección creativa, visible, sin
brief) y llega como texto: la imagen no se le manda al generador, así no la copia.
La referencia de luz aporta solo luz, porque la prueba de Invent del 2026-09-29 mostró que el
grade casi no suma. Iluminación y Look & feel quedan en un solo control. Lo que suma
Coevo: el **fondo literal**, que Invent no tiene.

**Lo que enseñó la prueba (Taller Santa Clara, sin brief).** Filtrar el campo
`environment` no alcanzó: el blanco infinito del moodboard se coló por el estilo, la
paleta y la luz, y le ganó al fondo en 3 de 3 tiradas. Lo que lo arregló: pedir el
análisis sabiendo que hay fondo, mantener cada campo en su dominio (el estilo habla
de cámara, no del set), omitir paleta y luz del moodboard cuando hay fondo, y nombrar
el fondo **al principio** del prompt. Resultado: fondo literal en 2 de 2, con la
identidad, la prenda y el mood intactos.

**Regla que queda.** Cuando una referencia tiene que ganar, no alcanza con quitar el
campo que compite: el mismo contenido vuelve por otros campos. Hay que cuidar el
dominio de cada campo desde el análisis y darle a la referencia que gana el primer
lugar del prompt.

**Alternativas descartadas.** Matriz de 27 imágenes comparando "moodboard como imagen
vs texto": Invent ya lo había decidido, alcanzaba con validar (usuario: *"hagamos
menos imágenes"*). Renombrar el control a "Lighting" en la UI: es un nombre visible y
le toca al chat de diseño; por dentro las claves siguen `lookFeelId`.

**Abierto.** Sin prenda de abajo, el pantalón varía entre tiradas, y el modelo suma
props chicos (cajas, cables). Spec: `openspec/specs/campaigns/`.

---

## 2026-10-09 — Infraestructura y reportes

**Stack:** FastAPI se queda (6.500 líneas + 43 servicios; Flask, como Google-App, sería
reescribir sin ganar nada). De Google-App se toma la **infraestructura**, que no depende del
framework: PostgreSQL + SQLAlchemy 2 + Alembic. Archivos en **Cloudflare R2**: la salida de datos
es gratis, y Coevo sirve video todo el día (en GCS ~$0.12/GB). Proyecto de nube **de Coevo**,
nunca el de Monks. Migración de a una: primero proyectos de video, después lo demás.

**Reportes:** una sola plataforma multi-marca; cada cliente ve la suya (portal). Nunca un
dashboard por cliente (N sistemas para mantener). Las métricas orgánicas **se leen de Postiz**,
que ya maneja la conexión con Meta, los tokens y las revisiones de app.

## 2026-10-09 — Tool, editor y skill son tres cosas distintas

**Qué pasó:** el usuario armó con la skill `reel-marca` un reel para Morph y lo llamó "una
tool nueva"; a la vez se planeaba llevar el editor a otras tools. Se mezclaban conceptos.

**Decisión:** una **tool genera** material (con pasos aprobados); el **editor monta** un video
con material que ya existe (uno solo, para todo); una **skill** es Claude produciendo en la
terminal y descubriendo qué funciona. El reel de Morph no es una tool: es la primera
**plantilla del editor**.

**Por qué el editor importa más ahora:** el usuario itera los videos por prompt con Claude
(*"necesito el timeline porque yo voy modificando con prompt"*). El editor es la mesa donde
se ve y se señala; Claude y la UI editan el mismo `timeline.json`, y las notas vuelven a
Claude por `notas.md`. Change: `openspec/changes/archive/2026-10-09-editor-timeline-project`.

## 2026-10-06 — Nunca una key de Google de Monks

**Qué pasó:** `NANOBANANA_API_KEY` era la key de Pixel (proyecto de Monks). El router de
LLMs la usaba **primero** para todo el texto con Gemini, y la ruta "Nano Banana (Google)"
generaba imágenes con ella: el uso de Coevo se le facturó a Monks desde ~2026-09-20. Salió
en una revisión de gasto de GCP.

**Decisión del usuario:** *"No la usemos nunca, nunca, la de Monks, ni para video ni para
imagen ni para nada. Que Gemini use la de Coevo, que use key API o fail."*

**Qué se hizo:**
- `llm_router.google_key()` devuelve sólo `GEMINI_API_KEY`; sin ella, falla.
- Se borró `services/nanobanana_google.py` y la ruta `nano-banana-google`. Pedidos viejos
  con ese modelo caen a Fal.
- La línea de la key se borró del `.env` y de su backup. La key sigue en el proyecto de
  Monks, que es donde corresponde.
- Regla global para todos los proyectos en `~/.claude/CLAUDE.md`.

**Para reconocerla:** las primeras 10 letras del sha256 de la key de Pixel son `a579640ad1`.
Antes de usar una key de Google en un proyecto de Coevo, compararla.

## 2026-10-03 — Campañas es el centro del pedido; el video largo se hace en la tool

**Duda del usuario:** *"¿qué pasaría si yo quisiera hacer videos más largos? Campaña
entraría ahí, como product clip para muebles. Pero si hago Fashion Reel, no sé si alcanza.
¿O campañas vos decís que sea más para imágenes y un video, como mucho?"*

**Decisión** (usuario: *"Dale. Avancemos"*): tres niveles.
- **Imágenes** — dentro de Campañas, como hoy.
- **Video corto** — "Animar" sobre una pieza aprobada, dentro de Campañas.
- **Video largo** — la campaña abre la tool (Fashion Reel, Product Clip, UGC) con el
  contexto precargado; el resultado pasa por el editor y vuelve como pieza.

**Por qué no generar video largo dentro de Campañas:** reconstruiría Fashion Reel adentro
de Campañas, y generar 12 clips de una sin aprobar es caro. `pending-features` §10d había
llegado a lo mismo en septiembre: llevar a la tool con contexto es más barato y respeta
su curación.

**La campaña no se vuelve un timeline:** es una grilla de entregables.

Seguimiento: `openspec/changes/campaigns-as-hub/`.

---

## 2026-10-01 — Seedance va siempre por kie.ai, no por Fal

**Decisión del usuario:** *"cuando usemos Seedance, te conectes a la API de kie siempre"*.

**Verificado antes de cablear** (kie.ai/seedance-2-5 vs fal.ai, Seedance 2.5, sin video de referencia):

| | Fal | kie.ai | |
|---|---|---|---|
| 480p | $0.221/s | $0.140/s | −37% |
| 720p | $0.473/s | $0.315/s | −33% |
| 1080p | **no existe** | $0.790/s | kie lo ofrece |

**Cómo quedó:** `backend/services/seedance_video.py` usa kie si hay `KIE_API_KEY`; Fal queda
como fallback sólo si falta la key. Único punto de entrada para Seedance en todo el
backend — ningún otro service lo llama directo, así que el cambio cubre Lab, Fashion Reel
y cualquier tool que use `/api/seedance/*`.

**Gotchas del contrato de kie:**
- `createTask` responde HTTP 200 con un `code` propio adentro — hay que chequear los dos.
- `resultJson` es un **string** con JSON adentro, no un objeto.
- `duration` va como **entero** en [4, 30]; el front manda string.
- Los `request_id` de kie llevan prefijo `kie:` para que un job de Fal en curso al momento
  del cambio siga resolviéndose por su camino.

**No validado generando** — sólo se probó el camino de consulta (gratis). La primera corrida
real confirma el contrato de `createTask`.

## 2026-09-25 — Fashion Editorial no es una tool: se convierte en preset de Campañas

**Decisión del usuario:** *"campañas y Fashion Editorial no tienen mucho sentido, es lo
mismo: campañas generan imágenes y Fashion Editorial también. No es un pipeline, hay que
sacarlo porque ese pipeline justamente es el de Campañas."*

**Verificado en el código** (`frontend/src/tools/fashion_editorial/index.ts`):
```ts
stepHandlers: { generate_all: handleGenerate },
approvalSteps: [],
autoRunSteps: [],
```
Un solo paso, cero aprobaciones. Por el criterio de `workspace-template.md` §8 —*"una
tool se justifica si tiene un pipeline con pasos que el operador aprueba; si es 'llenar
campos y generar', es una Campaña con otra receta"*— **no pasa**.

**Matiz que vale registrar:** Campañas tampoco es una tool — es un CONTENEDOR
(`Campaign.pieces[]`), no genera nada por sí misma. No es que sean lo mismo: están en
capas distintas y ninguna de las dos es una tool en el sentido del criterio.

| | Qué es | Genera |
|---|---|---|
| Fashion Editorial | receta de prompt disfrazada de tool | sí, en un paso |
| Campañas | contenedor de piezas con brief común | no |

**Lo que NO se puede perder al sacarlo:** los 12 `clause` ya escritos y probados —
4 de encuadre (full_body, three_quarter, portrait, detail), 5 de luz (dramatic, soft,
high_key, golden, flash) y 3+ de vibe (magazine, street, studio). Son el activo real de
la tool; el resto es andamiaje. Migran como preset de Campañas.

**Estado:** ✅ **ejecutado** (commit `b42fde6`): oculta, cláusulas en `data/system/framing.json` y `vibe.json`. Se hace junto con la auditoría de las 17 tools contra
el mismo criterio — mover de a una repetiría la discusión 16 veces.

**Jerarquía a la que se apunta:**
- **Campañas** = imágenes, con recetas (editorial, ecommerce, lifestyle)
- **Fashion Reel** = video, con recetas (giro, secuencia, detalle — ver `fashion-reel-recipes.md`)

## 2026-09 — Workspace de 3 columnas, sistema visual unificado y assets del sistema

**Contexto.** El dashboard y la landing se veían como dos productos distintos, la navegación
tenía dos niveles (World → Studio) que obligaban a "entrar dos veces" para llegar a las tools,
y cada pantalla resolvía la elección de assets a su manera.

### Decisiones

**1. Navegación PLANA — se elimina World/Studio.**
Un solo nivel en el sidebar: arriba operar (Inicio · Campañas · Marcas), divider, abajo producir
(Generar · Contenido · Lab). El logo vuelve siempre a `/` (la landing); antes iba a
`/dashboard/brands` y no había salida del dashboard.
Referencia: Flora usa sidebar plano. Ver `docs/dashboard-architecture-research.md` §2.1.

**2. Workspace de 3 columnas — `components/workspace/SelectorPanel.tsx`.**
Patrón de Genera.Space: panel de controles · selector que se despliega · canvas persistente.
La regla que lo define: **el canvas NUNCA desaparece**. Tocás un campo y el selector se abre al
lado empujando el canvas, no navegás ni se abre un modal.
*Por qué empuja y no tapa:* mientras elegís una cara querés seguir viendo lo generado, para comparar.
Aplicado en Lab y Crear campaña. El componente no sabe qué contiene — cada pantalla le pasa sus hijos.

**3. Un picker por vez + pestañas de origen.**
El selector mostraba TODOS los pickers juntos (prendas, productos, modelos…) porque los ocho
`Control` disparaban el mismo booleano. Ahora el estado guarda qué campo lo abrió. Iluminación y
Poses tienen pestañas de origen (Presets / De la marca / Pinterest).

**4. Parámetros de corrida separados del brief.**
Formato / Resolución / Variantes salieron del panel de controles y viven en una barra sobre el
canvas. Racional tomado del panel RUN SETTINGS de Invent: *"run parameters live here, what defines
WHAT gets generated lives in the brief"*. Va como barra y no como cuarta columna para no robarle
ancho a la galería.

**5. Sistema visual unificado — el dashboard adopta los tokens de la landing.**
De grises CÁLIDOS (`#070606`, R sobre B) a grises FRÍOS (`#0b0b0c`). El acento burgundy `#C45830`
pasa a ser señal funcional rosa `#ff5f8f`: marca estado (activo / nuevo / en curso / focus), nunca
decoración ni fondo de bloque. Radios 22px → 14px.
⚠️ **Los bordes NO se bajan más de 14%/8%.** Se probó 9%/5% copiando la landing y los inputs, selects
y chips se volvían indistinguibles del fondo: la landing muestra imágenes, el dashboard es una
herramienta y sus controles necesitan contorno.
⚠️ **Instrument Serif tiene UN solo peso (400).** `font-semibold` sobre ella fuerza bold sintético
y el navegador deforma los trazos — era la causa de "los textos se ven feos". Corregido en 7 lugares.

**6. Assets del SISTEMA — `backend/data/system/`.**
Presets disponibles para todas las marcas, no pertenecen a ninguna. Precedente: `system_voices.json`.
Hoy: 12 presets de iluminación (`/api/system/lighting`, servidos en `/static/system/`).
**Cada preset lleva su fragmento de prompt**, que se inyecta al generar — sin eso sería sólo una
miniatura decorativa.
*Cómo se generaron:* dos intentos fallaron (esfera gris → "parece render 3D"; persona sin ancla →
el pelo cambiaba en cada foto). Lo que funcionó: generar una foto base y usarla como **ancla** para
las otras once, así sólo cambia la luz.

**7. Crear campaña genera SIN navegar.**
`submit` creaba la campaña y hacía `navigate('/campaigns/:id')` — te sacaba de la pantalla. Ahora
las piezas se dibujan en el canvas de la misma pantalla, con progreso y placeholders. La campaña se
crea en la primera corrida y después se reusa (regenerar no deja campañas huérfanas). Cada pieza
tiene **Editar** (reusa `ImageEditPanel`) y **Animar** (Kling + `curateMotionPrompt`).

### Gotchas encontrados

- **`AppLayout` tiene dos ramas.** Una página con panel fijo que NO esté en `FULL_BLEED_ROUTES`
  queda dentro de un wrapper con padding y `max-w-[1400px]`: nunca ocupa la pantalla. Le pasó al Lab
  antes y le volvió a pasar a `/dashboard/campaigns/new`.
- **El endpoint `/edit` de Fal devuelve `status_url` SIN el sufijo `/edit`.** Armar la URL a mano da
  405 en cada poll. Hay que usar la que viene en la respuesta.
- **`createKlingVideo` devuelve `request_id`, no `video_id`**, y a veces resuelve en la misma
  respuesta sin necesidad de pollear.
- **`GEMINI_API_KEY` de esta cuenta devuelve 403** ("project has been denied access").
  `NANOBANANA_API_KEY` funciona con los mismos modelos. Por eso se sacó "Nano Banana (Google)" del
  Lab y de Ecommerce Pack, **donde era el default** — esa tool fallaba en cada corrida.

### Qué NO se hizo (a propósito)

- **No se migraron las 17 tools** al layout de 3 columnas. `ToolRunPage.tsx` (15.029 líneas) se queda
  con el wizard: obliga a aprobar paso por paso, que es la regla de trabajo del proyecto
  (*una toma → mostrar → confirmar → siguiente*). Migrar 2-3 tools, no todas.
- **`CampaignDetailPage` no se rehizo** al patrón nuevo. No tiene estructura de columnas y es
  trabajo aparte.

---

## 2026-06 — Voice Lab (oculto del nav)

**Contexto.** Se construyó un prototipo de conversación por voz: browser STT → Gemini → ElevenLabs → autoplay. Funcional, pero no validado con usuarios reales. El piloto reveló que la latencia (1-2s por turno) y la dependencia del navegador (no anda en Firefox) lo vuelven más curiosidad que herramienta de trabajo.

**Decisión.** Mantener todo el código vivo pero **ocultar el pill del TopNav**. Acceso solo por URL directa `/dashboard/voice-lab`. Patrón análogo al que ya se aplicó a Performance / Integraciones / Automatizaciones.

**Lo que se conserva** (para no perder trabajo):
- `frontend/src/pages/VoiceLab.tsx`
- Ruta + `FULL_BLEED_ROUTES` en AppLayout
- Backend: `POST /api/voice/turn`, `chat_voice()` helper, static mount `/static/voice-lab/`
- Auto-cleanup server-side: mantiene los últimos 40 clips, el resto se borra

**Por qué oculto y no eliminado.** Si en algún momento aparece un caso de uso real (ej. brainstorming en voz alta durante un live con cliente), está a un commit de volver. Costo cero de mantenerlo dormido.

**Cuándo reactivar.** Cuando exista un caso concreto y validado. No antes.

---

## 2026-06 — Avatar Creator → Avatar Sheet (rename)

**Contexto.** El nombre "Avatar Creator" sugería que el tool crea personajes nuevos. En realidad lo que produce es una **sheet multi-vista** (cara + 3/4 + perfil + cuerpo) — sea desde brief o desde un avatar guardado. El nombre confundía.

**Decisión.** Renombre solo del display name a "Avatar Sheet". El `id` del tool sigue siendo `avatar_creator` para no romper datos persistidos (generaciones que tienen `toolId: "avatar_creator"`).

**Implicancia.** El registry backend tiene el nombre nuevo. Toda generación nueva se persiste con el id viejo. Compatibilidad hacia atrás intacta.

---

## 2026-06 — Product Sheet (tool nueva)

**Contexto.** El usuario pidió poder pasar 1-4 fotos de un producto y obtener una sheet multi-vista (front / 3-4 / back / side / top / hero / scale) similar a la del avatar, o close-ups de detalles (textura / logo / etiqueta / hardware).

**Decisión.** Tool nueva (`product_sheet`), no agregar tercer modo al Avatar Sheet.

**Por qué tool nueva en vez de modo del Avatar:**
1. **Lenguaje del prompt es ortogonal.** Persona pide *features / pose / identity*. Producto pide *front/back/top/3-4/side/detail/scale*. Mezclarlos en un mismo handler genera ramas `if mode === "product"` que se rompen cada update.
2. **Avatar ya tiene 2 modos** (`create` / `poses`). Un tercero lo convierte en selector de tools dentro de un tool.
3. **Discovery.** Cuando buscás "product sheet" no vas a ir a Avatar Sheet. Y al revés.
4. **Inputs distintos.** Avatar acepta 1 avatar guardado. Product Sheet acepta producto guardado (con sus 1-3 fotos) **o** 1-4 fotos sueltas, mezclables.

**Resistencia a la tentación.** No "que avatar acepte productos también". Si en el futuro aparece otro dominio (vehículo, espacio, packaging plano), tool paralela nueva.

**Pendiente.** El modo "replace primary photo" del producto quedó fuera de la UI por seguridad — sobrescribir productos existentes sin undo claro es peligroso. Si se necesita, agregar `PATCH /api/brands/:id/products/:pid/primary-image` con confirmación explícita.

---

## 2026-06 — Look & Feel: "Receta" como default + modo "Imagen ref" desaconsejado

**Contexto.** El feature de Look & Feel transfiere paleta / mood de una referencia a una imagen base. Se construyeron dos modos:
- **Imagen ref**: pasa la imagen del L&F como referencia a Nano Banana + prompt restrictivo.
- **Receta**: Gemini Vision analiza la imagen una vez y produce un texto de color-grade. La imagen del L&F NO se manda al generador.

**El problema.** Nano Banana 2 con dos refs **suele devolver la imagen del L&F** en vez de aplicar el grade — sin importar cuán restrictivo sea el prompt. Es un límite del modelo, no del prompt.

**Decisión.**
1. **Receta es el default.** Click en L&F → analiza + aplica directo, sin modal intermedio.
2. **Imagen ref queda como segunda opción** con un cartel amarillo explícito: *"Nano Banana puede devolverte la imagen del look&feel en vez de aplicarla. Si pasa, cambiá a Receta."*
3. **Se eliminó el modal de "elegir receta vs prompt manual"** — agregaba fricción sin valor.

**Por qué no eliminar Imagen ref del todo.** Hay un caso donde gana: cuando el color es muy específico (un teal exacto, un undertone particular) y Gemini no logra describirlo bien con palabras. Vale como escape hatch para usuarios expertos.

---

## 2026-06 — Manual Lab: tags `[imgN]` en vez de `[imageN]`

**Contexto.** Inicialmente el Lab usaba `[image1]`, `[image2]` para referenciar imágenes en el prompt. El usuario lo encontraba largo de escribir.

**Decisión.** Cambio a `[img1]`, `[img2]`, `[imgN]`. 25 reemplazos en frontend + backend. Más corto, sigue siendo claro.

---

## 2026-06 — Multi-logo por marca (isotipo / logotipo / variantes)

**Contexto.** El modelo de datos viejo asumía un solo logo por marca (`brand.logo`). Las marcas reales tienen isotipo + logotipo horizontal + versiones dark/light.

**Decisión.** Agregar `brand.logos[]` con `{id, name, filename, imageUrl}` (cada logo con su nombre). Mantener `brand.logo` (singular) leyéndose como legacy read-only en UI.

**Por qué no migrar el legacy automático.** Hubiera requerido elegir nombre arbitrario ("Logo principal" o el filename) y descartar el campo. Mejor mostrarlo como "Logo" sin renombre y dejar que el usuario decida si lo borra cuando suba uno nuevo con nombre proper.

---

## 2026-06 — `localhost` → `127.0.0.1` (frontend)

**Contexto.** Tras una sesión de debugging, descubrimos que el usuario tenía Docker escuchando en `*:8000` (IPv6 dual-stack) y uvicorn en `127.0.0.1:8000` (IPv4). El browser resuelve `localhost` priorizando IPv6 (`::1`) → cae en Docker → 404. El backend de Coevo nunca recibe la request.

**Decisión.** Replace global `http://localhost:8000` → `http://127.0.0.1:8000` en 47 ocurrencias del frontend. Fuerza IPv4 explícito, esquiva el conflicto.

**Deuda técnica.** 47 hardcodes es una bomba de tiempo. Cuando haya espacio: centralizar en `import.meta.env.VITE_API_BASE` y leerla con `import.meta.env`. Permite cambiar la URL sin tocar código, y desploys distintos (dev/staging/prod) sin branches.

---

## 2026-06 — Manual Lab: `ensureHostedRefUrl` antes de Kling/Seedance

**Contexto.** Fal/Kling rechaza `data:image/...;base64,...` largos con error `URL too long`. Cuando el Lab pasa una generación reciente (data URL embebido) como ref para animar, el job falla.

**Decisión.** Helper `ensureHostedRefUrl(url, filename)`:
- Si la URL ya es `http(s)://...` → pasa intacta (caso común: gens previas servidas por backend).
- Si es `data:...` → se sube a Fal Storage con `POST /api/upload-to-fal` y devuelve la URL pública corta.

Se aplica antes de invocar Kling i2v / Kling f2f / Seedance rtv.

**Pendiente.** Audio refs de Seedance siguen siendo `data:` URLs. Si aparece el mismo error con audio, replicar el patrón con mime de audio.

---

## 2026-06 — Ecommerce Batch (prototipo visual antes de generar)

**Contexto.** Caso de uso: cliente manda carpeta con 50 outfits, quiero generar todas las fotos de catálogo de una sin subir prendas una por una.

**Decisión arquitectónica.** Página standalone (`/dashboard/ecommerce-batch`), **NO** dentro del flujo `brief → generate → save` del ToolRunPage. Razón: el batch no encaja en steps secuenciales, es un dashboard.

**Mecanismo de integración con el grid de Generate.** Campo opcional `route?: string` en el registry entry. Si está, el card navega ahí; si no, default al ToolRunPage. Patrón generalizable para futuras tools no-stepped.

**Decisión de UX.** El prototipo **no genera todavía**. Solo muestra el desglose (cuántas imágenes saldrían, costo estimado, ETA). Por qué: el flow de batch tiene 4 decisiones de diseño (canónicas vs hero, tipos de prenda, estrategia de pose, persistencia) que necesitan validación con el usuario tocando la UI antes de invertir en backend de orquestación.

**Decisiones de UX pendientes** (a confirmar con el usuario antes de cablear el backend):
1. **Esquema canónicas + hero**, o pool único con randomización imperfecta. Recomendado: canónicas + hero (separa "vista estándar de catálogo" de "hero shot").
2. **Tipos de prenda**: vos los marcás manual, o Gemini Vision clasifica auto. Recomendado: Gemini Vision + override manual.
3. **Preset Coevo de poses canónicas**. Recomendado: sí (deja arrancar día 1 sin que el cliente mande poses).
4. **Pose como texto vs como imagen-ref**. Recomendado: texto (Gemini Vision analiza cada pose una vez, cachea; sin leak de fondo / luz de la foto de pose).

**Backend no se construye hasta que el usuario valide la UX.** El botón "Generar" hoy es un `alert()` con el breakdown.

---

## 2026-06 — Lab UX: hacer 3 mejoras quirúrgicas antes de rediseñar

> ⚠️ **SUPERADA** — el rediseño se hizo igual: Lab v2 reemplazó a v1 (entrada "Lab v2 reemplaza a Lab v1"). El v1 se borró del repo el 2026-10-03.

**Contexto.** El usuario mostró Freepik/Morph como inspiración y propuso rediseñar el Lab a sidebar izquierda (controles) + galería derecha (scroll vertical). Razón: el layout actual es denso y perdés contexto.

**Mi recomendación honesta.** **No copiar Freepik directamente.** Tres razones:

1. **Freepik/Morph resuelven un problema más chico**: "1 modelo + 1 prompt + muchas generaciones". El Lab tiene más cosas (imagen+video con submodos, 7 tipos de assets, look&feel, audio refs, modos tal-cual/curar). Apilar todo eso en un sidebar de 400px = scroll interno = peor que la disposición actual.
2. **El Lab tiene narrativa conversacional** (encadenás "Use as ref", iterás sobre la generación anterior). Esa es una feature, no un bug. Freepik no la tiene.
3. **El usuario es operador profesional**, no casual. La densidad visual de Freepik está bien para alguien que entra, genera 2 imágenes y se va. Para iteración intensiva, la conversación pesa más.

**Decisión.** Plan progresivo de 3 niveles:

**Nivel 1 — Ganancias rápidas (sin cambio de layout):**
- Refs más grandes (60 → 90-100px) — perdés noción de qué tenés cargado hoy.
- Prompt textarea grande y resizable (6 rows default + `resize-y`).
- Asset picker que se abre **inline** cuando activás "Usar assets de marca", no en panel separado.

Estimado: ~2 horas. Cero riesgo.

**Nivel 2 — Reorganización (si Nivel 1 no alcanza):**
- Galería como drawer derecho colapsable (no fijo).
- Zona principal horizontal con refs + prompt + controles + chat.
- Mantiene la narrativa conversacional.

Estimado: ~3-4 horas. Riesgo medio (refactor de JSX grande).

**Nivel 3 — Rediseño completo Freepik-style (solo si Nivel 2 tampoco alcanza):**
- Sidebar izquierda fija con controles.
- Galería vertical infinita.
- Pierde la narrativa conversacional.

Estimado: ~1-2 días. Riesgo alto (cambio de paradigma).

**Por qué progresivo y no big-bang.** Lab tiene 2000+ líneas, vos generás todos los días en él. Romperlo en un refactor masivo te bloquea trabajo. Mejor cambios incrementales que ves de inmediato y revertís si no te gustan.

**Aprobado por el usuario el 2026-06-03.** Arrancar por Nivel 1.

---

## Pendientes a discutir

### ✅ RESUELTO — Kayla (colaboradora) no recibe updates

> Causa confirmada: los commits quedaban en una rama. Desde 2026-08 todo cambio va directo a `main` (regla vigente). Se deja como registro.

**Síntoma reportado por el usuario:** Kayla descarga el repo y le faltan detalles — específicamente, cosas relacionadas con prompts y sugerencias.

**Hipótesis principal.** Nuestros commits viven en `feat/voice-lab-product-sheet`, no en `main`. Si ella hace `git pull` sobre main, no recibe nada nuevo desde el merge del último PR. Necesita o:
- Hacer `git checkout feat/voice-lab-product-sheet && git pull`
- O mergear la rama a main (después del review).

**Hipótesis secundarias a verificar.**
- `.claude/settings.local.json` (gitignored intencionalmente) puede contener config de skills / prompts que no se replica.
- `backend/.env` (gitignored) no se replica (esperado — debe poner sus propias keys).
- Algún archivo que olvidé stagear en commits anteriores.

**Pendiente.** Revisar con el usuario:
1. ¿En qué branch está Kayla?
2. ¿Qué "detalles" específicos le faltan? (citar ejemplo concreto)
3. Decidir si mergeamos la rama a main o si Kayla cambia de rama.

---

## 2026-06 — Lab v2 reemplaza a Lab v1 (kill switch)

**Contexto.** Después de iterar v2 durante varios días (sidebar split + galería derecha + SessionDrawer + Consistencia + dictation + drawer derecho overlay), v2 ya cubre el 80% de v1 con UX mejor. v1 quedó como ruido en el TopNav.

**Decisión.** `/dashboard/lab` ahora renderiza `ManualLabV2`. `/dashboard/lab-v2` queda como alias. El pill "v2" del TopNav se eliminó. El link "Volver a v1" del header del Lab se eliminó. El archivo `ManualLab.tsx` **queda en disco** pero no se importa — restore es 3 minutos si hace falta.

**Lo que v2 perdió respecto a v1** (pendiente de portar bajo demanda):
- Copiloto deslizable
- Audio refs para Seedance rtv (lipsync con voz)
- Anchor mode con sticky chip "Editando esta imagen"
- Pipeline suggestion banner
- Batch mode "a cada imagen"

**Lo que v2 ganó respecto a v1**:
- Sidebar control + galería derecha (split layout estilo Freepik)
- Bloques de generación con variantes lado a lado
- Variantes con sus propias acciones en hover (sin ambigüedad)
- Lightbox con navegación entre variantes (teclado ← / → + flechas en pantalla + descarga)
- Dictation (Web Speech API → es-AR → appendea al prompt)
- Refs con replace-in-place (mantiene el `[imgN]`, no perdés menciones del prompt)
- Look & Feel con 3 caminos (saved / upload / receta a mano)
- **Consistencia** — anchor de identidad o producto (ver entrada propia)
- Drawer derecho overlay con thumbs de la sesión
- @-mention popover en el prompt
- Animar con prompt default + recomendador Gemini Vision

---

## 2026-06 — Consistencia (anchor por tipo: avatar o producto)

**Contexto.** El usuario pidió un equivalente de Look & Feel pero para identidad: "tengo una foto de un modelo pero le quiero pasar una foto buena de la cara para que ajuste consistencia". Mi primera versión declaró "esta imagen es la ground truth de identidad" sin diferenciar el TIPO de cosa anclada.

**Decisión.** Distinguir el tipo (`avatar` vs `product`) y construir prompts distintos. Modelo mental:

> Output = `[img1]` tal cual, **excepto** el aspecto declarado (cara o producto) que se reemplaza para matchear la ref de consistencia.

Tres caminos en el panel:
1. Avatares guardados → tipo `avatar` (reemplaza cara/identidad)
2. Productos guardados → tipo `product` (reemplaza producto)
3. Subir ad-hoc → DOS botones (Cara / Producto) para que el usuario declare el tipo

Solo una ref de consistencia activa a la vez (la nueva reemplaza la anterior). Marcada con badge "ID" burgundy + border doble en la card.

**Limitación honesta.** Nano Banana 2 no tiene face/subject conditioning real. Es prompt engineering agresivo. Para identity preservation 100% hay que migrar a Flux Kontext, Higgsfield, etc. (cambio de provider, no de prompt).

---

## 2026-06 — Multi-foto por prenda (ClothingItem)

**Contexto.** `ClothingItem` solo tenía `imageUrl`. Para Ecommerce Pack significaba que el modelo veía la prenda solo desde un ángulo → cuando renderizaba la espalda o un detalle, se la inventaba. `Product` ya tenía `images[]` (multi-foto).

**Decisión.** Extender `ClothingItem` con `images?: Array<{filename, imageUrl, label?}>` (front + 2 extras). Endpoint nuevo `POST /api/brands/:id/clothing/:cid/images`. UI en Brand Settings replica el patrón de Products.

**Ecommerce Pack lo consume con priorización smart por tipo de shot**: front siempre va; back/detail van solo cuando el shot lo pide. Cap de 8 refs respeta el límite de Fal.

---

## 2026-06 — Fashion Reel Looks mode con shots seleccionables (multi-shot por outfit)

**Contexto.** Looks mode generaba **una escena por outfit** con un cycle rotativo de framings (close-up / medium / full-body / medium-close). Para video catálogo profesional ("modelo con fondo estudio, plano general + plano detalle por cada outfit") faltaba poder elegir QUÉ planos generar por look.

**Decisión.** `VIDEO_SHOT_CATALOG` con 4 shots (`general`, `medium`, `detail`, `back`). Cada outfit × cada shot tildado = una escena. Defaults: `general + detail`. Cada shot tiene su propio `motion` que `handleAnimate` inyecta (ej. `detail` = dolly-in lento, no sway de modelo).

**Pipeline reusado**: `handleBaseImage` / `handleMultishot` ahora hacen lookup del outfit por `scene.garmentId` (no más `slice(i, i+1)` que asumía 1 escena = 1 outfit). El render concatena en el orden del array.

**No incluido** (deliberado): shots de lifestyle (caminando, sentado, etc.). El usuario los pidió fuera por ahora — se introducen junto con pose-ref por shot cuando llegue ese sprint.

---

## 2026-06 — Surfaces dark con más contraste + paleta brand burgundy + light mode menos blanco

> ⚠️ **SUPERADA** — el acento burgundy se reemplazó por rosa `#ff5f8f` (2026-09, "Workspace de 3 columnas, sistema visual unificado"). Fuente de verdad: `openspec/specs/design-system/spec.md`.

**Contexto.** El cambio anterior a "off-white minimal" había aplastado toda jerarquía. Las cards se confundían con el bg. El usuario reportó "todo muy liso". En light mode, el blanco puro cansaba la vista.

**Decisión.** Tres cambios en `index.css`:
1. **Surfaces dark mode**: más separación entre niveles (`canvas #060608 → surface-3 #3c3c45`). Cards "flotan" sobre bg.
2. **Brand burgundy** (`#C45830`): acento secundario para hover de pills, border de variante activa, badges, focus rings. **No** se usa como fill en CTA primario (Generar sigue blanco).
3. **Light mode**: canvas y surfaces en grises finos (`#e5e5e8 → #d4d4d7`). Las cards distinguen por contraste, no por blancura.

**Burgundy se eligió** porque está en los docs de marca de Coevo. La alternativa era naranja vivo `#E07B3C` — descartada por menos editorial.

---

## 2026-06 — Anti-OOM: limpieza de 649 MB de data URLs + saneamiento al persistir

**Contexto.** Lab v2 reventaba con "Aw, Snap! Error 5" al cargar. Diagnóstico: `backend/data/generations.json` tenía **649.8 MB** de data URLs base64 acumuladas en `metadata.refs[].url`. Cada vez que el browser hacía fetch del histórico, OOM instantáneo.

**Decisión y ejecución.**
1. **Script de limpieza** ejecutado: 171 data URLs reemplazadas por strings vacíos. Archivo pasó de ~650 MB → 4.3 MB. Backup en `generations.json.before_oom_cleanup`.
2. **`sanitizeRefsForPersist` en client**: al guardar nueva generación, descarta `data:` URLs antes de mandar al backend. Solo persiste URLs `http(s)://`.
3. **Load del Lab v2**: descarta `refs` (no las trae a memoria) + cap a 20 generaciones + filtro por `toolId === "manual_lab"` (antes traía generaciones de TODAS las tools, contaminando + cargando todo).

**Lo que se perdió**: si tocás "Regenerar" en una generación antigua del histórico, las refs vienen vacías y tenés que volver a subirlas. Tradeoff razonable — la galería no se rompe con la deuda histórica.

---

## 2026-06 — ToolRunPage gigante (DEUDA UX abierta)

> ⚠️ **SUPERADA** — en parte resuelta por el workspace-template (2026-09). La deuda de tamaño sigue: ~15.300 líneas.

**Contexto.** Las páginas de tools (`/dashboard/generate/<tool>`) acumularon mucho durante 2025-2026: brief box, Coevo Agent, mode toggle, visual style, references, allow faces, tabs de assets, ajustes técnicos en desplegable, motor de video, duración, direction, setting, style ref. Para configurar Fashion Reel hay que scrollear 3 veces. Cada sección es su propia card. Ajustes técnicos están detrás de un desplegable que casi nadie abre.

**Diagnóstico**: arquitectura visual heredada de v1 del Lab (cards apiladas verticales). El Lab v2 demostró que el patrón **sidebar control 420px + área principal** funciona mejor para flujos densos.

**Decisión.** Replicar el layout split de Lab v2 en `ToolRunPage`. Sidebar izquierdo con TODA la config compacta; área principal con steps del pipeline + resultado.

**Pendiente** — el diseño concreto se discute en un sprint dedicado. Las dimensiones son grandes (ToolRunPage tiene 6000+ líneas, lógica de 10+ tools). Approach progresivo: arrancar por Fashion Reel y Ecommerce Pack (las más usadas) y migrar las otras tools una por una.

**No aplicar a todas las tools indiscriminadamente** — Content Analyzer, Avatar Sheet, Product Sheet tienen flujos lineales que el layout actual cubre bien. El split solo gana en tools con muchos parámetros (Fashion Reel, Ecommerce Pack, Video Ad Creator).

---

## 2026-07 — Dirección estética "fina" (serif + glass + image-first, dark-first)

> ⚠️ **SUPERADA** — el serif elegido acá (Fraunces) se reemplazó por Instrument Serif (2026-09). Ver `openspec/specs/design-system/spec.md`.

**Contexto.** La app se sentía más "herramienta de dev" que producto premium (ref: Pletor).
Faltaba refinamiento visual en las superficies de marca.

**Decisiones.**
1. **Serif de display Fraunces** (`--font-display`, utility `font-display`) para titulares
   (Home, Dashboard Home, Campañas). Inter se queda en UI/body. El serif es el 80% de la
   sensación "editorial". Descartado Instrument Serif (menos carácter).
2. **Cards image-first**: la imagen llena la card, gradiente oscuro abajo, label encima
   (el patrón de las category cards de Pletor). Aplicado en Home, Dashboard Home, Campañas,
   y el `ToolCard` del Generate (ya lo era).
3. **Glassmorphism selectivo** con los tokens `--glass-*` existentes (bg/border/sheen).
   Solo en superficies de marca con un fondo detrás para frostear. **NO** en las tools de
   trabajo densas (glass sobre config = ilegible + choca con "todo visible").
4. **Profundidad dark = glow, no sombra.** Halos del burgundy detrás de heros/saludos.

**Enviado.** Landing showcase, Dashboard Home (saludo glass + carousel image-first +
campañas), sidebar colapsable, onboarding tour (`<Coachmarks>` reusable), "¿Cómo
funciona?" por tool (`<ToolHelpButton>` data-driven).

**Qué pasó después.** La galería de use-cases en Generate (carousels agrupados) se
**revirtió**: el `ToolCard` (pensado para grid) colapsa dentro de un carousel flex → filas
vacías. Aprendizaje: **para un carousel, card propia con altura fija**, no reusar el de grid.

**Límite.** El "fino" va en brand surfaces (Home/Dashboard/Campañas/Portal). Las tools de
trabajo se quedan **densas y funcionales** (ver 2026-06 "todo visible / no colapsables").

---

## 2026-07 — Campañas + arquitectura de nodos + framing Studio/App

**Contexto.** El usuario quiere dar acceso a marcas para trabajar por campañas, y notó que
cada tool "es como un canvas" (pipeline de steps) — ref al node-canvas de Pletor.

**Decisiones.**
1. **Campañas** = contenedor por marca (setup con assets del brand kit → generar piezas
   in-place → revisar → [futuro: aprobar → video+voz]). Entidad + CRUD + UI. Adapta
   patrones de "Invent" (proyecto cliente confidencial, NO copiar su código). Spec:
   `docs/campaigns.md`.
2. **Arquitectura de nodos** como cura de la deuda del monolito (`ToolRunPage` +
   `tool.id === "..."`). Investigación del landscape (n8n/ComfyUI/Langflow/Dify) →
   **primitivas de step tipadas + renderer genérico**, **stacked-steps primero** (canvas
   React Flow después como renderer aditivo), **ejecución backend**, migración
   **tool-por-tool detrás de un adapter**. Plan completo: `docs/producto/architecture-nodes.md`.
3. **Framing Studio vs App**: dos renderers sobre UN grafo. **App** (cliente corre un form
   simple → output) = App-first, es lo que ya somos. **Studio** (agencia compone) = Fase
   posterior. NO invertir el orden (canvas-first = anti-pattern del research).

**Modelo de negocio (avalado):** vender OUTPUT (servicio productizado, vertical
moda/ecommerce), NO SaaS horizontal. El moat es workflow + criterio + brand context, no la
IA (todo corre sobre modelos commodity).

---

## 2026-07 — Build de producción: `vite build` (type-check separado)

**Contexto.** `npm run build` (`tsc -b && vite build`) fallaba por **204 errores de tipo
pre-existentes** (mayormente `noUnusedLocals` + accesos dinámicos a `config`), acumulados
hace tiempo. El dev anda perfecto (esbuild ignora tipos); solo el gate de `tsc` trababa el
deploy.

**Decisión.** `build` → `vite build` (siempre produce `dist/` deployable). `typecheck` →
`tsc -b` (script nuevo, opcional/CI). La deuda de 204 errores queda como limpieza dedicada
(empezar por los ~66 `TS2339` reales, que sí pueden esconder bugs — los "unused" son ruido).

**No es código roto**: la app corre. Es deuda de estrictez.

---

## 2026-08 — Coevo World: Studio pasa a ser un lugar adentro, no la app entera

> ⚠️ **SUPERADA** — World/Studio se eliminó en 2026-09; el sidebar hoy es plano (Inicio, Campañas, Marcas, Generar, Contenido, Lab).

**Contexto.** Estudiando Superspace (Superside) quedó claro que lo que le falta a Coevo no
es capa de generación — esa es más profunda que la de ellos — sino **capa de operación**:
qué se pidió, en qué estado está, qué costó, qué devolvió el cliente. Ver
`competitive-research.md` § Superside, sección 11 (UI verificada por screenshots).

**Decisión.** Se envuelve la app en un shell llamado **Coevo World** (nombre provisorio;
se descartó "Coevo Space"). La fábrica de tools sigue igual y pasa a ser **un item del
sidebar** — se entra a ella desde un pedido y se vuelve con una pieza que tiene costo y
estado. Alrededor: Trabajo, Brand Brain, Clientes.

**Regla de arquitectura (importante).** La capa de operación vive en rutas y módulos
propios que CONSUMEN las tools. Ni una línea adentro de `ToolRunPage.tsx` — con 14.910
líneas, meterle esto es matarlo.

**Alternativa descartada.** Construir un producto aparte ("Coevo Brains"). Tendría que
leer marcas, assets, generaciones y costos, que viven todos acá → problema de sincronización
permanente. Lo que hace valioso a Superspace es justamente estar soldado a donde el trabajo
pasa.

**Qué se construyó primero.** El costing layer real (`lib/costLedger.ts`) y la pantalla
`/dashboard/trabajo`. El razonamiento del orden: la calidad se puede mejorar cuando sea,
pero **cada pieza generada sin registrar su costo es un dato irrecuperable**.

**Dato que apareció en el camino.** El `pricing.ts` que existía estimaba Nano Banana a
$0.039/imagen. El real es $0.08 base y **$0.12 en 2K** — el estimador que ya se mostraba en
Campañas venía 3× por debajo.

---

## 2026-08 — Accesos al portal: un link por persona, no cuentas (todavía)

**Contexto.** El portal pasó a ser de dos vías: el cliente además de aprobar, pide. Ahí
apareció la pregunta de login. Hasta ese momento había **un token por marca**, así que
todos los que tuvieran el link eran "el cliente".

**Decisión.** Un token por **persona** (`brand.portalAccess[]` con nombre, email opcional
y fecha de revocación). Mismo link mágico, cero infraestructura de auth, pero:
- el `requestedBy` de un pedido sale del LINK, no de lo que tipee el cliente
- se le puede cortar el acceso a uno sin romperle el link a los demás
- revocar no borra: queda la fecha, así los pedidos viejos siguen diciendo quién los mandó

El token legacy por marca se sigue aceptando para no romper links ya repartidos, y la
pantalla de Clientes lo muestra advirtiendo que los pedidos que entren por ahí van sin
nombre.

**Alternativa descartada (por ahora): cuentas de verdad.** Email+password propio queda
descartado directamente — mantener reset, verificación y sesiones no aporta nada que Clerk
no dé. Clerk entra cuando pase **una** de estas tres: que el cliente suba sus propios
assets, que haya que cobrarle, o que distintas personas necesiten permisos distintos
(uno aprueba, otro solo mira). Sus "organizations" mapean uno a uno con las marcas.

**Por qué no adelantarlo.** Mientras el cliente solo mire, comente y pida, el link con
nombre da el 90% de lo que se quiere del login a un costo de casi cero.

---

## 2026-08 — El cliente no encarga trabajo: deja notas

> ⚠️ **SUPERADA** — la caja de notas se sacó del portal en el rediseño del 2026-08-26 (commit `f081185`: *"no quedaba claro qué era ni qué pasaba después"*). El endpoint que creaba notas se borró el 2026-10-03; quedan los de lectura del lado de la marca, para las notas viejas. **Lo que sigue vigente:** el cliente no encarga trabajo; la campaña es el resultado del briefing.

**Contexto.** El portal se había construido con una caja de "pedí lo que necesites" que
creaba una campaña directamente. El usuario lo frenó: *"esto de pedí no tiene sentido, se
supone que hay una instancia de briefing, reuniones"*. Tenía razón, y era un error de
modelo, no de diseño.

**El problema.** Esa caja implica que el cliente puede encargar trabajo como quien pide un
delivery: sin brief, sin scope, sin presupuesto acordado. Superside puede tenerla porque
atrás hay un contrato de $30k/mes con horas ya compradas — el pedido se descuenta de una
bolsa. Coevo no tiene esa bolsa, así que la caja prometía algo que el modelo comercial no
puede sostener.

**Decisión.**
- La **campaña sigue siendo el resultado del briefing**, del lado de la agencia. Eso ya
  existía (`NewCampaignPage` con brief, productos, shot plan) — solo estaba mal que el
  cliente pudiera saltearse la instancia.
- Lo que el cliente escribe es una **nota** (`brand.portalNotes[]`), no una orden. Llega a
  Trabajo bajo "Dijo el cliente", con la aclaración de que no es trabajo hasta definirlo
  juntos, y se marca como conversada.
- El portal deja de girar alrededor de pedir y pasa a girar alrededor del **plan**: las
  campañas briefeadas con su estado en lenguaje de cliente.

**Cómo entra el trabajo, confirmado con el usuario:** por campaña puntual, briefeada
cuando surge. No hay plan mensual fijo — por eso el portal lista campañas y no un
calendario.

**Cuándo se revisaría.** Si alguna vez hay retainer con horas contratadas, la caja de
pedido directo vuelve a tener sentido: ahí el pedido se descuenta de algo acordado.

---

## 2026-08 — Todo lo que es de una marca vive adentro de la marca

**Contexto.** El nav del World había quedado con Inicio · Trabajo · Marcas · Brand Brain ·
Clientes. El usuario preguntó lo obvio: *"¿cuál es la diferencia entre clientes y marcas?
¿y entre esta información y lo que está en Brain?"*. La respuesta honesta era: se pisan.

**El error.** Brand Brain se copió de Superspace, donde es un ítem de primer nivel. Pero
ahí funciona porque **es** la configuración de marca — no hay otra pantalla. Coevo ya tenía
`BrandSettings` con 12 secciones haciendo ese trabajo, así que Brand Brain terminó
mostrando la misma dirección de arte que ya estaba ahí, con una sola cosa propia: el loop
de feedback. Y Clientes era, igual, una vista por marca viviendo fuera de la marca.

**Decisión.** Brand Brain y Clientes dejan de ser destinos y pasan a ser dos secciones más
adentro de la marca: **Aprendizaje** y **Accesos**. El nav del World queda en tres:
Inicio · Trabajo · Marcas, más la puerta a Coevo Studio.

**La regla que queda.** Todo lo que es *de una marca* vive adentro de la marca; el nav de
afuera es la operación (qué hay que hacer, en todas las marcas). Antes había tres lugares
distintos para hablar de Koxis y para saltar entre ellos había que usar el switcher — que
es exactamente de dónde salía la confusión.

**Qué NO cambió.** La lógica: el loop de feedback, los links por persona y sus endpoints
siguen iguales. Solo cambió dónde vive cada pantalla.

---

## 2026-08 — El pedido en papel claro: piloto de paleta

**Contexto.** Tres rondas de "está feo" sobre la app interna. El diagnóstico que quedó:
el problema no era el tono oscuro sino **el acento**. Un mismo terracota saturado marcaba
lo seleccionado, lo urgente y el botón de guardar — un color que significa tres cosas no
significa ninguna — y encima sobre negro puro se lee barato.

**Decisión.** Se dibujaron tres paletas sobre la misma pantalla (claro / carbón cálido /
papel oscuro) y el usuario eligió **un híbrido: papel claro con la estructura del papel
oscuro** — sin cajas, líneas finas, serif de libro para lo que se lee, sans para lo que se
opera. El color de acento lo define él más adelante.

**Cómo queda preparado.** `--accent` es una sola variable, hoy en tinta (#1a1817). El día
que exista un color de Coevo se cambia en un lugar y aparece en los tres únicos puntos
donde importa: lo elegido, lo urgente y la acción principal.

**Es un PILOTO, no una migración.** Se implementó solo en `NewCampaignPage` — la pantalla
más importante y la que peor estaba. El resto de la app sigue oscura, así que por ahora
hay una isla clara. Es deliberado: probar la dirección en una pantalla real antes de tocar
las quince que faltan. Si al usarla convence, se migra el resto; si no, se revierte una
sola pantalla.

**Lo que también se arregló, y era de fondo:** el formulario **nunca pedía el brief**. El
campo existía en la entidad `Campaign` desde el principio y ningún input lo llenaba — por
eso todos los pedidos viejos se llamaban "Campaña sin nombre" y elegir un moodboard era
configurar sin decir para qué. Ahora el brief es la primera fila y lo único obligatorio.

---

## 2026-09 — Pose y calce: dejar de pelear por prompt, ir a endpoints especializados

**Contexto.** Durante meses fuimos acumulando constantes de prompt en
`frontend/src/tools/ecommerce_pack/index.ts` para forzar dos cosas que Nano
Banana no respeta: la POSE de una imagen de referencia y el ENCUADRE pedido
(plano medio, cintura-abajo). Hoy hay ~15 constantes (`POSE_FIDELITY`,
`STRICT_POSE`, `POSE_FULL_BODY`, `POSE_INHABIT`, `POSE_SUPPORT_AND_SILHOUETTE`,
`IDENTITY_LOCK`, `FACE_MUST_STAY`...). Cada reporte del cliente sumaba otra.
Un comentario en el propio código ya tenía el diagnóstico escrito sin sacar la
conclusión: "Nano Banana tiende a 'neutralizar' la pose hacia un parado
frontal default".

A eso se sumaban parches determinísticos: `cropImageTop`/`cropImageBottom` para
garantizar planos que el modelo ignora, y después `measureSubjectRatio` para
evitar que ese crop recorte DOS veces cuando el modelo sí obedeció.

**Lo que encontramos.** FitVTON (arXiv 2606.12012) nombra a Nano Banana
explícitamente y concluye que "el prompt engineering por sí solo es
insuficiente para dotar a los modelos comerciales de generación de imagen de
capacidad de calce confiable". Demuestra que aun con instrucciones explícitas
de talle y cuerpo, produce "calce neutro" entre cuerpos distintos. Scores de
calce: FitVTON 3.08 vs Nano Banana 2.82.

O sea: no prompteábamos mal. Es una limitación de la clase de modelo.

**Decisión.** Para pose, encuadre y calce, migrar a endpoints ESPECIALIZADOS
con parámetros reales en vez de seguir escribiendo párrafos:
- FASHN **Product to Model** — `image_prompt` guía la pose de forma nativa.
- FASHN **Reframe** — encuadre como operación dedicada, no como pedido al modelo.
- FASHN **Try-On Max** — prenda real sobre modelo preservando identidad y pose.
Costo ~$0.15-0.30/imagen; se arranca con $7.50 de créditos.

Confirma el enfoque que los productos comerciales del rubro (Botika, Veesual,
Lalaland) usan "controles por clic en vez de prompting de texto abierto".
Parámetros, no párrafos.

**Alternativas descartadas.**
- *Seguir iterando prompts*: es lo que veníamos haciendo; el paper explica por
  qué tiene techo.
- *Cambiar de generalista* (Nano Banana 2 → GPT Image 2.5, que hoy lidera el
  leaderboard de edición con Elo 1176 vs 1105): el paper implica a toda la
  clase de modelos, así que no esperamos que arregle pose ni calce. Vale un
  A/B, pero no presupuestar la mejora ahí.
- *Más crops determinísticos*: ya tenemos dos capas y se pisaban entre sí
  (bug del short mostaza: pose de cintura-abajo → salida rodilla-a-pies).

**Pendiente antes de migrar.** A/B contra el pipeline actual con prendas
REALES de cliente. No migrar a ciegas.

---

## 2026-09 — Gemini hardcodeado en 5 servicios: un bloqueo tumbó cinco features

**Contexto.** El proyecto de Google de la `GEMINI_API_KEY` recibió
`403 PERMISSION_DENIED — "Your project has been denied access"`. Diagnóstico
por sondeo: `models.list` y `countTokens` responden OK, `generateContent`
devuelve 403. No es auth ni proyecto apagado: es un bloqueo sobre las
operaciones que consumen cuota.

Se cayeron a la vez: análisis de pose ref y auto-describe de assets
(`image_analysis.py`), chat con contexto de marca (`chat.py`), generación de
guiones (`copy_gen.py`), dictado (`stt.py`) y análisis de IG
(`instagram_scraper.py`). Cinco archivos, cada uno con
`GEMINI_MODEL = "gemini-2.5-flash"` hardcodeado.

El costo de eso ya estaba anotado en `copy_gen.py:13`: *"reverted from 3-flash
— verify exact 3.x name before upgrading"*. Subir de modelo obliga a tocar
cinco archivos y basta que uno quede mal.

**Qué lo hace peor.** El análisis de pose es fail-open a propósito (para que un
fallo de Gemini no rompa la generación), así que devolvía `framing:""` y
`pose:""` EN SILENCIO. El pack seguía generando, pero sin encuadre ni
descripción de postura — el usuario veía "la pose no se respeta", no un error.
Un fail-open sin telemetría es indistinguible de un bug de calidad.

**Contexto del incidente (no es culpa nuestra).** +40 hilos en el foro oficial
de Google con el error exacto entre jun y sep 2026, alcanzando proyectos pagos
y proyectos nuevos sin una sola request. Staff de Google: "automated security
evaluations currently restrict unbilled Free Tier access". En ~10 hilos
revisados, CERO restauraciones confirmadas y ningún proceso de apelación
documentado.

**Decisión.**
1. No esperar la apelación. Proyecto nuevo bajo la cuenta de Coevo con
   facturación propia. (El proyecto afectado pertenece a una cuenta distinta
   de la que administra el equipo, sin billing vinculable.)
2. Abstraer el proveedor de texto/visión detrás de una interfaz, con el modelo
   en config y no hardcodeado por archivo. Un bloqueo debe degradar features,
   no tumbar la plataforma.
3. Donde el fail-open tenga sentido, que además LOGUEE y avise en UI. El
   silencio fue lo que hizo que el síntoma se leyera como error de prompting.

**Alternativas descartadas.**
- *Migrar a Vertex AI*: no encontramos NI UN caso verificado de alguien que,
  tras este bloqueo, migrara a Vertex y le funcionara. Si el flag es a nivel
  identidad de Google, Vertex cae igual. No presupuestar Vertex como escape.
- *Esperar a que Google lo destrabe*: apelaciones de >1 mes sin respuesta.

**Mitigación que ya teníamos sin saberlo.** La generación de imágenes no se
cayó porque va por fal, que sirve Nano Banana bajo su cuenta enterprise
(~12% de sobreprecio: $0.08/img vs ~$0.067 directo). Ese sobreprecio es, en
los hechos, un seguro contra bans.

---

## 2026-09 — Output primero, SaaS como destilación: se concilia julio con septiembre

**Por qué esta entrada.** En 2026-07 se decidió, avalado, *vender OUTPUT (servicio
productizado), NO SaaS horizontal*. En 2026-09 se escribieron
`market-positioning.md` y `financial-model.md`, que modelan "el SaaS", tres
tiers de precio "estructural, no opcional" y una ronda de $200-300K — **sin
registrar entrada acá**. Quedaron dos caminos conviviendo y ninguno marcado como
vigente. Resultado práctico: cada vez que aparece un cliente nuevo se
re-discute desde cero si construirle algo propio o algo genérico. Esta entrada
cierra eso.

**La decisión: no son dos caminos, es una secuencia.**

Vender output es el modelo vigente. El SaaS no es una alternativa ni un pivote
pendiente: es lo que queda **después** de producir para clientes reales y
destilar lo que se repite. El orden importa y no se invierte.

La evidencia de que funciona así ya está en el repo, tres veces:
- **Clara Ibarguren** → sus correcciones (morley, calce, tiro) son hoy Ecommerce
  Pack. La tool no se diseñó y después se validó; salió de resolver un caso bien.
- **Garçon García** → el sistema de proporciones adolescentes y el banco de poses
  por plano.
- **PROMAN** → el SOP de video documental en `docs/guias/video-ad-production-sop.md`.

Ninguna de esas capacidades se podría haber especificado por adelantado. Salieron
de que un cliente exigente señalara un error concreto.

**La regla operativa (el criterio que faltaba).** Ante cualquier pedido de un
cliente, la pregunta NO es "¿esto es producto o es para este cliente?" sino:

> ¿Esto lo voy a volver a necesitar con el próximo cliente?

- **Lleva el nombre del cliente adentro** (sus líneas de producto, su tono, su
  formato) → es contexto de marca, va al Brand Kit. Nunca al código.
- **Lo vas a repetir con el que viene** (producir N piezas/mes, saber en qué
  estado está cada una, medir el costo) → va a la plataforma.

Es el mismo criterio ya ejercido en 2026-08 con el portal ("la caja prometía
algo que el modelo comercial no puede sostener") y con los accesos (links por
persona en vez de Clerk, con tres gatillos escritos). El patrón: **construir la
versión mínima que el modelo comercial actual sostiene, y dejar escrito el
gatillo que dispara la completa.**

**Qué NO cambia.**
- App-first sigue vigente (2026-07): la App es lo que ya somos; el Studio donde
  la agencia compone es fase posterior. NO invertir el orden.
- La capa de operación vive en módulos propios que CONSUMEN las tools. Ni una
  línea dentro de `ToolRunPage.tsx` (2026-08).
- Todo lo que es de una marca vive adentro de la marca (2026-08).

**Qué queda como hipótesis, no como plan.** El SaaS sigue sin evidencia. El
propio `market-positioning.md` lo dice: *"ninguna marca usó la herramienta sin
Gonzalo operando"*, y define el experimento — 2-3 marcas con acceso directo,
medir si la usan solas. Ese experimento NO se corrió. Hasta que se corra, "el
SaaS" es una sección de un doc, no una decisión. Los tres tiers de precio y la
ronda de `financial-model.md` se leen en ese marco: escenarios, no roadmap.

**Gatillos que moverían esto a decisión.** Los mismos tres de 2026-08 para auth,
porque son los que convierten a un cliente en usuario: que el cliente suba sus
propios assets, que haya que cobrarle por uso, o que distintas personas
necesiten permisos distintos. Sumo un cuarto, específico de este debate: que una
agencia (tipo Delfi) pida usar la herramienta para producirle a SUS clientes.
Ese es el caso que `market-positioning.md` marca como durable, y el único que
justifica multi-tenant.

**Lo que es previo a todo esto.** `market-positioning.md` §8 marca en rojo:
*"Calce no se resuelve — Consistencia sigue siendo prompt engineering → sin foso
técnico no hay producto defendible"*. Da igual qué modelo de negocio se elija si
eso no está resuelto. Ver la entrada 2026-09 sobre pose/calce y endpoints
especializados.

**Docs a corregir** (quedaron desactualizados y contradicen lo que ya existe):
- `CLAUDE.md` y `pending-features.md` listan Client Portal como *Planned*: existe
  desde 2026-08 (links por persona, aprobación por clip, estados de trabajo).
- `campaigns.md` da la Fase 1 (entidad Campaign + CRUD) como pendiente: está
  implementada en `backend/main.py`.
- `product_vision_ux.md` (abril 2026) describe la plataforma como herramienta
  interna pura, framing anterior a todo lo demás.

---

## Cómo usar este archivo

- **Agregar entrada cuando.** Tomamos una decisión que: (a) descarta otra opción razonable, (b) no es obvia leyendo el código, (c) podría confundir a otro dev futuro o re-discutir en 3 meses.
- **No agregar entrada cuando.** Es un bugfix, refactor mecánico, o algo trivial.
- **Formato.** Fecha YYYY-MM, título, contexto, decisión, alternativas descartadas, "qué pasó después" si aplica.
- **Linkear.** Cuando una entrada nueva revisita una vieja, citar la fecha de la vieja.

## 2026-11-24 — La nota de versión es una frase; lo interno va en la ficha
Gonzalo vio la entrega «Reel · Pauta que vende (caso Koxis)» con una nota de seis renglones que mezclaba qué cambió,
una propuesta de pauta y pendientes internos — y esa nota la ve el cliente. Desde hoy: en Entregas la nota ocupa
dos renglones como mucho (el texto entero queda al pasar el mouse); el MCP rechaza notas de más de 160 caracteres
(`nueva_ronda`, `renombrar_entrega`) y dice que lo interno va en `guardar_ficha`; y una nota se puede corregir
(`PATCH /api/deliveries/{id}` con `note`, que también reescribe el comentario «Versión N: …»).

## 2026-11-24 — Studio en claude.ai: OAuth propio sobre el login de Cloudflare, el MCP sin permisos propios
Paso 1 de `openspec/changes/studio-en-claude`. Studio hace de servidor OAuth chico (registro dinámico, PKCE S256)
en vez de usar un proveedor aparte: la pantalla «Autorizar» queda detrás de Cloudflare Access, así que el token
nace del mismo login y del mismo mail que la app, sin contraseñas nuevas. El MCP remoto no tiene permisos: llama a
la API con el token de la persona y `roles.py` decide (un cliente ve sólo su marca, también por la API directa).
Se abren en Cloudflare sólo el descubrimiento, `/oauth/register`, `/oauth/token` y `/mcp`; la app los vuelve a
trabar. Volver sólo a claude.ai/claude.com o a localhost. Tokens con hash, 1 h + refresh de 30 días que rota.
Las herramientas se escriben una vez (`mcp/coevo-studio/tools.mjs`) para el local y el remoto; el remoto, sólo leer.

## 2026-11-28 — Campaña con mesas y storyboard en Entregas; Claude trabaja desde el chat de cada uno

**Contexto.** Gonzalo miró Piko Club, que tiene un canvas por proyecto, un storyboard numerado atado al canvas
y reviews para el cliente. Le gustó la vista de storyboard, pero Piko es pago y no lo quiere usar.

**Decisión** (`openspec/changes/storyboard-y-mesas`, con boceto):
- El **storyboard es una entrega** (`kind: storyboard`): cuadros numerados con aprobación y charla por cuadro.
  Usa las rondas, los comentarios por lámina y las reglas aprendidas que ya existen.
- La **campaña es el espacio de trabajo**. Sus **mesas** son por persona o por escena, y todos ven todas.
  Nuestro canvas es la mesa: el Lab abierto dentro de la campaña. **No hay canvas nodal.** Esto sigue lo
  decidido el 2026-10-18 («sin canvas propio»): la mesa es una grilla, no un editor nodal.
- **El número de cuadro es el puente.** Lo generado «para el #5» queda atado a ese cuadro. El storyboard
  muestra las variantes del #5 y lleva a la mesa donde se generó. «Reemplazar» ordena así: primero lo
  marcado para el cuadro, después las ★ y al final el resto.
- **Agéntico.** En la mesa manda «Con Claude» (lo que se pidió y lo que hizo) más las recetas. «A mano»
  (elegir el modelo) queda como segunda pestaña. Claude trabaja desde el claude.ai o el Claude Code de
  cada uno, con el conector. **No hay chat adentro de Studio** por ahora: se piensa cuando se piense
  cómo venderlo.

**Descartado.** Usar Piko (es pago y parte la memoria en dos lugares). Un canvas nodal propio (caro, y no
lo necesitamos). Mostrar «todas las generadas de la campaña» sin orden (son miles).

## 2027-01-01 — Panel a la izquierda, cerebro por marca y estrategia del mes

**Contexto.** Costaba entender qué es Studio. Gonzalo aprobó una maqueta con panel, cerebro de marca y estrategia, y
pidió dos cosas: que no se mueva nada para los clientes que ya la usan y que cada marca pueda ser distinta.

**Decisión** (`openspec/changes/panel-y-cerebro`):
- **De a una marca.** La lista está en `frontend/src/lib/panel.ts`. Las demás siguen con la barra de arriba.
- **Una base común y partes propias.** Cada marca suma, renombra, ordena u oculta. Ocultar no borra.
- **Tablas nuevas, con historial**, en vez de sumarle campos a la ficha. Volver atrás es sacar la marca de la lista.
- **Nada entra solo.** Studio propone dónde va el contexto y una persona lo confirma. Cambiar una parte aprobada la
  vuelve a «falta aprobarla».
- **La idea vive en Estrategia y la pieza terminada, en Entregas.** La idea se enlaza con su entrega cuando existe.

**Pendiente antes de sumar otra marca.** Las herramientas de Crear todavía leen la ficha vieja (tarea 5.1).

---

## 2027-01-01 — Formatos: memoria visual, no una herramienta

**Contexto.** En la maqueta había nueve formatos fijos. Gonzalo: «¿debería estar cerrado? El uso debería ser desde Claude, ¿no? Pero lo usamos como una memoria visual».

**Decisión.** Un formato es una forma de pieza con su ejemplo, para qué sirve, qué hace falta y cómo se hace. Cada marca tiene los suyos: se suman, se cambian y se archivan. Studio los guarda y los muestra; la pieza la hace Claude, que los lee con `ver_formatos`, y la entrega queda apuntando a su formato. Así, con el tiempo, cada formato junta sus piezas y cómo les fue.

**Detalles que importan.**
- Los ejemplos se **copian** a la carpeta del formato: borrar la entrega de la que salieron no los rompe.
- Un formato se puede dejar a la vista de otras marcas. La que lo quiere lo copia y desde ahí es suyo; cambiarlo no toca al original.
- `formatId` sólo viaja en la vista del equipo.
- «Formatos aprobados» de la Marca de siempre (`carouselRefs`, imágenes sueltas) queda como está: ninguna marca lo usaba en la copia local.

**De paso.** Un link con `?marca=` ahora abre esa marca en cualquier pantalla, también la primera vez que alguien entra a Studio. Antes caía en otra marca.

**Alternativas descartadas.** Un botón «Crear con este formato» adentro de Studio: duplica lo que hace Claude. Una base única para todas las marcas: obliga a mantener una lista que nadie usa entera.

---

## 2027-01-01 — Referencias: qué le miramos a cada cosa

**Contexto.** En el panel, «Referencias» abría la pantalla vieja de Marca. Gonzalo: «lo de Referencias está diferente». La maqueta era una galería de lo que guardamos de afuera.

**Decisión.** Una referencia es un video o una imagen de otro, con una frase de qué le miramos, de quién es, el link al original y, si corresponde, a qué formato nuestro se parece. Es de la marca y la ve todo el equipo. La pantalla vieja pasa a **Marca → Material y documentos**.

**Detalles que importan.**
- Es material de otros: se estudia, no se publica. El conector lo dice y el servidor no le da esos archivos a un cliente (tampoco los de Formatos).
- Archivar no borra.

**Alternativas descartadas.** Usar los tableros: son de una persona, sólo llevan imágenes y piden otra ficha.

**Moodboards, en la misma sección.** Gonzalo: «¿y moodboard? ¿referencias visuales de Pinterest?». Ya se podían traer, pero desde Campañas o desde la ficha vieja. Ahora son la segunda parte de Referencias, sobre los mismos datos.
- Una imagen sacada a mano no vuelve al actualizar el tablero (`pinsOut`). Borrar el moodboard entero la olvida.
- El tope es por tablero (100) y no por marca. Las sueltas siguen en 24.
- Pinterest entrega como mucho las últimas 25 de un tablero público, y sólo imágenes.

**Carpetas por lo que es, no por de dónde vino (el mismo día).** Gonzalo: «estaría bueno tenerlo dividido en carpeta, para saber qué es cada cosa», «¿por qué las ideas de motion están adentro de moodboard?». Ideas y Moodboards separaban por origen, y el tablero de Pinterest mezcla motion, foto y gráfica. Reemplaza las dos partes: cada carpeta junta las piezas con nota y las imágenes sueltas. Una carpeta existe mientras tenga algo adentro. La de una imagen suelta es su `board`, así las campañas usan carpetas sin cambiar nada; al renombrar una, las campañas que la usaban la siguen.


---

## 2027-01-01 — Estrategia: el mes, al lado de lo que cambia con el mes

**Contexto.** El mes estaba arriba de todo. Gonzalo: «es raro, ¿no? ¿Qué pasará si tuviésemos muchos meses?».

**Decisión.** «Qué vendemos» queda arriba, porque no cambia todos los meses. El mes encabeza su parte: enfoque, semanas y cierre. Se elige de una lista ordenada por año, con flechas y «Volver a este mes»: con años de trabajo ocupa lo mismo.

**Alternativa descartada.** Una fila con enero, febrero, marzo: crece sin límite.

---

## 2027-01-01 — Perfil: la grilla antes que la pieza

**Contexto.** Gonzalo: «lo que vamos subiendo (lo confirmado) ¿va quedando como memoria? ¿y de cómo se va viendo el perfil?». Entregas muestra las piezas de a una y nada decía cómo quedan juntas. Tampoco había forma de marcar que algo ya había salido.

**Decisión.** Una sola grilla, recortada y ordenada como Instagram. Sale de lo que ya existe (Entregas y las ideas con fecha de Estrategia) más una tabla chica, `brand_posts`, para lo que se publicó por afuera. Esos posteos no entran en Entregas: no son trabajo por aprobar y la llenarían. Un posteo se puede enganchar a su pieza, para que no se vea dos veces. «Publicada» es una marca que pone una persona: Studio no publica. Una idea cuyo día ya pasó sin pieza deja de verse acá y sigue en Estrategia.

**Para Claude.** `ver_perfil` devuelve la lista y una imagen de la grilla, con un número por celda. Así mira el conjunto antes de proponer.

**Alternativa descartada.** Leer Instagram en vivo: hace falta que cada marca conecte su cuenta. Por ahora los posteos se cargan una vez.

## 2027-01-02 — Estrategia: cada idea con su imagen

**Pedido (Gonzalo, mirando enero):** «¿tiene sentido que haya imágenes acá? si hace, dale».

**Decisión.** Cada idea muestra una imagen chica. Con pieza, es la portada de la pieza y se actualiza sola; sin pieza, una que sube
el equipo (un cuadro del storyboard, una referencia). Sin imagen no se ve nada: ningún recuadro vacío. En Perfil las ideas
siguen en gris: una referencia ahí haría creer que el Instagram ya se ve así. La imagen es sólo del equipo.
