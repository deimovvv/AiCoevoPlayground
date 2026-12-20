# tableros — juntar y mirar material, además de producir

**Estado:** propuesto (2026-12-20), espera el OK de Gonzalo. Nada construido.
**Pedido (Gonzalo, 2026-12-20):** «quiero cargar cosas en Fermenting, moodboards y todo eso, y siento que está
pensado para producción de contenido nada más».

## Por qué

- **Un moodboard por marca, hasta 24 imágenes** (`upload_moodboard`, `backend/main.py`). Es a propósito: son las
  que Studio lee al generar. Para juntar material no alcanza: el de Deimov ya tiene 69 imágenes en ocho temas.
- **Las mesas cuelgan de una campaña** (`storyboard-y-mesas`). Sin campaña no hay dónde poner nada.
- **Una imagen no guarda su licencia ni por qué está.** Sólo nombre y descripción (y el origen, si vino de Pinterest).
- **El mismo material se repite.** Las láminas del CENPAT las usan ALGÜNA, Fermenting y Deimov, cada uno por su lado.

Hoy ese material vive en `deimov/docs/mi-moodboard/` (repo), `~/cov/archivos/` (una sola compu) y Pinterest.

## Qué cambia

**Cada marca tiene Tableros.** Un tablero es un tema («Ondas y sonido», «Láminas de algas»), con nombre, una
línea de qué busca y sus imágenes. Sin el tope de 24.

1. **Cada imagen dice de dónde viene:** qué es, fuente y link, licencia, por qué se guardó, quién la sumó y cuándo.
   Sólo la imagen es obligatoria. Si no hay licencia, dice «derechos sin confirmar».
2. **Tres maneras de cargar:** arrastrar archivos (compu o celular), pegar el link de un tablero público de
   Pinterest, o pedírselo a Claude.
3. **Un tablero se comparte entre marcas.** Es de una y se ve en las otras que se elijan. No se copia.
4. **Del tablero a producir:** se eligen imágenes y se mandan al moodboard de la marca o a una campaña. Las que
   tienen derechos sin confirmar avisan antes: sirven para mirar, no para publicar.
5. **El cliente no los ve.** Son imágenes de otros, para el equipo.

**La marca Deimov se crea** con relación «nuestra». Es el primer caso.

## Qué no cambia

- El moodboard de 24 sigue siendo lo que Studio lee al generar: curado. El tablero es de donde se elige.
- Pinterest sigue siendo un tablero por marca con sus secciones fijas. Studio lo importa, no lo reemplaza.
- La investigación escrita, las convocatorias y los datos del golfo siguen en sus repos.
- La herramienta del golfo de Fermenting (anotar en la costa) es otra cosa: datos propios de campo, no referencias.

## Límites, dichos

- El importador de Pinterest trae **los últimos 25 pines** de un tablero público. «Actualizar» suma los nuevos;
  los viejos de un tablero grande hay que subirlos a mano.
- Guardar la licencia ordena, no da permiso: las láminas del CENPAT siguen con derechos sin confirmar.

## Cómo se construye

- Tablas `tableros`, `tablero_marcas` (en qué otras marcas se ve) y `tablero_items`, con alembic. Archivos en
  `backend/data/tableros/<id>/`, con miniatura: un tablero de cientos de imágenes no puede cargar los originales.
- Router propio (`backend/routers/tableros.py`), no en `main.py`. Pinterest reusa `routers/importar.py`.
- Pantalla: en Marca, un bloque «Tableros» con tarjetas; adentro, la grilla, y el detalle abre al costado.
- MCP: `ver_tableros`, `crear_tablero`, `subir_a_tablero`.

## Para decidir (Gonzalo)

1. **Quién ve los tableros de Deimov.** Propuesta: sólo Gonzalo hasta que sume a alguien. Es su práctica, no un
   cliente. Hay que revisar si los permisos actuales alcanzan: un miembro del equipo hoy puede ver todas las marcas.
2. **Dónde queda el original del moodboard de Deimov.** Propuesta: Studio, y `mi-moodboard/` queda como copia
   del 20/12. Si los dos siguen vivos, se desordenan.
