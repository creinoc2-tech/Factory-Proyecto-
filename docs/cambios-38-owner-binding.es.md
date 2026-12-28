# Cambio 38: `owner_binding`, la cuenta de GitHub del dueño

Commit: `0394fd82` — *feat(db): owner_binding, the one GitHub account the owner login is bound to*.

## Qué se hizo

Se añade la tabla **`owner_binding`** en la base de datos: guarda **una sola fila** con la cuenta de GitHub a la que quedó vinculado el login del dueño en su **primer inicio de sesión**.

### Por qué

- En GitHub, un **login** (`octocat`) se puede **reasignar** a otra persona si se renombra o se libera.
- El **id** de GitHub no cambia nunca.
- Por eso se guarda el id: aunque el login cambie de dueño, la sesión sigue atada a la misma cuenta real.

### `packages/db/src/schema.ts`

```ts
export const ownerBinding = pgTable(
  "owner_binding",
  {
    singleton: boolean("singleton").primaryKey().default(true),
    githubId: text("github_id").notNull(),
    githubLogin: text("github_login").notNull(),
    boundAt: timestamp("bound_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("owner_binding_one_row", sql`${t.singleton}`)],
);
```

- **`singleton`**: clave primaria booleana con valor por defecto `true`. Al ser la PK, solo puede existir **una fila**.
- **`owner_binding_one_row`**: restricción `CHECK` que exige que `singleton` sea verdadero; impide meter una segunda fila con `false`.
- **`github_id`** y **`github_login`**: la cuenta guardada.
- **`bound_at`**: cuándo se vinculó.

### Migración

- `packages/db/drizzle/0003_owner_binding.sql`: crea la tabla con la PK, el `CHECK` y los valores por defecto.
- `packages/db/drizzle/meta/0003_snapshot.json` y `_journal.json`: snapshot y entrada 3 del journal de Drizzle.

### Pruebas (`packages/db/src/migrations.test.ts`)

- El `describe` pasa a llamarse `migrations`.
- Nueva prueba `owner_binding holds at most one row`:
  - inserta una fila (`octocat`);
  - una segunda inserción normal falla por la **PK** (`owner_binding_pkey`);
  - una segunda fila con `singleton: false` falla por el **CHECK** (`owner_binding_one_row`);
  - la fila original sigue intacta.

Es una prueba de base de datos (`describeDb`), así que se omite con `SKIP_DB_TESTS=1`.

## Traducción

Se tradujo al español el JSDoc nuevo de `ownerBinding` en `schema.ts`.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages --timeout 30000` con `SKIP_DB_TESTS=1` → **533 pasan, 53 omitidas, 0 fallan**.
- La prueba de base de datos `owner_binding holds at most one row` se quedó esperando una conexión del pool en este entorno Windows y expiró a los 60 s (no es un fallo de la lógica). Se validó a mano con el Postgres local:
  - `bun -e "… migrate(…)"` aplica la migración 0003;
  - `insert` normal de una fila → OK;
  - segunda fila → error de PK `owner_binding_pkey`;
  - fila con `singleton = false` → error del CHECK `owner_binding_one_row`;
  - `select` → solo queda la fila original (`octocat`).

## En simple

Se creó una tabla con **una fila única** que recuerda **qué cuenta de GitHub es el dueño**, guardando su **id** (que no cambia) y su login. Así nadie puede hacerse pasar por el dueño aunque el login se reasigne en GitHub.
