# Cambio 46: cliente tipado de Render Sandboxes y doble falso para pruebas

Commit: `07a5ac82` — *feat(sandbox): typed Render Sandboxes client with a fake for tests*.

## Qué se hizo

Se creó el paquete **`@factory/sandbox`** con un cliente tipado para los **Sandboxes de Render**, y se añadió un **doble en memoria** (`FakeSandboxApi`) en `@factory/testing` para probarlo sin Render.

## `packages/sandbox`

### `api.ts`

- **`SANDBOX_STATUSES`**: `creating`, `running`, `suspending`, `suspended`, `resuming`, `errored`, `terminated`.
- **`SandboxApi`**: la parte del `SandboxesClient` del SDK que usa la fábrica (`create`, `get`, `list`, `exec`, `upload`, `download`, `terminate`, `snapshots.create`, `snapshots.get`). Devuelve `unknown` porque el cliente valida cada respuesta.
- **`statusOf(error)`**: saca el código HTTP (`statusCode`) de un error si existe.

### `client.ts`

- Tipos propios: `NetworkPolicy` (`allow-all`, `deny-all`, `allow-list`), `SandboxSource` (`base-image` o `snapshot`) y `CreateSandbox`.
- **`SandboxClient`** recibe un `SandboxApi` inyectado y tiempos configurables (`SandboxTimings`):
  - `pollMs` 1 s, `bootTimeoutMs` 5 min, `snapshotTimeoutMs` 20 min, `execTimeoutMs` 10 min.
- Métodos:
  - **`create`**: crea desde imagen base o instantánea; acepta política de red, `env`, `idleTimeoutSeconds`, `timeoutSeconds`.
  - **`get`**: lee un sandbox.
  - **`list`**: una página de hasta 100, filtra por estado o nombre.
  - **`waitUntilRunning`**: sondea hasta `running`; falla rápido si está `errored` o `terminated`.
  - **`execStream`**: ejecuta un comando y entrega la salida (`stdout`/`stderr`) según llega; resuelve con el código de salida; aborta por tiempo o señal.
  - **`exec`**: como `execStream` pero guarda los últimos 256 KiB de cada flujo y devuelve `{ exitCode, stdout, stderr }`.
  - **`check`**: ejecuta y lanza **`ExecFailed`** si el código no es 0; devuelve `stdout`.
  - **`writeFile` / `readFile`**: sube y descarga archivos.
  - **`snapshot`**: crea una instantánea del sistema de archivos y espera hasta que esté `available` (el sandbox sigue corriendo); falla si queda `failed`.
  - **`terminate`**: termina el sandbox; un **404** se considera éxito.
- **Reintentos** (`call`): hasta 5 intentos con `pollMs` de espera; reintenta **429** en crear/instantánea y **429/503** en el resto.
- Todas las respuestas se validan con **Zod** y se convierten a los ids tipados de `core` (`SandboxId`, `SandboxGroupId`, `SnapshotId`).

### `render.ts`

- **`WorkspaceId`**: valida `tea-…`.
- **`renderSandboxApi(apiKey, workspaceId)`**: envuelve el SDK real (`new Render(...).sandboxes`).
- **`resolveWorkspaceId`**: usa `RENDER_WORKSPACE_ID` si está; si no, consulta `GET /v1/owners` y exige que la API key llegue a **un solo** workspace (si no, pide configurar `RENDER_WORKSPACE_ID`).

### `index.ts`

- Reexporta `api`, `client` y `render`.

## `packages/testing/src/sandbox.ts`

- **`FakeSandboxApi`**: implementación en memoria con las mismas formas de respuesta; permite crear, consultar, listar, ejecutar, subir/bajar archivos, terminar y crear/leer instantáneas.
- Utilidades de prueba:
  - **`onExec`**: decide el resultado de cada comando.
  - **`stall(method)`**: cuelga un método para siempre.
  - **`failNext(method, ...errores)`**: hace fallar las próximas llamadas con esos errores.
  - Registra las llamadas en `calls`.
- Se exporta desde `@factory/testing`.

## Pruebas (`packages/sandbox/src/client.test.ts`)

- Crear desde imagen base y desde instantánea: se envían la política de red como reglas, la instantánea y el `env`, y se analiza el sandbox.
- Una respuesta que rompe el contrato se rechaza (`expected sbx-`).
- `exec`, `check` y `ExecFailed` con salida y código de error.
- `execStream` entrega los fragmentos en orden y resuelve con el código.
- Reintenta **429** y no reintenta otros errores de cliente.
- `terminate` acepta un sandbox ya ausente y propaga errores distintos de 404.
- `waitUntilRunning` falla rápido si el sandbox está `errored`.
- Archivos de ida y vuelta; `snapshot` espera a `available`.
- `list` filtra por estado y nombre.

## Traducción

Se tradujeron al español los comentarios y JSDoc nuevos de `api.ts`, `client.ts`, `render.ts` y `packages/testing/src/sandbox.ts`.

## Comprobación

- `bun install` → instala el workspace nuevo.
- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages --timeout 30000` con `SKIP_DB_TESTS=1` → **560 pasan, 64 omitidas, 0 fallan**.

## En simple

Ya hay un **cliente para crear y controlar sandboxes de Render**: crear (desde imagen base o instantánea), esperar a que arranque, ejecutar comandos (con salida en vivo), leer/escribir archivos, hacer instantáneas y terminar. Valida todo lo que devuelve Render y reintenta cuando hay límite de peticiones o errores temporales. Además se creó un **falso en memoria** para probarlo sin gastar ni depender de Render.
