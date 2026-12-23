# Onboarding — delta de arrancar-con-el-link

## ADDED Requirements

### Requirement: Una marca arranca con un link
Con el link de Instagram o de la web de una marca, Claude SHALL proponer su ficha completa sin pedirle nada más al cliente.

#### Scenario: Marca con Instagram público
- **WHEN** Gonzalo pasa el link de Instagram de una marca nueva
- **THEN** Claude devuelve la ficha propuesta campo por campo, con la fuente y qué tan seguro está de cada dato

### Requirement: Nada se carga sin el sí
La ficha propuesta MUST NOT cargarse en Studio antes de que Gonzalo la apruebe; lo dudoso queda como pregunta para el cliente.

#### Scenario: Dato dudoso
- **WHEN** Claude no está seguro de la tipografía
- **THEN** la tipografía no se carga y aparece en la lista de preguntas para el cliente

### Requirement: Primera tanda para corregir
Con la ficha aprobada y el arranque pagado, se SHALL producir tres piezas con los formatos del rubro y subirlas a Entregas, avisando el costo antes.

#### Scenario: Sin arranque pagado
- **WHEN** la marca no pagó el arranque
- **THEN** no se generan piezas
