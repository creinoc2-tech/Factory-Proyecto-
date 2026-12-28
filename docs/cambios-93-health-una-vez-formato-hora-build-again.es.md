# Cambio 93: fix(web): health dice cada cosa una vez, en un solo formato de hora, y Build again muestra que está iniciando

Commit: `21dcd450` - *fix(web): health says each thing once, in one time format, and build again shows it is starting*.

## Qué se hizo

- **Build again:** nuevo `BuildAgainButton` en `apps/web/src/components/health/build-again-button.tsx`; usa `useFormStatus` para deshabilitar el botón, marcarlo con `aria-busy` y mostrar `Starting…` mientras arranca el build, evitando un segundo envío. `BaseSnapshotCard` lo usa en lugar del botón simple.
- **Gráfico de builds:**
  - `build-bars.tsx` formatea la hora de inicio en UTC con `formatUtc(...)` en vez de `toLocaleString`.
  - Las teclas ←, →, Home, End y Esc se leen del registro de atajos (`KEYS.builds` en `shortcuts.ts`), así que aparecen en el panel `?` bajo `Health build chart`.
- **Health sin repeticiones:**
  - `health/page.tsx`: el estado del webhook solo muestra su frase para `here`; los demás estados son un motivo del check. El detalle de Provider connections sin hora guardada ya no imprime la línea `Updated`.
  - `health-console.tsx`: `updated` acepta `null`; la fila muestra `–` y el detalle omite `Updated`.
  - `health.ts`: el mensaje de reconcile nombra el `Render Cron Job` (mayúsculas de nombre propio).
- **Documentación de verificación:** actualizados `.claude/skills/verify/features/health.md` y `base-snapshot.md` con el nuevo comportamiento.

## Archivos principales

- `apps/web/src/app/(dashboard)/health/page.tsx`
- `apps/web/src/components/health/build-again-button.tsx`
- `apps/web/src/components/health/build-bars.tsx`
- `apps/web/src/components/health/health-console.tsx`
- `apps/web/src/components/base-snapshot-card.tsx`
- `apps/web/src/components/palette/shortcuts.ts`
- `packages/core/src/health.ts` y `health.test.ts`

## Traducción

Se tradujeron los comentarios/JSDoc nuevos de este commit en `health/page.tsx`, `health-console.tsx` y `build-again-button.tsx`, manteniendo identificadores y código en inglés. Las habilidades de verificación de `.claude/skills/verify/` no tienen versión `.es.md`; se conservó su actualización en inglés.

## Comprobación

- `bun run typecheck` — OK.
- `bun run lint` — OK.
- `bun test packages/core/src/health.test.ts --timeout 30000` — **17 pasan, 0 fallan** (39 expectativas).
