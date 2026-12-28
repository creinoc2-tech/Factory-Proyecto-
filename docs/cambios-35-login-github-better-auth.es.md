# Cambio 35: iniciar sesión con GitHub mediante Better Auth

Commit: `ecf962e8` — *feat(web): sign in with GitHub through Better Auth*.

## Qué se añadió

Por fin se conecta **Better Auth 1.7.27** para iniciar sesión con **GitHub** en la web (`apps/web`).

### Configuración de auth (`apps/web/src/auth.ts`)

- `authConfig(env)` lee las variables obligatorias: **`BETTER_AUTH_SECRET`**, **`BETTER_AUTH_URL`**, **`GITHUB_CLIENT_ID`**, **`GITHUB_CLIENT_SECRET`**. Si falta alguna, el error dice cuáles. `FACTORY_OWNER_GITHUB_LOGIN` es opcional: si no está, se rechaza el login (no se rompe).
- `createAuth(config, database)` crea Better Auth con:
  - adaptador **Drizzle** sobre Postgres (`schema.authTables`);
  - proveedor social **GitHub** (solo scopes `read:user user:email`), con `overrideUserInfoOnSignIn` y `mapProfileToUser` guardando el **`githubLogin`** real;
  - **`validateUserInfo`**: antes de crear usuario/cuenta/sesión aplica **`decideSignIn`** al login que devuelve GitHub. Si rechaza, devuelve el error (`not_invited` / `owner_not_configured`) y **no guarda nada**;
  - **`disabledPaths: ["/update-user"]`**: el usuario no puede cambiar su `githubLogin` mostrado;
  - `onAPIError.errorURL = "/sign-in/error"` y plugin `nextCookies()`.
- `auth()` crea la instancia una sola vez y **lee el entorno en el primer uso**, para que `next build` funcione sin variables de auth.

### Rutas y acciones

- **`/api/auth/[...all]`**: expone el handler de Better Auth (GET y POST).
- **`apps/web/src/app/actions.ts`**: server actions `signInWithGitHub` (redirige a la URL de autorización de GitHub) y `signOut` (cierra sesión y vuelve a `/sign-in`).
- **`/sign-in`**: página con el botón **"Sign in with GitHub"**.
- **`/sign-in/error`**: explica los rechazos (`not_invited`, `owner_not_configured`) o cualquier otro fallo.
- **`/`**: ahora **exige sesión** (si no hay, redirige a `/sign-in`), muestra **"Signed in as `<githubLogin>`"**, el botón de cerrar sesión y el número de migraciones.
- **`/api/health`** sigue siendo público.

### Dependencias

`apps/web/package.json` añade `@factory/core`, **`better-auth` 1.7.27** y `drizzle-orm`; actualizado `bun.lock`.

### Pruebas (`apps/web/src/auth.test.ts`)

- `authConfig`: informa todas las variables faltantes y deja opcional el login del dueño.
- Con Postgres y un GitHub simulado (`fakeGitHub`):
  - pide a GitHub solo `read:user user:email` con el client id y callback correctos;
  - el dueño obtiene sesión con su `githubLogin` (sin importar mayúsculas);
  - `POST /api/auth/update-user` devuelve **404** y no cambia el `githubLogin`;
  - otro usuario va a `/sign-in/error?error=not_invited` y **no deja usuario ni sesión**;
  - si cambia el dueño configurado, el antiguo dueño es rechazado;
  - sin dueño configurado, rechaza con `owner_not_configured` y no crea nada.

Se usa `describeDb`, así que las pruebas con base de datos se omiten con `SKIP_DB_TESTS=1`.

## Traducción

Se tradujo al español el comentario nuevo de `auth.ts`.

## Comprobación

- `bun install` → instala las dependencias nuevas.
- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages --timeout 30000` con `SKIP_DB_TESTS=1` → **530 pasan, 50 omitidas, 0 fallan**.
- Con el Postgres local temporal: `bun test apps/web/src/auth.test.ts --timeout 60000` → **8 pasan, 0 fallan** (incluye los flujos de login, rechazo y bloqueo de `/update-user`).
- `bun run build:web` → build correcto sin variables de auth (se leen en el primer uso).

## En simple

Ya existe el **login con GitHub usando Better Auth**:

- `/sign-in` muestra el botón.
- GitHub devuelve el login y la regla del dueño decide si entra.
- Si entra, se crea su sesión y `/` lo saluda; si no, va a la página de error y **no se guarda nada**.
- El usuario no puede falsear su login de GitHub y `/api/health` sigue abierto.
