# Panel a la izquierda, cerebro de marca y estrategia del mes (2027-01-01)

> Gonzalo, sobre una maqueta: le gustó el panel de la izquierda, «cómo se ve el cerebro de la marca» y poder pasarle
> contexto. «Recordá que la app ya se está usando con clientes.» «¿Y puede ser variable?»

## Por qué
- Cuesta entender qué es Studio: las secciones no cuentan el recorrido (pensar → hacer → medir).
- Lo que una marca es vive en un texto largo que nadie lee ni corrige, y no dice qué está aprobado.
- El plan del mes no tiene lugar: el Calendario sólo acepta entregas (avisos del 31/12 en `ESTADO.md`).

## Qué cambia
1. **Panel a la izquierda**, en lugar de la barra de arriba. Sólo para el equipo y sólo en las marcas de
   `frontend/src/lib/panel.ts` (hoy, Coevo). Las demás marcas y la vista del cliente quedan igual.
2. **Cerebro de la marca:** partes con una frase y sus secciones. Hay siete de base, iguales para todas, y cada marca
   **suma, renombra, ordena u oculta** las suyas. Cada parte se aprueba; cada guardado deja versión y se puede volver.
3. **Pasarle contexto:** texto, nota de voz o link. Studio propone en qué parte va cada cosa y una persona dice
   «Guardar» o «No». Los archivos siguen entrando por la Bandeja.
4. **Estrategia:** los pilares (`strategy.angles`, los mismos de hoy), los temas por semana y las ideas del mes en texto,
   sin archivo. Una idea se engancha a su entrega y desde ahí muestra el estado real de la pieza.

## Decisiones
- **Tablas nuevas** (`brand_parts`, `brand_part_versions`, `brand_contexts`, `brand_months`, `brand_ideas`). No se toca `brands.json`,
  salvo los pilares, que ya viven ahí. Volver atrás es sacar la marca de la lista.
- Si la marca no tiene cerebro guardado, se muestra uno **propuesto** con lo que ya hay en su ficha. Se guarda con la
  primera edición.
- «Lo que aprendimos» no se edita acá: muestra `learnedRules`.
- Guardar una parte aprobada la vuelve a «por aprobar».
- El cliente no tiene acceso (`services/roles.py`: estas rutas no están en su lista).

## Qué no cambia
Links, Entregas, `/cliente`, y lo que leen las herramientas de Crear (`brandContext`, `dna`, `designSystem`).

## Riesgo abierto
Mientras las herramientas de Crear lean la ficha vieja, hay dos textos de la marca. Claude ya recibe el cerebro por
`ver_marca`. Falta pasar Crear (tarea 5.1) antes de sumar más marcas.
