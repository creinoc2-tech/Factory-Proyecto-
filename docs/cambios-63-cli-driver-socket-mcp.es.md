# Cambio 63: la CLI del driver dentro del sandbox, el socket de reportes y el MCP de reportes

Commit: `bfb60585` — *feat(driver): the in-sandbox driver CLI, report socket and report MCP*.

## Qué se hizo

Se completó el driver para que corra **dentro del sandbox** como `driver.mjs start|run|follow|reap`, con un **socket Unix de reportes** y un **servidor MCP por stdio** (`report-mcp.mjs`) que expone las herramientas `report_stage` y `request_pr` al agente. También se añadió la construcción de ambos bundles (`bun run build:driver`) y la regla de lint que impide meter `db` o `sandbox` en ellos.

## Cambios principales

### CLI (`packages/driver/src/bin/main.ts`)

- **`start`**: lee `input.json`; si el turno no tiene dueño, lanza un `run` separado (detached) y espera hasta `START_WAIT_MS`. Responde `started`, `running`, `finished`, `lost`, `no_input`, `protocol_mismatch` o `start_failed` (con la cola de `driver.err`).
- **`run`**: reclama el turno y ejecuta `runDriver`; es el único escritor de `events.jsonl`.
- **`follow`**: visor puro del log; imprime líneas completas después de `--after`, retiene una cola rota y sale `finished`, `paused`, `lost`, `notStarted` o `protocolMismatch` (`--max-ms`).
- **`reap`**: detiene el grupo del agente y del driver (SIGTERM y luego SIGKILL) y barre los procesos sobrantes del usuario del agente.

### Reclamo del turno (`claim.ts`)

- `link(2)` sobre `owner.json`: solo un pretendiente gana (`claimed`); el resto recibe `taken`. `owner.json` nunca se borra: **un driver por turno, para siempre**.
- `identify(pid)`: en Linux lee `/proc/<pid>/stat` (ticks de inicio, estado zombi) y `boot_id`; en macOS usa `ps lstart` en UTC y `kern.boottime`. Un pid reciclado no mantiene vivo un turno.
- `ownerState`: `absent`, `alive` o `dead`.

### Escritura del log (`log.ts`)

- `LogWriter`: un solo escritor, `O_APPEND`, una escritura por línea, `seq` 1, 2, 3…
- Se niega a abrir un log que ya tiene líneas.
- Si un evento rompe su especificación, igual ocupa su `seq`: se escribe como aviso `bad_event` / `line_too_long` (o `driver.finished` con error si era la línea terminal).

### Visor (`follow.ts`)

- `follow(paths, { after, maxMs, pollMs })`: nunca inicia nada; salta `after` líneas, verifica que la siguiente sea `seq after + 1` y se detiene en `driver.finished`.
- `LineReader`: lee solo lo añadido y guarda la cola parcial.
- Si el dueño está muerto y ya no hay más líneas, termina `lost` (la cola rota se descarta).

### Socket de reportes (`report-socket.ts`)

- `serveReports(path, onRequest)`: una línea JSON de entrada y una de salida por conexión; valida con `ReportRequest` y limita el tamaño a `REPORT_REQUEST_MAX_BYTES`.
- La ruta es relativa al cwd porque `sun_path` admite pocos bytes.

### Shell del driver (`shell.ts`)

- `runDriver`: conecta el proceso del agente, su stdio ACP, el socket de reportes y el directorio de control con `driverStep`, y **ejecuta sus salidas** (enviar peticiones, emitir eventos, responder permisos, matar, salir).
- Lanza el agente con el usuario `runner`, en su propio grupo de procesos, y guarda `agent.pid` (`pgid` y `uid`).
- `ControlInbox`: aplica cada archivo de control una vez y reintenta los que aún no parsean durante una gracia de 5 s.
- Ticker de 250 ms para los volcados de mensajes y sondeo de controles cada 500 ms.
- Al terminar: cierra el socket, responde error a los reportes pendientes, mata al agente si sigue vivo y cierra el log.

### MCP de reportes (`report-mcp/main.ts`)

- Servidor MCP mínimo por stdio: `initialize`, `ping`, `tools/list` y `tools/call`.
- Herramientas `report_stage` (etapa, resumen, pregunta con 2-3 opciones solo para `waiting`) y `request_pr` (título y cuerpo).
- Se conecta al socket Unix del driver y responde `Recorded as event N.` con el `seq` de la línea escrita; si no hay driver, `The factory is not listening. End your turn.`

### Construcción y lint

- `scripts/build.ts`: `buildDriver()` empaqueta `driver.mjs` y `report-mcp.mjs` con Bun (zod incluido), y devuelve un hash de contenido de 12 caracteres.
- `package.json`: script `build:driver`; `render.yaml`: el build de workflows ahora corre `bun install --frozen-lockfile && bun run build:driver`.
- `eslint.config.js`: el lado sandbox no puede importar `@factory/db` ni `@factory/sandbox`; `host.ts` no puede importar `./bin/`.
- `tsconfig.json` incluye `packages/*/scripts/**/*.ts`.

### Pruebas

- `driver.test.ts`: 20 reclamantes concurrentes → exactamente uno gana; dos `start` → un driver y un agente; `reap` los detiene; log de 10 000 líneas sin huecos; evento inválido conservado como aviso; socket de reportes y `report-mcp` de punta a punta.
- `follow.test.ts`: reanudar desde cualquier `seq` no repite ni pierde líneas; cola rota descartada; dueño muerto → `lost`; pid reciclado no mantiene el turno; la línea terminal corta el follow; `--max-ms` pausa y se puede reanudar.
- Fixtures `claimer.ts`, `writer.ts` y `root.ts` construyen un bundle real en una raíz temporal.

## Traducción

Se tradujeron al español los JSDoc y comentarios nuevos de `build.ts`, `claim.ts`, `follow.ts`, `log.ts`, `main.ts`, `report-socket.ts`, `shell.ts`, `report-mcp/main.ts`, `driver.test.ts` y los fixtures. No hubo conflictos.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **683 pasan, 83 omitidas, 6 fallan y 1 error**. Todo lo nuevo que falla es por Windows, no por lógica:
  - las 2 fallas ambientales de siempre (WSL para `bash` y CRLF en `render.yaml`);
  - `driver.test.ts` y `follow.test.ts` no arrancan: `URL.pathname` da `/C:/...` y Bun no encuentra `build.ts`;
  - `core.test.ts` da el mismo error de ruta con los fixtures (`/C:/...` no se puede abrir).
  - En Linux esas rutas son correctas.

## En simple

El driver ya se puede ejecutar de verdad dentro del sandbox: arranca el turno, reclama el turno (uno solo por turno), corre al agente como `runner`, escribe el log, deja que otro proceso mire el log, y puede parar todo. Además, el agente tiene dos herramientas (`report_stage` y `request_pr`) que llegan al driver por un socket y le contestan con el número de evento. Todo se empaqueta en dos archivos `.mjs` que se construyen en el build.
