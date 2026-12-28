# Cambio 56: documentar instantáneas base por grupo y el estado `gone`

Commit: `41844502` — *docs: base snapshots are per sandbox group and retire as gone*.

## Qué se hizo

Fue un cambio **solo de documentación** en `docs/architecture.md`:

- En la tabla de datos (§4), la fila de **`base_snapshots`** ahora:
  - incluye el estado **`gone`** (cuando Render ya no tiene la instantánea) y la columna **`retired_at`**;
  - aclara que la instantánea base actual es la fila `ready` más reciente para el hash del script incluido **en el grupo de sandboxes donde corren los sandboxes de los trabajos**, porque Render solo restaura una instantánea dentro de su propio grupo.
- En la tabla de tareas de Workflow (§5.1), **`buildBaseSnapshot()`** ahora documenta:
  - cómo se resuelve el **grupo objetivo** (`RENDER_SANDBOX_GROUP_ID` o el grupo por defecto del workspace);
  - que solo reutiliza la fila `ready` si Render sigue reportando la instantánea como **`available`**;
  - que un **404** o una instantánea **`failed`** retiran la fila como **`gone`** y la construcción continúa;
  - que cualquier **otro error de API** hace fallar la tarea y deja la fila `ready`;
  - que el sandbox constructor se crea en el grupo objetivo.

## Traducción

Se actualizó **`docs/architecture.es.md`** con las mismas dos filas en español (estado `gone`, `retired_at`, grupo objetivo y confirmación con Render). No había código ni comentarios nuevos que traducir.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **564 pasan, 83 omitidas, 2 fallan** por las mismas causas ambientales de Windows (WSL para `bash` y CRLF en `render.yaml`).

## En simple

Se actualizó la arquitectura para dejar claro que la instantánea base depende del **grupo de sandboxes** y que una fila puede pasar a **`gone`** si Render ya no tiene la instantánea. No se tocó código.
