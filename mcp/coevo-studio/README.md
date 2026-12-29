# MCP `coevo-studio`

El puente entre el taller (Claude Code + las skills de `coevo-skills`) y Coevo Studio: Claude lee la
memoria de cada marca y escribe en Studio sin pasar por el login con PIN.
Por qué existe: `openspec/changes/studio-v2/design.md` §8.

## Herramientas

| Herramienta | Qué hace |
|---|---|
| `listar_marcas` | marcas y qué tiene cargado cada una |
| `ver_marca` | la marca en bloques: quién es · identidad gráfica · dirección de foto y video · caras · catálogo |
| `bajar_archivo` | baja un avatar, prenda, moodboard o fondo a una carpeta local |
| `ver_poses` | poses curadas de Coevo (maniquí gris) |
| `ver_notas_cliente` / `marcar_nota_resuelta` | lo que pidió el cliente en el portal |
| `ver_generaciones` | últimas corridas de tools de la marca, con costo |
| `proyectos_video` / `ver_proyecto_video` / `guardar_proyecto_video` | timelines guardados en Studio (con versión: 409 si cambió) |
| `ver_entregas` / `ver_entrega` | entregas de la marca y sus comentarios (lámina + punto + ronda) |
| `subir_entrega` / `nueva_ronda` / `resolver_comentario` | subir una pieza a Entregas, subir la versión corregida, cerrar comentarios |
| `pedir_subida` | sólo en el remoto (`/mcp`): link de 30 min para subir archivos de tu compu con curl; devuelve `subida:…` para pasar a `subir_entrega` / `nueva_ronda` / `subir_a_mesa` |
| `ver_pauta` / `guardar_prueba_pauta` / `cargar_anuncio` | sólo equipo: las pruebas de pauta, su plan y los números de cada anuncio (los lee Claude con el conector de Meta; en Meta no cambia nada) |
| `registrar_costo` | anotar en Studio lo que costó una generación hecha desde una skill (suma al gasto del mes de la marca, aparece como «Claude (skill)») |

El circuito completo, explicado: [docs/guias/como-funciona-studio-online.md](../../docs/guias/como-funciona-studio-online.md).

En el remoto (`https://app.coevoagency.com/mcp`, cada uno con su login): leer, todos; escribir, sólo equipo; `bajar_archivo`, sólo en el local.

## Instalación (una vez por máquina)

```bash
cd mcp/coevo-studio && npm install
claude mcp add --scope user coevo-studio -- node --use-system-ca "$PWD/server.mjs"
npm run check        # prueba la conexión
```
`--use-system-ca`: Node usa los certificados del sistema. Sin eso, en una Mac con un filtro de red que abre las conexiones (ej. Netskope en una compu de Monks) falla con `SELF_SIGNED_CERT_IN_CHAIN` y todas las herramientas devuelven «fetch failed».


- **Llave:** token de servicio de Cloudflare Access en `~/.coevo-studio-token` (`chmod 600`):
  `CF_ACCESS_CLIENT_ID=…` y `CF_ACCESS_CLIENT_SECRET=…`. En Cloudflare: app "Coevo Studio" →
  policy "Claude" (Service Auth, token `claude-local`). Nunca en el repo ni en el chat.
- **Contra el Studio local:** `COEVO_STUDIO_URL=http://127.0.0.1:8000` (no usa llave).
