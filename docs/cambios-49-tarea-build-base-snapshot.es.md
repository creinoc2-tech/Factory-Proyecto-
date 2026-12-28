# Cambio 49: tarea `buildBaseSnapshot` en Workflows

Commit: `55751308` — *feat(workflows): buildBaseSnapshot task*.

## Qué se hizo

Se expuso el pipeline de instantánea base (commit 48) como una **tarea de Render Workflows** llamada **`buildBaseSnapshot`**.

### `apps/workflows/src/base-snapshot.ts` (nuevo)

- **`runBuildBaseSnapshot(env)`**:
  1. Lee **`RENDER_API_KEY`** y **`DATABASE_URL`**. Si falta alguna, falla al instante indicando **cuáles** faltan.
  2. Resuelve el workspace con **`resolveWorkspaceId`**: usa `RENDER_WORKSPACE_ID` si está o, si no, el único workspace al que llega la API key.
  3. Crea la base de datos (`createDatabase(databaseUrl, 2)`).
  4. Ejecuta **`buildBaseSnapshot`** con el cliente real de Render (`renderSandboxApi`) y el store de Postgres (`baseSnapshotStore`).
  5. Devuelve un resumen: `outcome`, `buildId`, `provisionHash`, `snapshotId`, `sandboxGroupId` y, si se construyó, `versions`.
  6. Cierra la base de datos en `finally`.

### `apps/workflows/src/index.ts`

- Nueva tarea registrada:
  ```ts
  task({ name: "buildBaseSnapshot", plan: "starter", timeoutSeconds: 3_600 }, () => runBuildBaseSnapshot());
  ```

### `apps/workflows/package.json` y `bun.lock`

- Añade dependencias `@factory/db` y `@factory/sandbox`.

### `render.yaml`

- Añade **`RENDER_API_KEY`** con `sync: false` a las variables del servicio de Workflows (se escribe a mano en Render).

### Pruebas (`apps/workflows/src/base-snapshot.test.ts`)

- La tarea falla pronto y nombra cada variable que falta, sin llamar a nada.
- El Bun fijado en `base.sh` coincide con el `BUN_VERSION` de `render.yaml`.

## Traducción

Se tradujo al español el JSDoc nuevo de `runBuildBaseSnapshot`.

## Comprobación

- `bun install` → sin cambios.
- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **561 pasan, 76 omitidas, 2 fallan**, ambas por el entorno Windows:
  - `base.sh parses…`: `bash` resuelve al WSL roto (validado con Git Bash: `bash -n` → 0);
  - `the base snapshot pins the same Bun…`: el regex espera saltos `\n` y en Windows `render.yaml` se descarga con CRLF (`BUN_VERSION` no coincide). En Linux/CI pasa.

## En simple

Ya se puede **lanzar desde Render Workflows** la construcción de la instantánea base con la tarea `buildBaseSnapshot`. La tarea lee la API key de Render y la URL de Postgres (si faltan, lo dice), se conecta y llama al pipeline del commit 48. En `render.yaml` se añadió `RENDER_API_KEY` para el servicio de Workflows.
