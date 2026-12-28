# Cambio 23: contar las migraciones aplicadas

Commit: `be6ebc77` — *feat(db): count applied migrations*.

## Qué se hizo

Se añadió una función para **saber cuántas migraciones ha aplicado Postgres**, leyendo la propia tabla de control de Drizzle.

### Nuevo `packages/db/src/migrations.ts`

```ts
export async function migrationCount(db: Queryable): Promise<number> {
  const { rows } = await db.execute<{ n: number }>(sql`select count(*)::int as n from drizzle.__drizzle_migrations`);
  return rows[0]?.n ?? 0;
}
```

- Cuenta las filas de `drizzle.__drizzle_migrations` (el registro que crea Drizzle al migrar).
- Devuelve `0` si la consulta no trae fila.
- `::int` hace que Postgres devuelva un número manejable en JavaScript en vez de un `bigint` como texto.

### Cambio en las exportaciones (`packages/db/src/index.ts`)

- Se **quita** `migrate` del índice del paquete.
- Se **añade** `migrationCount`.

Motivo: `migrate` usa la URL de la carpeta de migraciones, que rompe el bundle de Next.js si algo importa `@factory/db`. Ahora `migrate` solo lo importan el CLI y las pruebas directamente desde `./migrate`; la web podrá leer el número de migraciones sin arrastrar el migrador.

### Prueba nueva (`packages/db/src/migrations.test.ts`)

- Crea una base de datos de prueba y corre `migrate`.
- Comprueba que `migrationCount` coincide con las entradas de `drizzle/meta/_journal.json`.
- Vuelve a ejecutar `migrate` y verifica que el número **no cambia** (no se cuentan dos veces).

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test packages --timeout 30000` con `SKIP_DB_TESTS=1` → la prueba nueva de Postgres queda omitida como el resto de pruebas de base de datos.

## En simple

Se agregó **`migrationCount`** para que la web pueda mostrar cuántas migraciones hay aplicadas en la base de datos. Además, `migrate` se sacó del índice del paquete `db` para que Next.js no se rompa al importarlo.
