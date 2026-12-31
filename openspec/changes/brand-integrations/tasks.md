## 0. Antes de construir

- [x] 0.1 API de Postiz: métricas por canal y por publicación, grupos de clientes, links de invitación, MCP (2026-10-09).
- [ ] 0.2 Verificar permisos de Meta (Instagram Graph API, Marketing API) y si hace falta revisión de app.
- [ ] 0.3 Decidir dónde viven credenciales, tareas programadas y métricas (base de datos).

## 1. Métricas vía Postiz

- [ ] 1.1 Asociar cada marca de Coevo a su grupo de clientes en Postiz (API key en .env).
- [ ] 1.2 Sincronización diaria: métricas por canal y por publicación, guardadas en la base (infra-v1).
- [~] 1.3 Datos reales en lugar de la pantalla de muestra (`PerformancePage`, borrada el 2026-12-29). Anuncios: hecho en §6. Falta lo orgánico y reporte mensual en el portal del cliente.
- [ ] 1.4 (Después, opcional) Meta Ads con la Marketing API propia. Mientras tanto, §6: los números los trae Claude con el conector de Meta.

## 2. Postiz

- [ ] 2.1 Conectar Postiz por marca.
- [ ] 2.2 Programar una pieza aprobada; ver su estado en el dashboard.
- [ ] 2.3 Cruzar cada publicación con sus métricas de Meta.

## 3. Estados y planificación (2026-10-31)

- [x] 3.1 Estados de pieza en Entregas: en desarrollo, por revisar, lista, en Postiz, publicada, pausada, descartada. Hecho (2026-10-31): la fase (`phase`, sale de visibilidad + estado + `publish_state`), pausar/descartar (`POST /api/deliveries/{id}/plan`), la fase a la vista en la entrega. Tablero por fases en `/dashboard/entregas/plan` (2026-10-31).
- [x] 3.2 Cada entrega lleva su ángulo (de `strategy.angles`); el MCP `subir_entrega` lo acepta y `planificar_entrega` lo cambia (2026-10-31). En la entrega se elige de la lista de ángulos de la estrategia.
- [x] 3.3 Vista semana y mes por marca, con el ángulo del mes según `strategy.calendar` y cuántas piezas lleva cada ángulo (2026-10-31, `pages/PlanPage.tsx`).
- [x] 3.4 Arrastrar a un día (lo no aprobado queda punteado, tentativo), elegir hora y **redes** (Instagram, TikTok, LinkedIn, YouTube, Facebook, X, Threads) en el Plan o en la entrega, y «Distribuir»: lo aprobado sin fecha a los días hábiles libres, primero lo del ángulo del mes (2026-10-31).
- [~] 3.5 Confirmar la propuesta → recién ahí se programa en Postiz (2.2). **Interfaz hecha (2026-10-31):** «Confirmar la semana / el mes» en el Plan, con el resumen (qué sale, cuándo, dónde, y qué no está listo: sin aprobar, sin red, sin ángulo) y `POST /api/brands/{id}/plan/confirm`. **Pendiente:** sin `POSTIZ_API_KEY` responde `pending: "postiz"` y no cambia nada; falta mandar los posts (2.1–2.2).
- [x] 3.6 El cliente ve el calendario **sin editar** (sólo plan mensual): `/cliente/calendario`, por semana, con tapa, ángulo y redes; «Ya salió» abajo (2026-10-31, `pages/ClienteCalendarioPage.tsx`).

## 4. Retroalimentación

- [x] 4.1 Nota de voz en una pieza o placa (equipo y cliente): audio guardado + transcripción como comentario (2026-10-31, `POST …/comments/audio`, Gemini de Coevo; si falla, queda el audio).
- [x] 4.2 (2026-10-31, segunda parte) Los comentarios **escritos** también se clasifican solos al guardarse (en segundo plano, Gemini de Coevo con respaldo). Tipo de cada comentario (texto, color, encuadre, tono, dato, imagen, otro): la nota de voz llega clasificada; MCP `clasificar_comentario`. «Aplicado» = resuelto (2026-10-31).
- [x] 4.3 Lo corregido 3 veces en una marca → propuesta de regla aprendida (la aprueba el equipo; va a la ficha, `ver_marca` → `reglas_aprendidas`). Hecho (2026-10-31): Plan → Aprendizaje (correcciones por tipo, candidatos con ejemplos, «Hacer regla», reglas de la marca) y `GET /api/brands/{id}/aprendizaje`.
- [~] 4.4 Métricas a 7 días por publicación, sumadas por ángulo en el reporte del mes. Hecho: por ángulo, piezas, «a la primera» y vueltas promedio. **Pendiente (Postiz):** alcance, guardados y compartidos (la columna ya está, con «—»).

## 5. Pendiente — cuando esté Postiz (2026-10-31, Gonzalo: «después vemos lo de las skills, la cuenta y la API»)

- [ ] 5.1 Cuenta de Postiz (nube) con la marca Coevo y sus redes conectadas; `POSTIZ_API_KEY` en `backend/.env` del servidor (la guarda Gonzalo).
- [ ] 5.2 `confirm_plan`: subir láminas (`POST /upload`) y crear los posts (`POST /posts`, schedule) por red; guardar el id de Postiz y pasar a `en_postiz`.
- [ ] 5.3 Sincronizar: lo publicado → `publicada` + `published_at`; métricas a 7 días → columna «Alcance» de Aprendizaje y reporte del mes.
- [~] 5.4 Skills: **hecho en las instrucciones (2026-10-31):** paso 0 en `coevo-skills/SISTEMA.md`; `carrusel` elige el ángulo según el tipo de trabajo, chequea `reglas_aprendidas` antes de mostrar y sube con `angulo`; `ficha-ecommerce` usa la temporada como ángulo. **Falta:** probarlo en el próximo carrusel real (Mi Saluteca ronda 2). Pedido original: `carrusel` (y las demás) eligen el ángulo antes del guion (`ver_marca` → estrategia), suben con `angulo`, respetan `reglas_aprendidas` y clasifican los comentarios escritos que leen.

## 6. Pauta: del anuncio a la llamada (2026-12-29)

Pedido: Gonzalo, «vamos a empezar a pautar ahora». El plan que muestra sale de la estrategia del showroom que pasó
Keyla ese día (presupuesto por día, 28 días, corte por llamadas), todavía sin aprobar. Studio no trae ese plan cargado.

- [x] 6.1 Una **prueba** (`ad_tests`): USD por día, días, meta de llamadas, inicio, señales de Meta y la decisión que la cierra. Un **anuncio** (`ads`): código, entrega aprobada, estado y números acumulados. `routers/pauta.py`, migración `7bc7a18e6ea8`.
- [x] 6.2 Pantalla **Reportes → Pauta** (`pages/PautaPage.tsx`): en qué está y qué corresponde · para hacer · del gasto a la llamada · pieza por pieza · lo que dice Meta. Sin dato es una raya, nunca cero; si a una pieza le falta un dato, no se calcula el costo total.
- [x] 6.3 En la entrega aprobada: «Pautar»; ya pautada, su estado, gasto y llamadas.
- [x] 6.4 MCP, sólo equipo: `ver_pauta`, `guardar_prueba_pauta`, `cargar_anuncio` (repetir el código actualiza, no duplica).
- [x] 6.8 **Todas las marcas** (`/dashboard/pauta/marcas`, `GET /api/pauta`): arriba lo que pide una decisión, abajo una fila por prueba abierta. Cada prueba guarda el número de cuenta de Meta que paga (sólo para el link) y la pantalla dice que se paga ahí.
- [ ] 6.5 Primera prueba real: crear la prueba con el presupuesto aprobado, cargar los anuncios en Meta con el nombre que copia Studio y actualizar desde Claude.
- [ ] 6.6 Lista de consultas (fecha, código, empresa, proyecto, etapa, cómo terminó), para que «califican» y «llamadas» salgan de ahí.
- [ ] 6.7 Actualizar solo, todos los días.
