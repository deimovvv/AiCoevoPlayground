# Arrancar con el link (propuesto 2026-12-23)

> Gonzalo, 2026-12-23, comparando con NORA («sólo con el link de tu marca»): ¿qué aplicamos para atender más clientes
> con menos horas? Primero, esto. Después vienen las recetas fijas por rubro y medir horas por cliente.

## Por qué

NORA atiende a 11 clientes con 3 personas. Una de las razones es que arranca con un solo dato, el link, y eso
además se vende fácil. Nuestro onboarding tiene once pasos (`docs/negocio/onboarding-cliente.md`) y la carga de la
marca la hacemos a mano. La regla ya existe, «nosotros proponemos, el cliente corrige»: falta que sea un solo paso.

## Qué cambia

**El cliente nos pasa su Instagram o su web y en un día tiene su marca armada en Studio para corregir.**

1. **Un dato de entrada:** link de Instagram, de la web, o los dos.
2. **Claude lee y propone la ficha**, campo por campo, con de dónde salió y qué tan seguro está: quién es en una
   frase, colores, tipografías, logo, voz, productos o servicios, siempre y nunca. Lo dudoso queda como pregunta,
   no como hecho (la regla de «Cómo validamos al cargar una marca»).
3. **Gonzalo dice sí, no o cambiá esto.** Nada se carga antes.
4. **Se carga en Studio** (`PATCH /api/brands/{id}`; falta una herramienta MCP `guardar_marca`, porque `guardar_ficha` es
   la ficha de una pieza, no de la marca) y el cliente la ve en «Perfil» para corregir.
5. **Primera tanda de tres piezas para corregir**, en Entregas, con los formatos de su rubro. Esto cuesta
   generación: se avisa el costo antes y se hace sólo con el arranque pagado (regla del 2026-11-01: sin pilotos gratis).

Reemplaza los pasos 8 y 9 del onboarding por uno, y el 10 arranca con piezas ya hechas.

## Cómo se hace

**Nace como skill** (`onboarding-marca`, ya prevista en M.3), no como pantalla: lee, propone en el chat y carga por
MCP. Si se usa dos veces bien, se suma a Studio un «+ Marca desde un link».

Lo que ya existe: la lectura de Instagram (ScrapeCreators, hoy **sin créditos**; Apify en `brand-integrations`), la
auditoría (`/auditoria`), `subir_entrega` por MCP y el botón «🪄 Extraer todo» de Marca (arma la ficha con Gemini, pero
sólo desde texto pegado: no abre links, y guarda sin pedir el sí).

## Qué no cambia

- La charla de 30 minutos y la puerta (Studio o Consultoría) siguen.
- Nunca una sesión de Instagram del cliente: sólo lo público, capturas o su exportación.
- No reemplaza la auditoría paga: es la lectura para producir, no el diagnóstico.

## Cómo sabemos que sirve

Con la próxima marca que entre: del link a la ficha aprobada en un día, y menos de una hora nuestra.

## Primer caso

La próxima marca que entre a Studio (o rehacer una ya cargada, para comparar contra lo que se cargó a mano).
