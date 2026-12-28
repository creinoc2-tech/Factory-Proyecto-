# Cambio 19: resultados en vivo de Render y ajustes a la arquitectura

Este commit es **solo de documentación**:

- Añade `docs/spikes/02-live-results.md` con los resultados de las pruebas reales en Render (spikes S1 a S5).
- Actualiza `docs/architecture.md` con lo que esas pruebas confirmaron.

No cambia código.

## Resultados de las pruebas en vivo

| Spike | Resultado |
|---|---|
| **S1** reenganche tras desconexión | **Confirmado.** Un comando sigue corriendo si el cliente `exec` se desconecta. Se puede reconectar por offset en bytes sin perder ni duplicar eventos (540/540 líneas en 3 cortes). Un `exec` huérfano mantiene despierto el sandbox; un proceso en segundo plano no (se congela y se reanuda en el siguiente `exec`). |
| **S2** snapshots | **Confirmado.** Capturar ~381 MB tarda ~8 s; restaurar hasta el primer comando ~1,4 s. Una restauración puede sobrescribir la política de red y las variables de entorno. |
| **S3** Claude Code por ACP | **Confirmado.** Los reportes de etapa vía MCP, el steering (cancelar + nuevo prompt), la reanudación con `session/load` y el costo en USD funcionan dentro de la allow-list. Solo necesita `api.anthropic.com` en runtime. |
| **S4** Workflows + Bun | **Bloqueado.** La API de Render da 404 porque la cuenta de Render todavía no tiene acceso al repo. |
| **S5** WebSocket con allow-list | **Confirmado.** `wss://` pasa cuando el host está listado y falla cuando no; `ws://` y `http://` planos están bloqueados. |

## Correcciones a la arquitectura

- **`exec`:** el comando sigue vivo al desconectar y mantiene el sandbox despierto; los procesos en segundo plano no (se congelan al suspender y continúan al reanudar).
- **Driver:** la vivacidad se lee de `driver.pid` (nunca `pgrep -f`, que coincide con su propio shell); los eventos son JSON con ASCII escapado, así offset en bytes = offset en caracteres.
- **Costos:** en Claude, `cost.amount` es acumulado por sesión (sobrevive a `session/load`), así que el driver guarda el último valor y usa la diferencia; los tokens de un turno cancelado salen de `_meta.quota.model_usage`.
- **Claude Code:** el modo por defecto es `auto`; bajo root `bypassPermissions` requiere `IS_SANDBOX=1` y luego `set_mode` tras `session/new`. La reproducción de `session/load` se ignora hasta la respuesta del load.
- **Egress:** Claude solo necesita `api.anthropic.com` en runtime; el builder añade `registry.npmjs.org` y hosts de GitHub.
- **Terminal (opción B):** confirmado que `wss://` funciona a través de la allow-list.
- **Spikes:** R1 (lado sandbox), R2, R3 (Claude) y R8 (Claude) confirmados; R5 y R6 bloqueados por el acceso al repo; R4 pendiente.

## Traducción y documentación en español

- Actualizado `docs/architecture.es.md` con los cambios de este commit.
- Traducido el nuevo spike a `docs/spikes/02-live-results.es.md`.

## En simple

Se documentaron pruebas reales en Render: reconectar a un turno largo, restaurar snapshots, usar Claude Code dentro del sandbox, y WebSocket con `wss`. Casi todo quedó confirmado; lo de Workflows/Bun quedó bloqueado porque Render aún no tiene acceso al repositorio.
