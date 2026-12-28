# Cambio 31: `decideSignIn`, regla de inicio de sesión solo para el dueño

Commit: `bd03cd32` — *feat(core): decideSignIn, the owner-only sign-in rule*.

## Qué se añadió

Nuevo módulo **`packages/core/src/sign-in.ts`** (exportado desde `packages/core/src/index.ts`) con la decisión de quién puede iniciar sesión:

```ts
export const OWNER_LOGIN_SETTING = "FACTORY_OWNER_GITHUB_LOGIN";
```

### `decideSignIn({ githubLogin, ownerLogin })`

Devuelve `{ kind: "allow", role: "owner" }` o `{ kind: "refuse", refusal }`:

- **Sin dueño configurado** (`undefined`, vacío o solo espacios) → rechaza a **todos** con motivo `owner_not_configured` y la variable que falta (`FACTORY_OWNER_GITHUB_LOGIN`).
- **El login coincide con el dueño** (ignorando mayúsculas y espacios sobrantes) → permite como `owner`.
- **Cualquier otro login** → rechaza con `not_invited`, guardando el `githubLogin`.

### `describeRefusal(refusal)`

Convierte el rechazo en un texto legible:

- `not_invited`: "The GitHub account `<login>` is not invited to this factory."
- `owner_not_configured`: "No owner is configured. Set `FACTORY_OWNER_GITHUB_LOGIN` to the owner's GitHub login."

### Pruebas (`packages/core/src/sign-in.test.ts`)

Cubren: dueño permitido, mayúsculas/espacios en el login (varios casos), otros usuarios rechazados como no invitados, dueño sin configurar (también rechaza login vacío), y que `describeRefusal` nombre la cuenta o la variable faltante.

## Traducción

Se tradujeron al español los comentarios JSDoc nuevos de `sign-in.ts`.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test packages --timeout 30000` con `SKIP_DB_TESTS=1` → **516 pasan, 42 omitidas, 0 fallan**.

## En simple

Se creó la regla de **quién puede entrar**: solo el **dueño** configurado en `FACTORY_OWNER_GITHUB_LOGIN` (sin distinguir mayúsculas). Si no hay dueño configurado, **nadie entra** y se indica qué variable falta; si entra otra cuenta, se rechaza como **no invitada**.
