# Cambio 40: volver a comprobar el dueño en cada petición

Commit: `8a3a9998` — *feat(web): re-check the owner on every request*.

## Problema

La regla del dueño solo se ejecutaba **al iniciar sesión**. Si el operador cambiaba el dueño, el dueño anterior conservaba su **sesión sin expirar** y seguía entrando hasta que caducara.

## Solución

Ahora se vuelve a decidir **en cada petición**:

- **`checkOwner`** (en `auth.ts`) repite la misma regla con la configuración y la vinculación actuales, usando el **id y login de GitHub guardados** del usuario.
- Si se rechaza, se **borran todas las sesiones** de ese usuario.
- Un **proxy** lo ejecuta en **todas las rutas** salvo una lista corta de públicas, así que una página nueva queda protegida por defecto.
- Las páginas y acciones leen al dueño con **`requireOwner()`**.
- El **lint** impide llamar a `getSession` fuera de `auth.ts`.

## Cambios por archivo

### `apps/web/src/auth.ts`

- **`UNKNOWN_ACCOUNT`**: identidad vacía (`{ id: "", login: "" }`) cuando GitHub no dio datos; su login vacío nunca coincide con el dueño, así que siempre se rechaza.
- **`authorizeOwner`**: ahora registra un aviso `"owner refused"` con el motivo, el id y el login cuando rechaza.
- **`OwnerCheck`**: `{ kind: "owner"; user }` | `{ kind: "signed_out" }` | `{ kind: "refused"; refusal }`.
- **`deniedPath(check)`**:
  - sin sesión → `/sign-in`;
  - rechazado → `/sign-in/error?error=<motivo>`.
- **`createAuth`** devuelve la instancia de Better Auth con **`checkOwner`** añadido:
  1. lee la sesión (`getSession`);
  2. si no hay → `signed_out`;
  3. busca en `accounts` el id de GitHub del usuario;
  4. arma la cuenta con ese id y el `githubLogin` guardado;
  5. llama a `authorizeOwner`;
  6. si permite → `owner`; si no, **borra todas las sesiones** (`deleteUserSessions`) y devuelve `refused`.

### `apps/web/src/proxy.ts` (nuevo)

- `PUBLIC_PATHS`: `/sign-in…`, `/api/auth/…` y `/api/health`.
- `isPublicPath(pathname)` comprueba si la ruta es pública.
- `proxy(request)`: deja pasar las públicas; en el resto llama a `checkOwner` y redirige a `deniedPath` si no es el dueño.
- `config.matcher` excluye `_next/static`, `_next/image` y `favicon.ico`.
- Es el equivalente al antiguo `middleware` en Next.js 16.

### `apps/web/src/owner.ts` (nuevo)

- **`requireOwner()`**: llama a `checkOwner(await headers())`; si no es el dueño, `redirect(deniedPath(check))`; si lo es, devuelve `{ id, githubLogin }`.

### Páginas y acciones

- **`app/page.tsx`**: usa `requireOwner()` en vez de `getSession` + redirect, y muestra `owner.githubLogin`.
- **`app/actions.ts`**: `signInWithGitHub` se muda; `signOut` exige `requireOwner()` antes de cerrar sesión.
- **`app/sign-in/actions.ts`** (nuevo): contiene `signInWithGitHub`.
- **`app/sign-in/page.tsx`**: importa la acción desde `./actions`.
- **`app/sign-in/error/page.tsx`**: el texto de `owner_account_mismatch` es fijo (ya no llama a `describeRefusal`, porque en esa página no hay login).

### `eslint.config.js`

- Regla `no-restricted-syntax`: prohíbe `MemberExpression[property.name='getSession']` en `apps/web/src/**` salvo `auth.ts` y los tests. El mensaje (`ONE_GATE`) indica que las páginas deben usar `requireOwner()`.

## Pruebas

### `apps/web/src/auth.test.ts`

- **`deniedPath`**: sin sesión → `/sign-in`; rechazo → `/sign-in/error?error=owner_account_mismatch`.
- Nuevo bloque **"the per-request owner check"** con base de datos:
  - la sesión del dueño pasa y lo nombra;
  - sin sesión → `signed_out`;
  - tras cambiar el dueño configurado, la siguiente petición del antiguo dueño se rechaza (`not_invited`) y **sus 2 sesiones quedan en 0**; luego ya es `signed_out`;
  - si la cuenta de GitHub de la sesión ya no es la vinculada → `owner_account_mismatch` y se borran las sesiones;
  - una sesión anterior a la vinculación vuelve a vincular al dueño.

### `apps/web/src/proxy.test.ts` (nuevo)

- `/sign-in`, `/sign-in/error`, `/api/auth/callback/github` y `/api/health` pasan sin sesión.
- `/`, `/jobs`, `/sign-in-later`, `/api/healthz`, `/api/jobs` y `/api/auth` quedan protegidas.

## Traducción

Se tradujeron al español los JSDoc nuevos de `auth.ts`, `owner.ts` y `proxy.ts`.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages --timeout 30000` con `SKIP_DB_TESTS=1` → **549 pasan, 64 omitidas, 0 fallan**.
- Con el Postgres local: `bun test apps/web/src/auth.test.ts apps/web/src/proxy.test.ts --timeout 60000` → **33 pasan, 0 fallan**.

## En simple

Antes, si dejabas de ser el dueño, tu sesión seguía abierta. Ahora **cada petición vuelve a comprobar quién eres**: si ya no eres el dueño, se te borran todas las sesiones y te mandan a la página de error. Solo quedan libres el login, las rutas de Better Auth y `/api/health`.
