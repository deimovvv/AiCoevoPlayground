# Spec delta — tableros

## ADDED Requirements

### Requirement: La marca muestra lo que tiene
La pantalla de Marca SHALL mostrar en el centro, en este orden: Para hacer (si hay algo), Documentos, Tableros,
Campañas y Entregas. Un bloque sin contenido SHALL reducirse a una línea con su acción.

#### Scenario: Marca sin campañas, con documentos
- **WHEN** se abre ALGÜNA, que tiene cinco links y ninguna campaña
- **THEN** el centro muestra los cinco documentos con su fecha, y Campañas es una sola línea con «+ Nueva campaña»

### Requirement: Tableros por marca
Una marca SHALL poder tener varios tableros, sin necesidad de una campaña y sin el tope del moodboard.

#### Scenario: Cargar sin campaña
- **WHEN** alguien del equipo crea «Mesa y fuego» en una marca sin campañas y sube 40 imágenes
- **THEN** las 40 quedan en el tablero y el moodboard de la marca no cambia

### Requirement: Cada tablero es de una persona
Un tablero SHALL verse sólo por quien lo creó, por quienes se lo compartan y por el admin.

#### Scenario: Tablero no compartido
- **WHEN** una persona del equipo abre una marca que tiene un tablero privado de otra persona
- **THEN** no lo ve en la pantalla y la API no lo devuelve

#### Scenario: Admin
- **WHEN** el admin abre la misma marca
- **THEN** ve el tablero

### Requirement: De dónde viene cada imagen
Cada imagen SHALL poder guardar qué es, fuente, link, licencia y por qué se guardó, y SHALL registrar quién la sumó
y cuándo. Sin licencia cargada, SHALL mostrarse «derechos sin confirmar».

#### Scenario: Imagen sin licencia
- **WHEN** se sube una imagen sin decir su licencia
- **THEN** se guarda igual y se muestra «derechos sin confirmar»

### Requirement: Un tablero compartido entre marcas es uno solo
Un tablero SHALL poder verse en otras marcas sin copiarse.

#### Scenario: Sumar a un tablero compartido
- **WHEN** se suma una imagen a «Láminas de algas», de ALGÜNA y compartido con Fermenting
- **THEN** aparece en las dos marcas

### Requirement: Del tablero a producir
Las imágenes elegidas de un tablero SHALL poder mandarse al moodboard de la marca o a una campaña, y SHALL avisarse
antes si alguna tiene derechos sin confirmar.

#### Scenario: Moodboard lleno
- **WHEN** se mandan 5 imágenes a un moodboard que tiene 22
- **THEN** no se manda ninguna y se dice que hay lugar para 2

### Requirement: Sólo el equipo
Un usuario con rol cliente SHALL NOT ver tableros ni sus imágenes.

#### Scenario: Cliente
- **WHEN** un cliente abre su marca o pide los tableros por la API
- **THEN** no los ve en la pantalla y la API responde 403
