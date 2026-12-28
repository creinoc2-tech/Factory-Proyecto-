# Cambio 28: los slugs de Workflows llevan un sufijo aleatorio

Commit: `f7699d08` — *docs: Workflow slugs carry a random suffix*.

## Qué se hizo

Solo **documentación** (`docs/architecture.md`, 2 líneas añadidas en la sección §10). Se documentó que:

- Un **Blueprint** le asigna al servicio de Workflows un **slug con un sufijo aleatorio**; en el primer despliegue salió `factory-workflows-6r0b`.
- Por eso los nombres de tarea son **`<slug>/<task>`**.
- El servicio web **lee el slug desde la API de Render al arrancar**, nunca de un nombre fijo escrito en el código.

No cambia código ni configuración.

## Traducción

Se actualizó `docs/architecture.es.md` (§10) con el mismo párrafo.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test packages --timeout 30000` con `SKIP_DB_TESTS=1` → **512 pasan, 40 omitidas, 0 fallan**.

## En simple

Se añadió a la documentación que el slug de Workflows cambia porque Render le agrega un sufijo aleatorio; por eso las tareas se llaman `<slug>/<task>` y la web debe consultar el slug real a la API de Render, no suponerlo.
