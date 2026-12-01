# Mesas de una campaña

Contrato y pasos: `openspec/changes/storyboard-y-mesas/`. Código: `backend/routers/mesas.py`,
`frontend/src/pages/CampaignWorkspacePage.tsx`, `frontend/src/pages/MesaPage.tsx`.

## Qué es

- **La campaña es el espacio de trabajo.** Se entra desde una campaña con «Mesas y storyboard»
  (`/dashboard/campaigns/<id>/mesas`): una página con tres grupos de tarjetas: Mesas, Storyboard (en negro) y
  Entregas al cliente.
- **Una mesa por tema, no por persona:** un elemento (casting, props, locación) o una escena. La ve todo el
  equipo; el cliente, nunca (ni las pantallas ni los archivos de `/static/mesas/`).
- **Va de pedido a pedido.** A la izquierda se genera (referencias, pedido, motor, medida, cuántas) o se sube.
  A la derecha quedan las tandas, la más nueva arriba: cada una con su pedido, quién, cómo (a mano, Claude o
  subida) y con qué motor. Ese encabezado es el registro de la mesa.
- **Sobre cada imagen:** ★ (elegida), «→ storyboard» (elige el cuadro), «referencia» (la usa para generar),
  ver grande y descargar.
- **Mandar al storyboard** pone la imagen en ese cuadro. La que estaba queda como «anterior» del cuadro; el cuadro
  conserva número, texto y comentarios y vuelve a «sin revisar». No sube la ronda de la entrega.

## Desde Claude (MCP `coevo-studio`)

- `ver_mesas(campana_id)` y `ver_mesas(campana_id, mesa)`: las mesas, o una entera con sus tandas.
- `crear_mesa(campana_id, nombre, tipo)`.
- `subir_a_mesa(mesa_id, archivos, pedido, motor)`: una tanda. El pedido dice qué se pidió y qué se decidió.
- `poner_en_cuadro(imagen_id, entrega_id, cuadro)`.

En el conector remoto (claude.ai) sólo está `ver_mesas`; las que escriben llegan con el paso 3 de `studio-en-claude`.

## Qué probar

1. Entrar a una campaña → «Mesas y storyboard» → «＋ Escena» → ponerle nombre.
2. En la mesa, «Subir imágenes como una tanda» con dos o tres fotos: aparece la tanda con tu nombre y «subida».
3. Marcar una con ★ y filtrar «★ Elegidas» y «Las mías».
4. Tocar «referencia» en una imagen: aparece a la izquierda. Escribir un pedido y **Generar** (gasta: el costo
   estimado está debajo del botón). La tanda nueva queda arriba, «a mano», con el motor.
5. Con un storyboard en la campaña (o sin campaña asignada): «→ storyboard» → elegir el cuadro → abrir el
   storyboard: el cuadro muestra la imagen nueva, «de la mesa X» y «1 anterior».

## Lo que falta

- Volver a una imagen anterior de un cuadro desde la pantalla (hoy se guarda, no se elige).
- Referencias directas de la marca (caras, productos) en el panel: hoy se suben a una mesa «Casting» y se usan de ahí.
- Motores con la clave en el servidor (Magnific, Higgsfield) y tope por persona.
- Lo generado en la mesa no se anota en el historial de generaciones de la marca.
