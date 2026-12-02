# Tareas

- [x] 1 (2026-12-02, rama `tope-por-persona`) Tabla `spend` y `users.spend_cap_usd` (migración `a7c3e19d5b42`)
- [x] 2 (2026-12-02) `POST /api/spend` y el aviso desde `costLedger.push` (vía `onSpend`, registrado en `api.ts`)
- [x] 3 (2026-12-02; probado en local: pasa bajo el tope, 402 sobre el tope, admin y rutas no pagas pasan) `SpendGuard`
- [x] 4 (2026-12-02) Accesos: campo de tope y gasto del mes por persona
- [ ] 5 (**en producción desde el 2026-12-02**, backup `~/backups/pre-tope-20261202-1311.sql.gz`, migración aplicada; falta la prueba) Deploy y prueba en producción con una persona del equipo con tope bajo
- [ ] 6 Que cada uno vea su gasto del mes en la barra
- [ ] 7 Modo «su propia clave» (Fal o kie por persona)
