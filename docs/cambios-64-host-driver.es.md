# Cambio 64: `DriverHost`, el lado Workflow del driver

Commit: `bfa019b1` — *feat(driver): DriverHost, the Workflow side of the driver*.

## Qué se hizo

Se creó `packages/driver/src/host.ts` con **`DriverHost`**, la interfaz que usa la fábrica (Workflow) para mandarle órdenes al driver dentro del sandbox sin conocer su diseño, su CLI ni sus códigos de salida. También se exportó `statusOf` desde `@factory/sandbox` y se añadieron pruebas de integración con el sandbox local y el agente ACP falso.

## Cambios principales

### `packages/driver/src/host.ts`

- **`loadDriverBundle(dir)`**: lee `driver.mjs` y `report-mcp.mjs` (construidos por `bun run build:driver`) y calcula su `sha12` por contenido.
- **`FollowEnd`**: resultado de seguir el log: `finished`, `paused`, `lost`, `not_started`, `protocol_mismatch` (con detalle), `gone` o `dropped` (con error).
- **`DriverHost`** (interfaz):
  - **`install()`**: sube el bundle direccionado por contenido solo si no está.
  - **`putInput(turn, fields)`**: sube `input.json` con los mismos bytes en cada reintento.
  - **`start(turn)`**: arranca el turno; idempotente (un driver por turno, para siempre).
  - **`follow(turn, after, onLine, opts)`**: un segmento acotado; entrega cada línea completa después de `seq after`, en orden, y traduce los códigos de salida del driver a `FollowEnd`; un exec caído devuelve `dropped` y un sandbox terminado devuelve `gone`, nunca lanza.
  - **`control(turn, message)`**: escribe un `ControlMessage` en el directorio `control/` del turno.
  - **`reap(turn)`**: corre la orden `reap` del driver y devuelve `ReapResult`.
  - **`changes()`**: todavía lanza error («host.changes arrives with step 7»).
- **`driverHost(sandboxes, sandboxId, opts)`**: implementación sobre `SandboxClient`; las subidas son atómicas (archivo temporal con nonce, luego `mv -f`), y el bundle se instala con `chmod` y `mv` después de subirlo.
- Opciones: `bundle`, `root` (por defecto `FACTORY_ROOT`) y `record` (activa `FACTORY_ACP_RECORD=1` para grabar ACP).

### `packages/sandbox/src/index.ts`

- Ahora exporta también **`statusOf`**, usado por `host.ts` para distinguir un sandbox `gone` (404/410) de otros errores.

### Pruebas (`packages/driver/src/host.test.ts`)

- Construyen el bundle real en un directorio temporal, crean un sandbox con `LocalSandboxApi` y usan como agente `FAKE_ACP_AGENT` con la grabación `claude-0.110.1-turn`.
- Comprueban: `install` dos veces no vuelve a subir; `putInput` dos veces escribe los mismos bytes; un turno reproducido desde la grabación llega `finished` aunque se corte un segmento; `follow` mapea `not_started`, `lost`, `paused` y `protocol_mismatch`; un exec caído da `dropped` y un sandbox terminado da `gone`, sin lanzar.

## Traducción

Se tradujeron al español los JSDoc nuevos de `host.ts`. No hubo conflictos.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **683 pasan, 83 omitidas, 8 fallan y 1 error**. Las fallas son las mismas de Windows de los commits anteriores:
  - las 2 ambientales (WSL para `bash` y CRLF en `render.yaml`);
  - las 6 de los tests del driver y el error de `core.test.ts`, todos porque `URL.pathname` da `/C:/...` en Windows y Bun no encuentra los archivos. `host.test.ts` es una de las nuevas y falla por la misma razón (no puede lanzar `build.ts`).
  - En Linux esas rutas son correctas.

## En simple

Se creó **el mando a distancia de la fábrica hacia el driver**: una interfaz con las órdenes que el lado Workflow necesita (instalar el driver, subir el input, arrancar, seguir el log por tramos, mandar un control y limpiar) que traduce lo que pasa dentro del sandbox a resultados simples. Así la fábrica no necesita saber cómo funciona el driver por dentro, y ningún error del sandbox se escapa como excepción.
