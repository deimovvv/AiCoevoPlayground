## ADDED Requirements

### Requirement: Métricas de la marca que se actualizan solas
Una marca conectada a Meta SHALL mostrar en el dashboard sus métricas orgánicas y de anuncios,
sincronizadas a diario sin acción del operador.

#### Scenario: Marca nueva
- **WHEN** el operador conecta el Instagram y la cuenta de anuncios de una marca
- **THEN** al día siguiente el dashboard SHALL mostrar sus métricas reales
- **AND** SHALL seguir actualizándose cada día

### Requirement: Publicaciones programadas a la vista
Lo programado en Postiz para una marca SHALL verse en el dashboard con su estado y, una vez
publicado, con sus métricas.

### Requirement: Nada se publica sin confirmar
Mover o distribuir piezas en la vista semana/mes SHALL armar una propuesta; sólo una propuesta
confirmada por una persona SHALL programar publicaciones en Postiz.

#### Scenario: Semana armada
- **WHEN** Operación arrastra tres piezas aprobadas a la semana
- **THEN** Studio SHALL mostrar la propuesta sin tocar Postiz
- **AND** al confirmarla SHALL programar las tres y pasarlas a «en Postiz»

### Requirement: La pieza vuelve a la estrategia
Cada pieza SHALL llevar el ángulo de la estrategia de la marca al que responde, y el reporte del mes
SHALL mostrar las métricas sumadas por ángulo.

### Requirement: Feedback por audio
La marca y el equipo SHALL poder dejar una nota de voz sobre una pieza o una placa; Studio SHALL
guardarla con su transcripción como comentario de esa ronda.

### Requirement: Cada anuncio se sabe de qué pieza es
Un anuncio SHALL salir de una entrega aprobada y llevar un código único en la marca, que va también en el nombre del
anuncio en Meta. Studio SHALL mostrar sus números en Pauta y en la entrega, sólo al equipo.

#### Scenario: Claude actualiza los números
- **WHEN** Claude carga dos veces el mismo código en una prueba
- **THEN** Studio SHALL actualizar ese anuncio, sin duplicarlo ni borrar lo que no se mandó

### Requirement: La pauta se juzga por llamadas y con datos completos
Una prueba SHALL tener presupuesto, días y meta de llamadas, y Studio SHALL decir en qué está según ese plan. Un dato
que falta SHALL verse como faltante, nunca como cero, y sin él no SHALL calcularse un costo total.

#### Scenario: Terminaron los días y falta anotar llamadas
- **WHEN** pasaron los días de la prueba, no se llegó a la meta y a un anuncio que gastó le faltan las llamadas
- **THEN** Studio SHALL pedir que se anoten, sin recomendar frenar ni cambiar

### Requirement: Studio no toca los anuncios
Crear, prender, pausar o cambiar anuncios en Meta SHALL hacerlo una persona.

### Requirement: La pauta de todas las marcas se ve junta
Studio SHALL mostrar al equipo las pruebas abiertas de todas las marcas, primero las que piden una decisión, y SHALL
decir que se paga en Meta con la cuenta de cada marca. Un cliente no accede.

#### Scenario: Una prueba terminó sus días
- **WHEN** una marca llega al final de los días de su prueba
- **THEN** aparece arriba, en «Para decidir», con lo que corresponde según su plan

### Requirement: Las láminas de una entrega se ven livianas
Studio SHALL mostrar una copia liviana de cada imagen, reservando su lugar antes de que cargue, y SHALL descargar siempre
el original. En el celular todas las láminas SHALL estar a la vista y se pasa de una a otra deslizando.

#### Scenario: Una entrega pesada en el celular
- **WHEN** alguien abre en el celular una entrega con muchas láminas
- **THEN** se cargan las copias de las que están a la vista, y no los originales
