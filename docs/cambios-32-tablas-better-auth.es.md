# Cambio 32: tablas de Better Auth

Commit: `31912a94` — *feat(db): Better Auth tables*.

## Qué se añadió

Se agregaron las **tablas de autenticación de Better Auth** en `packages/db/src/schema.ts`:

- **`users`**: `id`, `name`, `email` (único), `emailVerified`, `image`, **`githubLogin`** (`github_login`, el login de GitHub que muestra el panel), `createdAt`, `updatedAt`.
- **`sessions`**: `id`, `token` (único), `userId` (FK a `users` con borrado en cascada), `expiresAt`, `ipAddress`, `userAgent`, timestamps. Índice por `user_id`.
- **`accounts`**: `id`, `userId` (FK en cascada), `providerId`, `accountId`, tokens y expiraciones, `scope`, `password`, timestamps. Restricción única por `(provider_id, account_id)` e índice por `user_id`.
- **`verifications`**: `id`, `identifier`, `value`, `expiresAt`, timestamps. Índice por `identifier`.
- **`authTables`**: agrupación `{ user, session, account, verification }` para conectar los modelos con Better Auth.

Los nombres de columnas y propiedades siguen los de Better Auth para que su adaptador de Drizzle mapee directo.

## Migración Drizzle

Generada con `db:generate`:

- `packages/db/drizzle/0002_auth.sql`: crea las cuatro tablas, FKs, índices y restricciones únicas.
- `packages/db/drizzle/meta/0002_snapshot.json` y la entrada correspondiente en `_journal.json`.

## Traducción

Se tradujo al español el comentario JSDoc nuevo de `schema.ts`.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test packages --timeout 30000` con `SKIP_DB_TESTS=1` → **524 pasan, 40 omitidas, 0 fallan** (las pruebas de Postgres quedan omitidas).

## En simple

Se crearon las **tablas para guardar usuarios, sesiones, cuentas y verificaciones** que usará **Better Auth**, incluida la columna **`github_login`** en `users`. Viene con su migración Drizzle `0002_auth.sql`. Todavía no hay login funcionando; solo la base de datos preparada.
