# Tareas — tableros

Cada paso se prueba antes del siguiente. No se empieza a construir sin el OK de Gonzalo.

## 1 · La pantalla de Marca, dada vuelta
- [x] 1.1 (2026-12-21; Tableros se suma cuando existan) Centro: Para hacer · Documentos · Tableros · Campañas · Entregas, bloques con línea de 1px y mismo título
- [x] 1.2 Documentos = links de Marca → Archivos; se sacan de la columna izquierda (2026-12-21)
- [ ] 1.2b La fecha en que cambió cada documento: Studio no la sabe; hace falta guardarla al publicar
- [x] 1.3 Sin campañas: una línea con «+ Nueva campaña», no un bloque vacío
- [ ] 1.4 Captura con ALGÜNA (sin campañas) y con una marca llena; mirarla como alguien que entra por primera vez

## 2 · Guardar y mirar
- [x] 2.1 Tablas `tableros` (owner; `shared` y `brands` como listas JSON en vez de tablas aparte) y `tablero_items` (2026-12-21)
- [x] 2.2 `routers/tableros.py`: crear, listar los que la persona puede ver, subir varias, editar ficha, borrar, compartir (2026-12-21)
- [x] 2.2b Mostrar el tablero en otras marcas desde la pantalla («+ otra marca», 2026-12-21)
- [ ] 2.2c Compartir con personas puntuales desde la pantalla (la API ya lo acepta)
- [x] 2.3 Miniaturas al subir; la grilla nunca carga originales
- [x] 2.4 Grilla del tablero; arrastrar archivos; ficha de la imagen al costado

## 3 · Fermenting y ALGÜNA, primer caso
- [ ] 3.1 «Láminas de algas» (CENPAT) en ALGÜNA, compartido con Fermenting, con «derechos sin confirmar»
- [ ] 3.2 Un tablero por marca con lo que ya está en sus moodboards y en Pinterest
- [ ] 3.3 A las cuatro semanas: ¿alguna imagen terminó en una pieza? Si no, se archiva

## 4 · Cargar sin abrir Studio
- [ ] 4.1 MCP: `ver_tableros`, `crear_tablero`, `subir_a_tablero` (local y remoto)
- [ ] 4.2 Pegar un link de Pinterest adentro de un tablero; «Actualizar» suma sólo los pines nuevos

## 5 · Del tablero a producir
- [ ] 5.1 Elegir imágenes → moodboard de la marca (respeta las 24) o campaña
- [ ] 5.2 Aviso si alguna tiene derechos sin confirmar

## Cierre
- [ ] `npm run build` y `tsc` sin errores nuevos; captura de la pantalla
- [ ] Guía corta de qué probar en `docs/guias/`; contrato a `openspec/specs/tableros/`
