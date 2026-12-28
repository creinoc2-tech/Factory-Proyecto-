# Cambio 52: `base_snapshots` y `buildBaseSnapshot` en la arquitectura; sandbox en avisos

Commit: `0553039e` — *docs: base_snapshots and buildBaseSnapshot in the architecture, sandbox in the notices*.

## Qué se hizo

Fue un **cambio solo de documentación** (no se tocó código):

### `docs/architecture.md`

- En la tabla de datos (§4) se añadió **`base_snapshots`**:
  - una fila por cada construcción de instantánea base;
  - `id` (`base_<uuid>`, también nombre del sandbox constructor), `provision_hash`, `status` (`building`, `ready` o `failed`), `sandbox_id`, `sandbox_group_id`, `snapshot_id`, `error`, `started_at`, `finished_at`;
  - la instantánea base actual es la fila `ready` más reciente para el hash del script incluido.
- En la tabla de tareas de Workflow (§5.1):
  - se añadió **`buildBaseSnapshot()`**: devuelve la fila `ready` si existe; si no, crea la fila `building`, crea el sandbox constructor, guarda su id, instala y verifica, captura la instantánea sin caducidad, marca `ready`/`failed` y termina el constructor siempre;
  - **`buildSnapshot(repo)`** ahora dice que el sandbox sale de la **instantánea base**, no de la imagen base.

### `THIRD_PARTY_NOTICES.md`

- Se actualizó a que partes de **`packages/db` y `packages/sandbox`** están adaptadas de `render-examples/software-factory`.

## Traducción y documentación en español

- Se actualizó **`docs/architecture.es.md`** con la nueva fila de tabla, la nueva tarea y el ajuste de `buildSnapshot`.
- No hay archivo en español para `THIRD_PARTY_NOTICES.md`.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **561 pasan, 76 omitidas, 2 fallan** por las mismas causas ambientales de Windows (WSL para `bash` y CRLF en `render.yaml`).

## En simple

Se documentó en la arquitectura la tabla **`base_snapshots`** y la tarea **`buildBaseSnapshot`**, se aclaró que los snapshots de trabajo salen de la instantánea base, y se añadió `packages/sandbox` a los avisos de terceros.
