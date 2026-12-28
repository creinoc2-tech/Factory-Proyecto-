# Cambio 42: nombres que dicen lo que hacen y sin cuenta vacía

Commit: `80207410` — *refactor: name the owner check for what it does, drop the empty-account stand-in*.

## Qué se hizo

Refactor sin cambio de comportamiento, salvo un caso nuevo de error:

- **`checkOwner` → `enforceOwner`**: la función también **borra sesiones**, así que no es solo una comprobación; el nombre dice que *aplica* la regla.
- **`replaceBinding` → `compareAndSetBinding`**: deja claro que la escritura es **condicional**.
- Se elimina **`UNKNOWN_ACCOUNT`** (la cuenta vacía de relleno). Ahora, si el perfil de GitHub no trae id y login, se rechaza con **`github_profile_invalid`** en vez de pasar un login vacío que casualmente no coincide con el dueño.
- Se borran los comentarios que los nuevos nombres ya explican.

## Cambios por archivo

### `apps/web/src/auth.ts`

- Desaparece `UNKNOWN_ACCOUNT`.
- En `validateUserInfo`: si no hay cuenta de GitHub válida →
  `{ error: "github_profile_invalid", errorDescription: "GitHub returned no account id and login." }`.
- `enforceOwner`: si el usuario no tiene cuenta de GitHub en `accounts`, se rechaza directamente como `not_invited` (antes usaba la cuenta vacía).
- El JSDoc de `authorizeOwner`, `compareAndSetBinding` y `enforceOwner` se elimina.

### `packages/core/src/sign-in.ts`

- Se quitan los JSDoc de `GitHubAccount` y `OwnerBinding`.
- `decideSignIn` usa `current` (la vinculación solo si se hizo bajo el login configurado actual) y conserva el mismo comportamiento.
- El JSDoc se reduce a: los logins de GitHub no distinguen mayúsculas.

### `packages/db/src/schema.ts`

- El comentario de `ownerBinding` se reduce a: en GitHub los logins se pueden reasignar; los ids no.

### `apps/web/src/owner.ts` y `apps/web/src/proxy.ts`

- Llaman a `enforceOwner`; se quitan sus JSDoc.

### `docs/architecture.md`

- `checkOwner()` → `enforceOwner()`.

## Traducción

Se actualizaron las traducciones afectadas en `sign-in.ts` y `schema.ts`, se quitaron las de los comentarios eliminados y se cambió `checkOwner` por `enforceOwner` en `docs/architecture.es.md`.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages --timeout 30000` con `SKIP_DB_TESTS=1` → **549 pasan, 64 omitidas, 0 fallan**.
- Con el Postgres local: `bun test apps/web/src/auth.test.ts apps/web/src/proxy.test.ts --timeout 60000` → **33 pasan, 0 fallan**.

## En simple

Se renombraron funciones para que su nombre explique lo que hacen (`enforceOwner` porque además borra sesiones, `compareAndSetBinding` porque la escritura es condicional) y se quitó la cuenta vacía de relleno: si GitHub no da id y login, ahora se rechaza claramente con `github_profile_invalid`. **El comportamiento es el mismo.**
