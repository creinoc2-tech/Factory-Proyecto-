# Cambio 58: decisiones del operador sobre despacho de PR, `turn_failed` y partes agrupadas

Commit: `af51f54d` — *docs: operator decisions on PR dispatch, turn_failed and coalesced parts*.

## Qué se hizo

Fue un cambio **solo de documentación** en `docs/turn-contract.md`: se cerraron cuatro decisiones del operador del 2026-11-24.

## Decisiones registradas

- **Despacho de PR:** `openPr` se despacha después de **cada** `turn.ended` con resultado `done`, aunque el agente no haya llamado a `request_pr`.
  - `pr.requested` ya no es compuerta; solo aporta título y cuerpo.
  - `pr.dispatched.request_seq`, `OpenPrInput.request_seq`, `pr_dispatched.requestSeq` y `TurnProgress.prRequestSeq` pasan a `number | null`.
  - Si no hay `pr.requested`, el PR usa el título del trabajo y un cuerpo que nombra el turno.
  - `openPr` recoge primero el conjunto de cambios:
    - diff **no vacío** → abre o actualiza el PR;
    - diff **vacío** → no abre nada y mueve el trabajo a `waiting` (`inferred:waiting:<turn>`).
  - La tabla de `nextTurnStep` ahora elige `dispatch_pr(prRequestSeq)` para cualquier turno `done` no despachado; se actualizó la prueba correspondiente para cubrir `done` sin `pr.requested`.
- **Causa `turn_failed`:** un driver muerto y cualquier otro resultado fallido mueven el trabajo con la causa `turn_failed` (etapas en trabajo → `failed`). `watchdog` queda para el cron de reconcile.
- **Diff vacío:** confirmado que `openPr` con diff vacío mueve el trabajo a `waiting`.
- **Línea de tiempo:** se mantienen partes de mensaje agrupadas de ~1 s y **no hay canal de tokens en vivo** en la Fase 1; un canal `live` seguiría siendo aditivo más adelante.

## Traducción

Se actualizó **`docs/turn-contract.es.md`** con los mismos cambios en la traducción (firmas, tabla de pasos, sección del paso 7, plan de pruebas y preguntas abiertas). No se tocó código.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **564 pasan, 83 omitidas, 2 fallan** por las mismas causas ambientales de Windows (WSL para `bash` y CRLF en `render.yaml`).

## En simple

Se dejaron escritas las decisiones: **todo turno `done` intenta abrir PR** (si no hay diff, el trabajo pasa a `waiting`), los fallos usan la causa **`turn_failed`**, y la línea de tiempo sigue con mensajes agrupados cada ~1 s sin canal de tokens en vivo. Solo documentación.
