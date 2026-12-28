# Cambio 54: la instantánea base lista se identifica también por el grupo de sandboxes

Commit: `896f3071` — *fix(sandbox): key the ready base snapshot on the target sandbox group*.

## Qué se hizo

Se corrigió el pipeline de instantánea base para que tenga en cuenta el **grupo de sandboxes**:

- Render **solo restaura una instantánea dentro del grupo donde se capturó**.
- Ahora la construcción recibe explícitamente el **grupo objetivo**, crea el sandbox constructor en ese grupo y solo reutiliza una fila `ready` si coincide el `provision_hash` **y** el `sandbox_group_id`.

## Cambios principales

### Base de datos y migración

- Nueva migración **`packages/db/drizzle/0005_base_snapshots_by_group.sql`**:
  - borra el índice anterior `base_snapshots_ready`;
  - lo recrea sobre `(provision_hash, sandbox_group_id, finished_at DESC)` para filas `ready`.
- Se actualizaron `packages/db/src/schema.ts`, `meta/0005_snapshot.json` y `_journal.json`.
- **`readyBaseSnapshot(db, provisionHash, sandboxGroupId)`** ahora filtra también por `sandbox_group_id`.
- **`baseSnapshotStore.findReady(provisionHash, sandboxGroupId)`** pasa el grupo a la consulta.
- No se creó ninguna tabla nueva: solo se ajustó el índice y la consulta.

### `@factory/sandbox`

- **`CreateSandbox`** añade `groupId: SandboxGroupId` obligatorio.
- **`SandboxClient.create`** envía `sandboxGroupId: spec.groupId` a la API.
- Nuevo **`SandboxClient.defaultGroupId()`**:
  - llama a `listGroups({ limit: 100 })`;
  - analiza con Zod (`GroupList`) los grupos;
  - devuelve el id del grupo con `isDefault: true`;
  - si ninguno es por defecto, lanza `none of the workspace's N sandbox groups is the default`.
- **`SandboxApi`** añade `listGroups({ limit?: number })`.
- **`render.ts`** añade **`resolveSandboxGroupId(sandboxes, configured)`**:
  - usa `RENDER_SANDBOX_GROUP_ID` si está configurado;
  - si no, pide el grupo por defecto del workspace.
- **`BaseSnapshotStore.findReady`** y **`BuildBaseSnapshotDeps.groupId`** ahora incluyen el grupo objetivo.
- **`buildBaseSnapshot`** pasa `groupId` al buscar la instantánea lista y al crear el sandbox constructor; los logs incluyen `sandboxGroupId`.
  - Comentario nuevo traducido: el grupo es donde correrán los sandboxes de los trabajos, porque Render solo restaura una instantánea en su grupo.

### `apps/workflows/src/base-snapshot.ts`

- Resuelve el grupo con `resolveSandboxGroupId` a partir de `env.RENDER_SANDBOX_GROUP_ID` o del grupo por defecto.
- Reutiliza el mismo `SandboxClient` para resolver el grupo y construir la instantánea.

### Pruebas y falso de testing

- **`packages/testing/src/sandbox.ts`**:
  - exporta **`FAKE_DEFAULT_GROUP`**;
  - añade `groups` y **`addGroup()`** para crear grupos de prueba;
  - `create` acepta `sandboxGroupId`, rechaza con 404 un grupo inexistente y al restaurar una instantánea exige que sea del mismo grupo;
  - añade **`listGroups()`** con la forma de respuesta de Render.
- Pruebas nuevas/actualizadas:
  - en `packages/db/src/base-snapshots.test.ts`: una instantánea lista solo cuenta para su grupo;
  - en `packages/sandbox/src/base-snapshot.test.ts`: una instantánea lista de otro grupo no se reutiliza y se construye otra en el grupo objetivo;
  - en `packages/sandbox/src/client.test.ts`: el sandbox se crea en el grupo indicado, la restauración falla en otro grupo y `defaultGroupId()` devuelve el grupo por defecto o falla si no hay ninguno.

## Traducción

Se tradujo al español el JSDoc nuevo de `BuildBaseSnapshotDeps.groupId` en `packages/sandbox/src/base-snapshot.ts`.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **563 pasan, 78 omitidas, 2 fallan** por las mismas causas ambientales de Windows (WSL para `bash` y CRLF en `render.yaml`).

## En simple

Render solo deja restaurar una instantánea en el **mismo grupo de sandboxes** donde se creó. Antes se buscaba la instantánea lista solo por el hash del script; ahora se busca por **hash + grupo**. Si no hay una lista para ese grupo, se construye una nueva ahí, y el grupo se toma de `RENDER_SANDBOX_GROUP_ID` o del grupo por defecto del workspace.
