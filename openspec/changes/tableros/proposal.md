# tableros — la marca como casa, y tableros para juntar referencias

**Estado:** propuesto (2026-12-21), con OK de Gonzalo al rumbo. Construir pide un OK aparte. Nada construido.
**Pedido (Gonzalo, 2026-12-20):** «quiero cargar cosas en Fermenting, moodboards y todo eso, y siento que está
pensado para producción de contenido nada más».
**Ajuste (Gonzalo, 2026-12-21):** cada uno ve sus tableros; los documentos funcionan como artifacts de claude.ai,
no hace falta pasarlos a Studio; la pantalla de Marca «está re vacía en el medio».

## Qué es Studio y qué no

Studio es el archivo de producción de cada marca, no el archivo de todo. Cada cosa va en un solo lugar:

| Qué es | Dónde va |
|---|---|
| Una imagen que inspira para una marca | Studio → Tableros (este change) |
| Una pieza hecha (foto, video, carrusel) | Studio → Entregas (ya existe) |
| Un documento, una idea, una decisión | El repo del proyecto, publicado como artifact de claude.ai; Studio muestra su link |
| La investigación personal de Deimov | `deimov/docs/mi-moodboard/`, como hasta ahora |

La regla corta: **si se mira para producir o ya se produjo, va a Studio; si se lee, va al repo.**
Studio no agrega nada frente a Notion o Claude para guardar documentos. Lo que agrega es el recorrido: la referencia
elegida entra en la generación, la pieza se aprueba o se corrige, y lo corregido pasa a regla de la marca.

## Por qué

- **La pantalla de Marca esconde lo que la marca tiene.** El centro muestra sólo campañas; con cero campañas queda
  vacío, mientras los documentos (Informe, Estrategia Creativa, Design system, Aplicaciones) quedan en la columna
  izquierda. En ALGÜNA se contradice: el centro dice «todavía no tiene campañas» y a la izquierda hay un link
  «Cena Show (campaña)».
- **Un moodboard por marca, hasta 24 imágenes** (`upload_moodboard`, `backend/main.py`). Es a propósito: son las
  que Studio lee al generar. Para juntar material no alcanza.
- **Las mesas cuelgan de una campaña** (`storyboard-y-mesas`). Sin campaña no hay dónde poner nada.
- **Una imagen no guarda su licencia ni por qué está.**
- **El mismo material se repite.** Las láminas del CENPAT las usan ALGÜNA y Fermenting, cada uno por su lado.

## Qué cambia

### 1 · La pantalla de Marca, dada vuelta

El centro pasa a ser la casa de la marca, en este orden (bloques con línea de 1px, mismo título en todos):

1. **Para hacer** — como hoy; si no hay nada, no se muestra.
2. **Documentos** — los links de Marca → Archivos (los artifacts), cada uno con la fecha en que cambió. «+ link».
3. **Tableros** — sus tarjetas. «+ tablero».
4. **Campañas** — como hoy. Si no hay, una sola línea con «+ Nueva campaña», no un bloque vacío.
5. **Entregas** — las últimas piezas, con link a Entregas.

La columna izquierda queda sólo para la identidad: logo, descripción, tono, material (productos, personas,
cómo se ve, formatos) y colores y tipografías. Los links se van de ahí: están en el centro.

### 2 · Tableros

Un tablero es un tema («Láminas de algas», «Mesa y fuego»), con nombre, una línea de qué busca y sus imágenes.
Sin el tope de 24. Sólo imágenes: los documentos no van en tableros.

1. **Cada tablero es de una persona.** Lo ve quien lo creó y a quien se lo comparta (personas o el equipo entero).
   El admin ve todos. Se ve dentro de la marca a la que pertenece y en las otras marcas con que se comparta, sin copiarse.
2. **Cada imagen dice de dónde viene:** qué es, fuente y link, licencia, por qué se guardó, quién la sumó y cuándo.
   Sólo la imagen es obligatoria. Sin licencia, dice «derechos sin confirmar».
3. **Tres maneras de cargar:** arrastrar archivos (compu o celular), pegar el link de un tablero público de
   Pinterest, o pedírselo a Claude por MCP.
4. **Del tablero a producir:** se eligen imágenes y se mandan al moodboard de la marca o a una campaña. Las que
   tienen derechos sin confirmar avisan antes: sirven para mirar, no para publicar.
5. **El cliente no los ve.** Son imágenes de otros, para el equipo.

**Primer caso: Fermenting y ALGÜNA**, con «Láminas de algas» (CENPAT) como un tablero compartido entre las dos.
Trabaja más de una persona, comparten material y de ahí salen piezas. Deimov no se carga: su moodboard ya funciona
en su repo y lo usa sólo Gonzalo.

## Qué no cambia

- El moodboard de 24 sigue siendo lo que Studio lee al generar: curado. El tablero es de donde se elige.
- Pinterest sigue siendo un tablero por marca con sus secciones fijas. Studio lo importa, no lo reemplaza.
- Los documentos siguen en los repos y se publican como artifacts; Studio sólo guarda su link.

## Límites, dichos

- El importador de Pinterest trae **los últimos 25 pines** de un tablero público.
- Guardar la licencia ordena, no da permiso: las láminas del CENPAT siguen con derechos sin confirmar.
- Hoy un rol «equipo» ve todas las marcas. Lo privado es el tablero, no la marca.

## Cómo sabemos si sirve

Al mes de usarlo: si ninguna imagen de un tablero terminó en una pieza (moodboard, campaña o entrega), alcanzaba
con Pinterest y se archiva.

## Cómo se construye

- Pantalla de Marca: reordenar los bloques que ya existen; la fecha de cada documento sale de `workLinks`
  (sumar `updated_at` si no está).
- Tablas `tableros` (con `owner`), `tablero_accesos` (personas o equipo), `tablero_marcas` (en qué otras marcas se ve)
  y `tablero_items`, con alembic. Archivos en `backend/data/tableros/<id>/`, con miniatura.
- Router propio (`backend/routers/tableros.py`), no en `main.py`. Pinterest reusa `routers/importar.py`.
- MCP: `ver_tableros`, `crear_tablero`, `subir_a_tablero`; el token de servicio de Claude actúa en nombre de quien lo pide.
