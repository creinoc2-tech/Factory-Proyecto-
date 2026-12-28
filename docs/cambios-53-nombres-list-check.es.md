# Cambio 53: quitar comentarios repetidos y renombrar `list` y `check` en el cliente de sandbox

Commit: `bbbff0bc` — *refactor(sandbox): drop restating comments, name what list and check do*.

## Qué se hizo

Fue un **refactor** del cliente de sandbox y limpieza de comentarios que repetían lo que el código ya decía, sin cambiar el comportamiento.

### Renombres en `packages/sandbox/src/client.ts`

- **`check` → `execOrThrow`**: deja claro que ejecuta el comando y lanza `ExecFailed` si la salida no es cero.
  - Se actualizaron sus usos en `verifyBase` y `buildBaseSnapshot` (`packages/sandbox/src/base-snapshot.ts`).
- **`list` → `listFirstPage`**: deja claro que devuelve solo la primera página (hasta 100 sandboxes).
- **`OUTPUT_TAIL` → `OUTPUT_TAIL_CHARS`**: el nombre ahora indica que el límite de 256 KiB se cuenta en caracteres.
- Se actualizaron las llamadas en `client.test.ts`.

### Comentarios

- Se eliminaron JSDoc/comentarios que solo repetían lo obvio en:
  - `apps/workflows/src/base-snapshot.ts`
  - `packages/core/src/ids.ts`
  - `packages/db/src/base-snapshots.ts`
  - `packages/db/src/schema.ts`
  - `packages/sandbox/src/api.ts`
  - `packages/sandbox/src/base-snapshot.ts`
  - `packages/sandbox/src/client.ts`
  - `packages/sandbox/src/render.ts`
  - `packages/testing/src/sandbox.ts`
- Se eliminó un comentario sobre `networkPolicy` que era **incorrecto**: decía que una restauración nunca hereda la política de red, pero el SDK indica que sí la hereda salvo que se pase una, y `create` siempre la pasa.
- En `snapshot` quedó el comentario breve y se tradujo al español: `/** El sandbox sigue funcionando. */`.
- Se conservó la traducción del JSDoc de `name` (`CreateSandbox`).

## Traducción

Se mantuvieron las traducciones de los comentarios que siguen existiendo y se tradujo el comentario nuevo de `snapshot`. Los comentarios eliminados upstream se eliminaron también en la copia local.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **561 pasan, 76 omitidas, 2 fallan** por las mismas causas ambientales de Windows (WSL para `bash` y CRLF en `render.yaml`).

## En simple

Se limpiaron comentarios que sobraban y se pusieron nombres más claros: `check` ahora es **`execOrThrow`** (ejecuta y lanza error si falla) y `list` ahora es **`listFirstPage`** (solo la primera página). También se corrigió un comentario equivocado sobre la política de red. No cambió cómo funciona.
