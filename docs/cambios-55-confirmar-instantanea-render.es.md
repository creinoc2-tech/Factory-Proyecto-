# Cambio 55: confirmar con Render que la instantánea base lista existe antes de reutilizarla

Commit: `22c6f2bb` — *fix(sandbox): confirm a ready base snapshot with Render before reusing it*.

## Qué se hizo

Antes una fila `ready` en `base_snapshots` se reutilizaba directamente. Pero una fila puede quedar **obsoleta**: un operador borra la instantánea en Render, o Render la marca como `failed`. Ahora, antes de devolverla, se **consulta a Render** si la instantánea sigue disponible.

## Base de datos

### Nuevo estado `gone` y columna `retired_at`

- El enum `base_snapshot_status` ahora es: `building`, `ready`, `failed`, **`gone`**.
- Nueva columna **`retired_at`** (`timestamp with time zone`).
- Restricciones actualizadas:
  - `base_snapshots_ready_has_snapshot`: las filas `ready` **y `gone`** deben tener `snapshot_id` y `sandbox_group_id`.
  - `base_snapshots_retired_iff_gone`: `status = 'gone'` si y solo si `retired_at` no es null.
- Se mantiene el índice parcial `base_snapshots_ready` para las filas `ready`.

### Migración `0006_base_snapshots_gone.sql`

- Añade `gone` al enum **reconstruyéndolo** en lugar de usar `ALTER TYPE ... ADD VALUE`, porque Postgres no permite usar un valor nuevo dentro de la misma transacción que lo añadió y el migrador aplica todo junto.
- Añade `retired_at` y vuelve a crear las restricciones y el índice.

### `packages/db/src/base-snapshots.ts`

- `BaseSnapshotBuild` añade la variante `gone` con `snapshotId`, `sandboxGroupId`, `finishedAt` y `retiredAt`.
- **`retireBaseSnapshot(db, id)`**:
  - solo actúa si la fila está en `ready`;
  - la pasa a `gone` y pone `retired_at = now()`;
  - conserva `snapshot_id`, `sandbox_group_id`, etc.;
  - devuelve `true` si retiró la fila y `false` si ya no estaba `ready` (por ejemplo, otra ejecución la retiró primero).
- `baseSnapshotStore` añade `retire`.

## Cliente de sandbox

- Nuevo **`SandboxClient.getSnapshot(groupId, id)`**:
  - consulta la instantánea en Render;
  - devuelve `null` **solo si Render responde 404** (borrada, caducada o de otro grupo);
  - cualquier otro error (por ejemplo 400 `invalid_snapshot_id`) se propaga.
- En Render real, una instantánea desconocida responde 404 sin código y un id mal formado da 400 `invalid_snapshot_id`.

## Pipeline `buildBaseSnapshot`

- `BaseSnapshotStore` añade `retire(id)`.
- Antes de reutilizar una fila `ready`, se hace un bucle:
  1. `sandboxes.getSnapshot(groupId, existing.snapshotId)`.
  2. Si sigue **`available`** → se devuelve como `existing`.
  3. Si Render la reporta **`creating`** → se lanza error.
  4. Si es **404 o `failed`** → se retira la fila como `gone` y se repite por si hay otra fila `ready`; si no queda ninguna, se **construye una nueva en la misma llamada**.
  5. Si la API devuelve otro error → falla la llamada y la fila **sigue `ready`**, sin crear sandbox.
- Si dos ejecuciones intentan retirar la misma fila, la segunda recibe `false` y no cambia nada.

## Pruebas y falso de testing

- `FakeSandboxApi`:
  - las instantáneas guardadas ahora tienen `status` (`available` o `failed`);
  - nuevo **`deleteSnapshot(id)`** para simular una instantánea borrada;
  - `snapshots.get` devuelve el estado real o 404 si no existe/es de otro grupo.
- Pruebas nuevas:
  - **`packages/db/src/base-snapshots.test.ts`**: retirar solo pasa `ready` → `gone`, conserva la instantánea y la saca de la búsqueda de listas; restricciones de `gone`/`retired_at`.
  - **`packages/sandbox/src/base-snapshot.test.ts`**:
    - instantánea borrada en Render → fila `gone` y se construye reemplazo en la misma llamada;
    - instantánea `failed` en Render → fila `gone` y reemplazo;
    - error 502 al consultar → falla la llamada, la fila queda `ready` y no se crea sandbox.
  - **`packages/sandbox/src/client.test.ts`**: `getSnapshot` devuelve la instantánea, propaga 400 y devuelve `null` solo con 404.
  - **`packages/db/src/migrations.test.ts`**: nueva prueba que aplica cada migración sobre una base que está justo en la anterior, para detectar problemas como el del enum.

## Traducción

Se tradujeron al español el comentario de la migración `0006`, el JSDoc de `retireBaseSnapshot` y el JSDoc de `getSnapshot`.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **564 pasan, 83 omitidas, 2 fallan** por las mismas causas ambientales de Windows (WSL para `bash` y CRLF en `render.yaml`).

## En simple

Una fila puede decir `ready` aunque la instantánea ya no exista en Render (la borraron o falló). Ahora, antes de reutilizarla, se **pregunta a Render**. Si sigue disponible, se usa; si ya no está o falló, se marca la fila como **`gone`** y se construye otra en la misma llamada. Si hay un error temporal de la API, no se toca la fila y se devuelve el error. Además se añadió una prueba de migraciones para evitar el problema de añadir valores a un enum dentro de una transacción.
