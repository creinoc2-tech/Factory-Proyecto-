# Cambio 33: quitar la lista de motivos de rechazo sin usar

Commit: `21dd743d` — *refactor(core): drop the unused refusal-reason list*.

## Qué se hizo

Refactor pequeño en **`packages/core/src/sign-in.ts`** (solo 3 líneas eliminadas):

- Se quitó la constante **`REFUSAL_REASONS`** (`["not_invited", "owner_not_configured"]`), que no se usaba en ninguna parte.
- Se quitó el comentario JSDoc de `ownerLogin` (el tipo sigue igual: `string | undefined`).

No cambia ninguna lógica: `decideSignIn` y `describeRefusal` funcionan exactamente igual y las pruebas siguen pasando.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test packages --timeout 30000` con `SKIP_DB_TESTS=1` → **524 pasan, 40 omitidas, 0 fallan**.

## En simple

Se borró una lista de motivos de rechazo (**`REFUSAL_REASONS`**) que estaba definida pero **nadie usaba**, y un comentario sobrante. La regla de inicio de sesión queda igual; solo se limpió código muerto.
