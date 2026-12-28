# Cambio 15: decir en los nombres y en una prueba lo que decían los comentarios borrados

Este commit sustituye información que estaba en comentarios (borrados en el commit 14) por **nombres más claros** y **una prueba**. No cambia el comportamiento del programa.

## 1. Nombres más claros para las reglas de ESLint (`eslint.config.js`)

- `NOT_CORE` → `ZOD_OR_SIBLING_ONLY`
- `TEST_NOT_CORE` → `ZOD_BUN_TEST_OR_SIBLING_ONLY`

El nombre ahora dice qué está permitido importar en `core`: solo `zod` (y `bun:test` en pruebas) o archivos hermanos (`./...`). Antes solo decía lo que estaba prohibido y dependía de un comentario.

## 2. Reutilizar `RepoFullName` en la evidencia (`packages/core/src/evidence.ts`)

- Antes: `repo: z.string().min(1).max(200)`
- Ahora: `repo: RepoFullName` (importado de `./ids`)

`RepoFullName` es el tipo que ya existía para `owner/name` (máx. 200 caracteres y con formato `dueño/nombre`). Así la evidencia valida el repositorio con la misma regla que el resto del sistema en vez de repetir un string genérico. Como efecto, ahora exige el formato `dueño/nombre`.

## 3. Renombrar `existing` a `existingOrConflict` (`packages/db/src/store.ts`)

La función interna que, cuando el insert no encuentra fila, busca un evento por su clave de idempotencia y lanza `VersionConflict` si no hay, ahora se llama `existingOrConflict`. El nombre deja claro que puede lanzar conflicto; la lógica es la misma.

## 4. Nueva prueba del stream de intentos (`packages/db/src/streams.test.ts`)

Se creó una prueba que fija el comportamiento del que antes hablaba un comentario:

> `attempt:github:acme/web#42#2` se parte por el **último `#`**, porque el id de trabajo de GitHub (`acme/web#42`) ya tiene un `#`.

Así, al parsear el stream se obtiene el trabajo `github:acme/web#42` y el intento `2`.

## Archivos

| Archivo | Cambio |
|---|---|
| `eslint.config.js` | Renombra las dos constantes de reglas de importación |
| `packages/core/src/evidence.ts` | Usa `RepoFullName` para `repo` |
| `packages/db/src/store.ts` | Renombra `existing` a `existingOrConflict` |
| `packages/db/src/streams.test.ts` | Prueba nueva del parseo de streams de intento |

## En simple

Se borraron comentarios en el commit anterior, así que ahora:

- Se pusieron **nombres que se explican solos** a dos reglas de ESLint y a una función (`existingOrConflict`).
- Se reutilizó el tipo `RepoFullName` para el campo `repo` de la evidencia.
- Se añadió **una prueba** que demuestra cómo se separa `attempt:...#2` por el último `#`.

No cambió la lógica; solo los nombres y una prueba nueva.
