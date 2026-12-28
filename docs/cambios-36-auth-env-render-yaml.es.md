# Cambio 36: variables de auth en `render.yaml`

Commit: `8f6a326b` — *feat: auth env in render.yaml*.

## Qué se hizo

Se completó la configuración del login en **`render.yaml`** y se actualizó la **documentación de arquitectura** (§4, §9 y §10). Sin cambios de código.

### `render.yaml` (servicio `factory-web`)

Nuevas variables de entorno:

- **`BETTER_AUTH_SECRET`**: `generateValue: true` (Render la genera).
- **`BETTER_AUTH_URL`**: valor fijo `https://factory-web-a78w.onrender.com` (la URL pública).
- **`GITHUB_CLIENT_ID`**: `sync: false` (se pone a mano).
- **`GITHUB_CLIENT_SECRET`**: `sync: false` (se pone a mano).
- **`FACTORY_OWNER_GITHUB_LOGIN`**: `sync: false` (se pone a mano; el login dueño que puede entrar).

### `docs/architecture.md`

- **§4 (tabla de datos)**: la fila de Better Auth ahora incluye `verifications` y la columna **`github_login`**, además de `role`.
- **§9 (seguridad)**: nuevo punto **"Who may sign in"** explicando que:
  - `decideSignIn()` decide con el login devuelto por GitHub;
  - corre dentro de `user.validateUserInfo`, así un rechazo **no crea usuario ni sesión**;
  - hasta que existan invitaciones, solo entra el login de `FACTORY_OWNER_GITHUB_LOGIN` (sin importar mayúsculas), y sin valor **no entra nadie**;
  - los scopes de OAuth son `read:user` y `user:email`, y el acceso a repos es de la GitHub App.
- **§10 (ejemplo de `render.yaml`)**: añadidas las mismas variables de auth con sus comentarios.

## Traducción

Se actualizó `docs/architecture.es.md` en las tres secciones (§4, §9 y §10) con los mismos cambios y comentarios en español.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages --timeout 30000` con `SKIP_DB_TESTS=1` → **530 pasan, 50 omitidas, 0 fallan**.

## En simple

Se agregaron a **`render.yaml`** las variables del login: la URL pública, el secreto que genera Render y las credenciales de la OAuth App de GitHub + el dueño, que se configuran a mano. También se documentó en arquitectura cómo funciona el permiso de entrada y qué variables hacen falta.
