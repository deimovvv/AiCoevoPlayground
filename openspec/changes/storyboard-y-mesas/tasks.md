# Tareas — storyboard-y-mesas

## 1 · Storyboard en Entregas
- [x] 1.1 (2026-11-28, rama `storyboard-en-entregas`) `Delivery.kind = "storyboard"`; cada item suma `frame` (número), `clip`, `time` y `caption`, y su estado (`approved`, o `rejected` para pide cambio). Sin migración: `items` es JSONB
- [x] 1.2 (2026-11-28; quedó `POST /api/deliveries/{id}/items/{item_id}/state` `{state: ok | cambio | null}`; un cliente sin permiso de aprobar no puede poner «ok») API: aprobar o pedir cambio de un cuadro (`PATCH /api/deliveries/{id}/items/{item_id}`), con los mismos permisos que comentar
- [x] 1.3 (2026-11-28; las etapas de arriba quedan para después; la charla del cuadro es la lámina grande que ya existía) Vista de storyboard en `DeliveriesPage` como componente aparte (`components/workspace/StoryboardView.tsx`): etapas arriba, cuadros por clip, estado, charla del cuadro a la derecha (`DeliveryComment.item_id`)
- [ ] 1.4 (hecho: ver grande, descargar un cuadro y guías 9:16 y 4:5; falta «Descargar todo» antes de aprobar) Ver grande (flechas, tira, Esc), descargar un cuadro, «Descargar todo» (reusar `deliveries/aprobadas`) y guías 9:16 y 4:5
- [x] 1.5 (2026-11-28; el mismo componente, en modo cliente) Vista del cliente: los mismos cuadros, sin mesas ni variantes; puede aprobar y comentar por cuadro
- [x] 1.6 (2026-11-28) MCP: `subir_entrega` acepta `tipo: "storyboard"` con `cuadros: [{numero, clip, tiempo, texto}]`; `ver_entrega` devuelve el estado y los comentarios de cada cuadro
- [ ] 1.7 (2026-11-28, local: subido el de Koxis por la API, estados, comentario y reemplazo del #6 andan; falta la vista del cliente; **en producción desde el 2026-11-28**, backup `~/backups/pre-storyboard-20261128-1627.sql.gz`: falta la prueba con una entrega real) Prueba: subir el storyboard del video con modelo de Koxis (9 cuadros) y aprobar y comentar desde la vista del cliente
- [x] 1.8 (2026-12-01, rama `nuevo-storyboard`; probado en local creando uno de 3 cuadros) Crear un storyboard desde la pantalla: botón «Nuevo storyboard» en la campaña (`components/workspace/NuevoStoryboardPanel.tsx`, `createStoryboard` en `api.ts`): subir los cuadros, ordenarlos y ponerles escena, tiempo y qué pasa. Nace interno. Antes sólo se podía por MCP y la pantalla decía «se sube desde Entregas», que no era cierto

## 2 · Reemplazar un cuadro y sus variantes
- [x] 2.1 (2026-11-30, rama `mesas`; al mandar desde una mesa. `item.variants` y `item.from`) `item.variants: [{url, source, author, at, mesaItemId?}]`: al reemplazar, la imagen en uso pasa a variantes y no sube la ronda de toda la entrega
- [ ] 2.2 Panel «Reemplazar» al costado: primero lo marcado para el cuadro, después las ★ de las mesas, después todo (con buscador); subir archivo; otras entregas
- [ ] 2.3 «Variantes del #N» en la charla del cuadro: un clic cambia la que está en uso
- [x] 2.4 (2026-11-30) MCP: `poner_en_cuadro(entrega, numero, url | imagen_de_mesa)`

## 3 · Mesas
- [x] 3.1 (2026-11-30; migración `ff28c0b97bb1`) Tablas `mesas` (id, brand_id, campaign_id, nombre, tipo: elemento · escena, cuadros, created_at; **sin dueño**: la persona va en cada imagen) y `mesa_tandas` (id, mesa_id, pedido, author, via: claude · mano · subida, motor, created_at) y `mesa_items` (id, tanda_id, url, star, generation_id): modelo + alembic
- [x] 3.2 (2026-11-30; sin lista a la izquierda) Portada de la campaña con tarjetas (Mesas · Storyboards · Entregas) y la lista a la izquierda
- [x] 3.3 (2026-11-30) Pantalla de la mesa: generar a la izquierda, tandas a la derecha (la más nueva arriba, con su pedido), ★, «→ storyboard» (elige el cuadro), ver grande, descargar; filtros Todas · ★ · Las mías
- [x] 3.4 (2026-11-30; «de la mesa X» en el cuadro) «Ir a la mesa donde se generó» desde el storyboard (`/mesa/{id}#c5`)
- [x] 3.5 (2026-11-30; más `crear_mesa`; `ver_mesas` también en el remoto) MCP: `ver_mesas(campana)`, `subir_a_mesa(mesa, archivos, pedido)`
- [ ] 3.6 (local, 2026-11-30: API, las cuatro tools y las dos pantallas andan con la campaña de prueba de Koxis; falta en producción y con dos personas) Prueba: Gonzalo y alguien más trabajan dos mesas de la misma campaña desde Claude Code; las imágenes caen en su cuadro

## 4 · «Con Claude» y recetas
- [ ] 4.1 (cambió el 30/11: sin panel de chat) el pedido de cada tanda es el registro, venga de Claude o de una persona
- [ ] 4.2 Recetas: botones que copian el pedido para pegarlo en tu Claude (lista en la mesa; cada una apunta a una skill)
- [x] 4.3 (2026-11-30; la mesa genera con las funciones del Lab, sin abrir el Lab. **Generar no se probó**: gasta) «A mano»: `ManualLabV2` abierto con marca, campaña y mesa; lo que genera cae en la mesa
- [ ] 4.5 Motores con la clave en el servidor (Magnific, Higgsfield): verificar cómo cobra cada API, sumar el motor y un tope por persona
- [x] 4.4 (2026-11-30; `docs/guias/mesas.md`) Docs: `docs/guias/` (cómo se trabaja una campaña con mesas) y la guía de prueba para Gonzalo
