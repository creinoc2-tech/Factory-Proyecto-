# Cambio 11: takeover es un flag del trabajo, no una causa de etapa

Este commit **solo modifica documentación** (`docs/architecture.md` y `docs/v1-port-map.md`). No cambia código.

## Qué se corrigió

Antes los documentos decían que `STAGE_TRANSITIONS` se ampliaba con causas `takeover` y `handback`. Ahora queda claro que:

- **`takeover` no es una causa de etapa ni un movimiento de etapa.**
- **Takeover es un flag en el trabajo** (`jobs.takeover_by` / `takeover_at`, ver §5.5 de la arquitectura).
- Las causas de etapa de la fábrica son las de `core` (incluida `ci_failed` para el bucle de corrección de CI); `handback` es un tipo de turno, no una causa de cambio de etapa.
- La tabla de transiciones usa `ci_failed` (de `pr` a `implementing`) y se elimina la causa legada `budget`.

## Archivos actualizados

- `docs/architecture.md` (original)
- `docs/v1-port-map.md` (original)
- `docs/architecture.es.md` (traducción actualizada)
- `docs/v1-port-map.es.md` (traducción actualizada)

## En simple

Solo se aclaró en la documentación que **"takeover" (cuando el dueño toma el control manual) no cambia la etapa del trabajo**: es una marca/flag en el trabajo. Las etapas siguen cambiando por las causas definidas en `stages.ts` (como `report`, `ci_failed`, `reclaim`, etc.).
