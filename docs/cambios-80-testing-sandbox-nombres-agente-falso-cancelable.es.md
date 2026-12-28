# Cambio 80: nombres en `LocalSandboxApi` y agente falso con ritmo y cancelación

Commit: `60fbca0c` — *test(testing): sandbox names in LocalSandboxApi, a paced and cancellable fake agent*.

## Qué se hizo

Mejoras en las utilidades de prueba (`packages/testing`) para que los tests del flujo de turnos puedan simular sandboxes con nombre, listados filtrados y un agente ACP falso que responde a `session/cancel` y puede reproducir con retraso.

## Cambios principales

### `packages/testing/src/local-sandbox.ts`

- `create` guarda el `name` en un mapa por id y anota cada creación en `created` (orden de creación).
- `get` y `list` usan el nombre guardado; `terminate` lo borra.
- `list(input = {})` acepta `{ status?, name? }`: si `status` no incluye `"running"` devuelve vacío; filtra por nombre si se indica.
- `view(id)` lee el nombre del mapa en vez de recibirlo por parámetro.

### `packages/testing/src/fake-acp.ts`

- `replay(records, delayMs)`:
  - si recibe `session/cancel`, marca `cancelled` y responde al `prompt` abierto con `{ stopReason: "cancelled" }` (como Claude);
  - recuerda el id del `session/prompt` vivo y lo mapea desde la grabación;
  - entre cuadros de entrada respeta `delayMs` con un `setTimeout`;
  - se detiene en cuanto hay `cancelled`.
- El CLI lee `FAKE_ACP_DELAY_MS` (por defecto 0).

## Traducción

Se tradujeron los 3 comentarios nuevos/modificados de `fake-acp.ts` y `local-sandbox.ts`. Sin conflictos.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **719 pasan, 101 omitidas, 24 fallan y 1 error**, igual que en el 79 (las fallas son las limitaciones de Windows habituales).

## En simple

Se mejoraron las herramientas de prueba: los sandboxes falsos ahora recuerdan su nombre, se pueden filtrar al listar y el agente falso puede ir más lento y cancelarse cuando le llega un `session/cancel`.
