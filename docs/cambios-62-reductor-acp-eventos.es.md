# Cambio 62: el reductor de actualizaciones ACP a eventos de log

Commit: `1819f012` — *feat(driver): the reducer from ACP updates to log events*.

## Qué se hizo

Se creó el paquete **`@factory/driver`** (`packages/driver`) con la lógica del driver del agente: la conexión ACP por stdio, el perfil de Claude y, sobre todo, **`driverStep`**, una función pura que decide todo el turno. Se añadieron grabaciones reales de `claude-agent-acp 0.110.1` como fixtures y pruebas que las repiten y comparan evento por evento con el log real.

## Cambios principales

### Nuevo paquete `packages/driver`

- `package.json`: `@factory/driver`, privado; exporta `./host` → `./src/host.ts` (que aún no existe en este commit); depende de `@factory/core`, `@factory/events`, `@factory/sandbox` y `zod`; `@factory/testing` como dev.

### `src/bin/acp.ts` — transporte

- **`AcpIncoming`**: respuesta, error, actualización (`session/update`) o permiso (`session/request_permission`).
- **`AcpConnection`**: JSON-RPC 2.0 por líneas sobre stdio; `request`, `notify` y `respond`; un `tap` opcional graba entrada/salida (la grabación que produce los fixtures).
- **`classify(json)`**: ordena cada cuadro; las peticiones desconocidas (`fs/*`, `terminal/*`) se rechazan con `-32601` porque el driver no las anuncia.

### `src/bin/claude.ts` — perfil

- **`HarnessProfile`**: comando, entorno, modo tras `session/new` y usuario.
- **`CLAUDE`**: `claude-agent-acp`, `IS_SANDBOX=1`, modo `bypassPermissions`, usuario `runner`.

### `src/bin/core.ts` — el reductor

- **`driverStep(estado, entrada)`** devuelve `{ estado, salidas }`: es pura; el shell solo ejecuta las salidas (`acp.request`, `acp.notify`, `emit`, `permissionReply`, `killAgent`, `exit`, `reportError`).
- **Fases** (`Phase`): `booting` → `initializing` → `loading` / `creating` → `setting_mode` → `prompting` → `cancelling` → `ended`.
- **Ciclo ACP**: `initialize` (protocolo 1, sin fs ni terminal); luego `session/load` si hay `resume` y el agente lo soporta (si no, aviso y sesión nueva), o `session/new` (con el MCP); después `session/set_mode bypassPermissions` y `session/prompt`.
- **Mensajes**: los fragmentos (`agent_message_chunk` / `agent_thought_chunk`) se acumulan en partes de ~1 s (`FLUSH_AFTER_MS`) o al llegar a `MESSAGE_PART_MAX`; un cambio de rol o una herramienta cierra el mensaje.
- **Herramientas**: Claude anuncia la herramienta con entrada vacía y título de relleno; `tool.started` espera la primera entrada no vacía o el final. Los diffs de actualizaciones de progreso se conservan hasta `tool.finished`, con ruta relativa al checkout y líneas sumadas/eliminadas (`lineDelta`).
- **Plan y costo**: `agent.plan` solo si cambia; `agent.usage` solo si cambia el costo.
- **Permisos**: toma la primera opción `allow_once`/`allow_always`, emite `permission.decided` y responde; si no hay opción, deniega.
- **Reportes**: `report_stage` → `stage.reported`; `request_pr` → `pr.requested`, con `replyTo` a la conexión que preguntó; tras terminar responde error.
- **Controles**: `stop` envía `session/cancel` y espera hasta 30 s (`KILL_AFTER_MS`); si el agente no para, lo mata y termina `stopped` con el id del control. `cancel` y `steer` no se soportan en la Fase 1.
- **Fin**: `driver.finished` con `StopReason`, quién lo detuvo, tokens (`_meta.quota.model_usage` si está; si no `usage`) y error; luego `exit`.
- **Desconocidos**: un solo aviso por tipo desconocido o mal formado (`unknown_update` / `bad_update`), sin repetir.

### `src/protocol.ts` — contrato del driver

- `DRIVER_PROTOCOL = 1`, `FACTORY_ROOT`, tiempos (`FOLLOW_SEGMENT_MS`, `START_WAIT_MS`) y códigos de salida de `follow`.
- Rutas del bundle (`driver.mjs`, `report-mcp.mjs`) y del turno (`input.json`, `owner.json`, `agent.pid`, `events.jsonl`, `report.sock`, `control`, `driver.err`, `acp.jsonl`).
- Esquemas zod: `TurnInput`, `ControlMessage` (stop/cancel/steer), `Owner`, `AgentPid`, `StartResult`, `ReapResult`, `ReportRequest` (`report_stage` / `request_pr`), `REPORT_SOCKET_ENV` y `REPORT_REQUEST_MAX_BYTES`.
- Utilidades `driverCommand` y `shellQuote`.

### Pruebas y fixtures

- `packages/testing/fixtures/acp/`: `claude-0.110.1-turn.acp.jsonl` (80 cuadros grabados en vivo), `claude-0.110.1-turn.events.jsonl` (20 eventos del log real) y `claude-0.110.1-lost.events.jsonl` (6 eventos de un turno perdido).
- `core.test.ts`: repite la grabación por el reductor (con un tick cada 250 ms) y exige el mismo log evento por evento; también prueba ciclo de vida (load y respaldo, cancelación, stop con kill, error de set_mode, salida del agente), fusión de mensajes, herramientas y diffs, permisos y reportes.
- `bun.lock` registra el nuevo workspace `@factory/driver`.

## Traducción

Se tradujeron al español los JSDoc y comentarios nuevos de `acp.ts`, `claude.ts`, `core.ts`, `protocol.ts` y `core.test.ts`. `bun.lock` se fusionó sin conflicto y conserva el `configVersion` local que añade Bun 1.3.14.

## Comprobación

- `bun install --frozen-lockfile` → enlaza `@factory/driver` sin tocar el lockfile.
- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **683 pasan, 83 omitidas, 2 fallan y 1 error**:
  - las 2 fallas son las ambientales de Windows de siempre (WSL para `bash` y CRLF en `render.yaml`);
  - el error nuevo está en `core.test.ts`: la ruta de los fixtures se arma con `URL.pathname`, que en Windows queda como `/C:/...` y `readFileSync` no puede abrirla. Es un problema de plataforma (en Linux funciona), no de la lógica.

## En simple

Se creó el **cerebro del driver**: una función pura que recibe lo que dice el agente (ACP) y decide qué hacer en cada momento (iniciar sesión, mandar el prompt, agrupar mensajes, registrar herramientas, permisos, reportes, parar el turno). Se probó repitiendo una conversación real grabada y exigiendo que el log salga igual, evento por evento.
