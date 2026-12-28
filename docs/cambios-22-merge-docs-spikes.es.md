# Cambio 22: merge de los resultados de spikes (PR #2)

Commit: `59f002cc` — *Merge pull request #2 from ski043/docs/spike-results*.

## Qué es

Es el **merge commit** que integra en `main` la rama `docs/spike-results`, que contiene los commits **19 y 20** (ya revisados): los resultados de las pruebas reales en Render y los ajustes a la documentación.

Padres:

- `fe387282`: merge anterior (fundación, commit 21).
- `ae0b5de2`: rama de documentación (commit 20).

## Cambios que entran en main

Solo documentación, sin cambios de código:

- **`docs/architecture.md`**: actualizado con lo confirmado en Render (reconexión y `exec`, snapshots, Claude por ACP, costos, `wss://`, estado de los spikes R1/R2/R3/R5/R6/R8).
- **`docs/spikes/02-live-results.md`**: nuevo documento con los resultados en vivo de S1 a S5.
- **`docs/tech-stack.md`**: Workflows usa **Bun** en producción.

El árbol resultante es el de la fundación (commit 21) más estos documentos; no se introduce lógica nueva.

## Traducción y documentación en español

Las traducciones y resúmenes en español de estos cambios ya se hicieron al revisar los commits 19 y 20:

- `docs/architecture.es.md`
- `docs/tech-stack.es.md`
- `docs/spikes/02-live-results.es.md`
- `docs/cambios-19-resultados-render.es.md`
- `docs/cambios-20-s4-workflows-bun.es.md`

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test packages --timeout 30000` con `SKIP_DB_TESTS=1` → **512 pasan, 37 omitidas, 0 fallan**.

## En simple

Es el **merge** que mete en `main` los documentos de los commits 19 y 20: los resultados de las pruebas en Render y la arquitectura actualizada. **No cambia código**; solo pone esos documentos en la rama principal.
