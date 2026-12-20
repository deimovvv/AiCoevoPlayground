# Tareas — tableros

Cada paso se prueba antes del siguiente. No se empieza sin el OK de Gonzalo.

## 1 · Guardar y mirar
- [ ] 1.1 Tablas `tableros`, `tablero_marcas`, `tablero_items`: modelo + alembic
- [ ] 1.2 `routers/tableros.py`: crear, listar por marca (propios y compartidos), subir varias, editar ficha, mover, borrar; sólo equipo
- [ ] 1.3 Miniaturas al subir; la grilla nunca carga originales
- [ ] 1.4 Marca → «Tableros»: tarjetas y grilla; arrastrar archivos; ficha de la imagen al costado
- [ ] 1.5 Revisar `services/roles.py`: quién del equipo ve una marca privada (decisión 1 del proposal)

## 2 · Deimov, primer caso
- [ ] 2.1 Crear la marca Deimov en producción, relación «nuestra» (con OK de Gonzalo)
- [ ] 2.2 Importar `deimov/docs/mi-moodboard/moodboard.json`: 69 imágenes, ocho temas = ocho tableros, con fuente y licencia
- [ ] 2.3 «Láminas de algas» (CENPAT) como un solo tablero, compartido entre ALGÜNA, Fermenting y Deimov
- [ ] 2.4 Gonzalo lo usa una semana: ¿carga acá o sigue mandando las imágenes al chat?

## 3 · Cargar sin abrir Studio
- [ ] 3.1 MCP: `ver_tableros`, `crear_tablero`, `subir_a_tablero` (local y remoto)
- [ ] 3.2 Pegar un link de Pinterest adentro de un tablero; «Actualizar» suma sólo los pines nuevos

## 4 · Del tablero a producir
- [ ] 4.1 Elegir imágenes → moodboard de la marca (respeta las 24) o campaña
- [ ] 4.2 Aviso si alguna tiene derechos sin confirmar

## Cierre
- [ ] `npm run build` y `tsc` sin errores nuevos; captura de la pantalla
- [ ] Guía corta de qué probar en `docs/guias/`; contrato a `openspec/specs/tableros/`
