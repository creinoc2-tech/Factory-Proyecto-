# Cambio 66: reconciliar el contrato del turno y la arquitectura con el driver del paso 4

Commit: `bbd2ac5c` — *docs: reconcile the turn contract and architecture with the step 4 driver*.

## Qué se hizo

Solo documentación en inglés (`docs/architecture.md` y `docs/turn-contract.md`). Se registran todas las **desviaciones aceptadas** del contrato que hizo el paso 4 (driver, MCP de reportes y unión de eventos), con su motivo, y se actualiza la arquitectura a cómo quedó realmente el driver: separado, con sus comandos y su estructura de archivos, y sin canal de deltas en vivo en la Fase 1.

## Cambios principales

### `docs/turn-contract.md` — Reconciliación de implementación

- Se llena la sección «Implementation reconciliation» con una tabla del **Paso 4**; cada fila dice el contrato original, lo construido y por qué. Puntos destacados:
  - bundles `driver.mjs` y `report-mcp.mjs` (en vez de `driver.js`/`report-mcp.js`), sin env `FACTORY_ROOT` (la raíz se deriva de la ruta);
  - `acp.ts` es JSON-RPC por líneas sobre stdio y `report-mcp` es un MCP de stdio escrito a mano, sin SDKs; esquemas de herramientas planos porque la API rechaza `oneOf` arriba;
  - `report.sock` se usa relativo al directorio del turno porque `sun_path` no aguanta rutas largas;
  - `tool.started` espera la primera entrada no vacía y los diffs de progreso pasan a `tool.finished` (medido con Claude);
  - `PATH_MAX = 300` para que la línea máxima quepa en `MAX_LINE_BYTES`;
  - `bad_event` en `LineProtocolError`, `now`/`mcp`/`replyTo`/`control.rejected`/`booting`/`optionId` nullable en `DriverInput`;
  - `agent.pid` guarda `{ pgid, uid }` y `reap` barre los procesos del usuario del agente (`strays`);
  - zombis (`Z`/`X`) cuentan como muertos; `StartResult` lleva `pid`; `FollowEnd` añade `gone` y `dropped`; `control_id` seguro para nombres;
  - variables de prueba/local (`FACTORY_WORKSPACE_ROOT`, `FACTORY_AGENT_COMMAND`, `FACTORY_AGENT_USER=`, `FACTORY_ACP_RECORD=1`) y `DEADLINE_CONTROL_ID`;
  - fixtures `claude-0.110.1-*.jsonl`;
  - `link(2)` en el sistema de archivos del sandbox: **resuelto** por la comprobación en vivo (dos `start` concurrentes → un `started`, un `running`, mismo pid).
- El resto de desviaciones de arquitectura queda anotado para los pasos siguientes (paso 5).

### `docs/architecture.md`

- §3 (`packages/`): `driver/` describe los dos bundles, `DriverHost`, y ya no existe `report-mcp/` aparte; `events/` describe especificaciones con stream, registro y códec.
- §5.2: el paso 4 del `runTurn` ahora es `driver start` + `driver follow --after seq --max-ms 600000` en segmentos de 10 minutos, y el párrafo explica que el driver corre separado, `follow` es un visor puro y el log es la fuente de verdad.
- §6: dos bundles subidos direccionados por contenido con `DriverHost.install`; la instantánea base lleva CLIs, Node y `runner`.
- §6.1: nueva estructura bajo `/opt/factory` (`driver/<sha12>/`, `turns/<turnId>/` con `owner.json`, `agent.pid`, `report.sock`, `control/<id>.json`, `driver.err`) y `/workspace/<name>`.
- §6.2: comandos ahora `start`, `run`, `follow`, `reap` (más `diff`, `tree`, `read`, `run --`, `bundle`).
- §7: no hay canal de deltas en vivo en la Fase 1; el driver agrupa en partes de ~1 s y cada línea es duradera.

## Traducción

Se actualizaron las traducciones vivas `docs/architecture.es.md` y `docs/turn-contract.es.md` para reflejar todos los cambios anteriores. Son archivos sin seguimiento, no se commitean.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **683 pasan, 83 omitidas, 8 fallan y 1 error**, los mismos de siempre en Windows (WSL, CRLF en `render.yaml`, rutas `/C:/...` de los tests del driver). Sin cambios en código.

## En simple

Se pusieron los papeles al día: la arquitectura y el contrato del turno ahora describen al driver tal como se construyó en el paso 4 (`start`/`run`/`follow`/`reap`, dos bundles subidos por turno, sin canal en vivo) y dejan anotado cada cambio respecto al plan original con su motivo.
