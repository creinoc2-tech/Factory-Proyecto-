# Cambio 43: merge del login (PR #4)

Commit: `72d9bb57` — *Merge pull request #4 from ski043/phase-1-login*.

## Qué es

Es el **merge commit** que integra en `main` la rama `phase-1-login`, que contiene los commits **31 al 42** ya revisados:

- `bd03cd32`: regla de inicio de sesión owner-only (`decideSignIn`).
- `31912a94`: tablas de Better Auth y migración `0002_auth`.
- `21dd743d`: limpieza de `sign-in.ts`.
- `f6aa850f`: export `@factory/db/migrate`.
- `ecf962e8`: login con GitHub mediante Better Auth.
- `8f6a326b`: variables de auth en `render.yaml`.
- `00550fa7`: URL base desde `RENDER_EXTERNAL_URL` si falta `BETTER_AUTH_URL`.
- `0394fd82`: tabla `owner_binding`.
- `0750d784`: vincular el login del dueño a su id de GitHub.
- `8a3a9998`: recomprobar el dueño en cada petición.
- `66b7dc4e`: documentar la vinculación y la comprobación.
- `80207410`: renombrar funciones y quitar la cuenta vacía.

Padres:

- `f9593005`: merge anterior (PR #3, commit 30).
- `80207410`: punta de `phase-1-login` (commit 42).

## Cambios que entran en main

Respecto al `main` anterior entran **28 archivos** y unas **2.111 líneas añadidas** (7 borradas):

- `apps/web`: configuración de Better Auth, `enforceOwner`, `requireOwner`, proxy, páginas de login y error, acciones y pruebas.
- `packages/core`: `sign-in.ts` (regla del dueño) y sus pruebas.
- `packages/db`: tablas de auth y `owner_binding`, migraciones `0002` y `0003`, snapshot/journal y export de `migrate`.
- `render.yaml`: variables de autenticación.
- configuración: `apps/web/package.json`, `eslint.config.js`, `bun.lock`.
- documentación: `docs/architecture.md` y `prd.md`.

**No hay código nuevo respecto al commit 42**: el árbol resultante es exactamente el mismo. Solo es la fusión en `main`.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages --timeout 30000` con `SKIP_DB_TESTS=1` → **549 pasan, 64 omitidas, 0 fallan**.

## En simple

Es el **merge** que mete en `main` todo el **login** (commits 31–42): Better Auth con GitHub, la regla del dueño, la vinculación por id de GitHub y su comprobación en cada petición. No añade nada nuevo sobre el commit 42; solo lo integra en la rama principal.
