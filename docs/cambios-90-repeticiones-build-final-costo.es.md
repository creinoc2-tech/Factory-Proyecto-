# Cambio 90: docs: the step 5 reruns on the final build and the final cost

Commit: `bcd183fa` — *docs: the step 5 reruns on the final build and the final cost* (solo documentación).

## Qué se hizo

Actualiza la sección **S6 (paso 5)** de `docs/spikes/02-live-results.md`:

- **Alcance de las comprobaciones 1–4**: aclara que se hicieron sobre la rama `phase-1-turn` en `9653581` (sobre `phase-1-driver` en `2bc08d3`).
- **Nueva sección «Reruns on the final build»**: tras los arreglos de revisión, la comprobación 2 se repitió en `27d4d91` (muerta tras el lote con el seq 20, intento 2 arrancó a las 16:47:06.7, auditoría pasada, 26 líneas) y la comprobación 1 en `875caa4` (auditoría pasada, 26 líneas).
- **Costo final actualizado**: pasa de 8 a **10 turnos** (por las dos repeticiones); 10 sandboxes de trabajo, **16,4 minutos** de sandbox; Anthropic: 10 turnos Haiku, **$0,0313**; todos los sandboxes terminados por su auditoría.

## Traducción

Se actualizó `docs/spikes/02-live-results.es.md` con los nuevos datos y la sección de repeticiones.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **728 pasan, 142 omitidas, 24 fallan y 1 error** (baseline de Windows; sin cambios de código en este commit).

## En simple

Solo documentación: añade que se repitieron dos pruebas del paso 5 sobre la build final y actualiza el costo total a 10 turnos / $0,0313.
