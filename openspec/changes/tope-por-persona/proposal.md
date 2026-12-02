# Tope de gasto por persona

**Pedido (Gonzalo, 2026-12-01):** que cada persona del equipo tenga un tope de lo que genera por mes, y que él
(y quien él marque) no tenga tope. Hoy el costo se guarda por marca y no se sabe quién generó.

## Qué cambia

- **Se registra quién generó.** Cada operación paga que sale de la pantalla (imagen, video, voz) se anota con el
  mail de quien está logueado: tabla `spend`. El aviso sale de `frontend/src/lib/costLedger.ts` (`push`, el único
  lugar por donde pasan todas) y llega por `POST /api/spend`.
- **Tope del mes por persona.** `users.spend_cap_usd` (vacío = sin tope). Se carga en Accesos. Un admin nunca se bloquea.
- **Bloqueo en el servidor.** `SpendGuard` (`backend/services/spend.py`) responde 402 a los pedidos de generación
  (lista `PAID_PREFIXES`) de quien llegó a su tope, con un mensaje que dice cuánto lleva y a quién pedirle.
- **Accesos muestra el gasto del mes** de cada persona al lado de su rol.

## Límites, dichos

- El número es el **estimado** de `pricing.ts`, no la factura del proveedor. Sirve para ordenar el gasto del equipo,
  no como control contra alguien que quiera saltearlo.
- Lo que se genera por fuera de la pantalla (el MCP local con la llave de servicio, los scripts) no se le cuenta a nadie.
- Los LLM de texto (Gemini) no se cuentan: no pasan por `costLedger`.

## Después

- Modo 3, «su propia clave»: la persona carga su clave de Fal o kie y lo que genera se cobra en su cuenta.
- Mostrarle a cada uno su gasto del mes en la barra (`/api/me` ya lo devuelve en `spend`).
- Gasto por persona y por marca en Reportes.
