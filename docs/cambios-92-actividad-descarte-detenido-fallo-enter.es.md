# Cambio 92: fix(web): la actividad distingue una detención descartada de un fallo y oculta Enter en filas que un miembro no puede abrir

Commit: `f0e74b5a` - *fix(web): activity tells a dismissed stop from a failure, and hides Enter on rows a member cannot open*.

## Qué se hizo

1. **Distinguir una detención descartada de un fallo**
   - `apps/web/src/components/activity/activity-list.tsx`: `verbOf` ahora lee la clave del elemento descartado y usa `isStopKey` para reconocer si el fallo corresponde a una detención (`settleMoveId("stop", job, attempt)`).
   - Si es una detención muestra `dismissed the stopped job`; si es un fallo real, `dismissed the failure of`. Funciona con cualquier id de trabajo.
   - Se añadió exportación de `verbOf` para probarla.

2. **Ocultar la pista `Enter open` en filas sin destino**
   - `Row` recibe `noTarget` y marca el `<li>` con `data-no-target` cuando `targetOf(entry, role) === null`.
   - `apps/web/src/app/(dashboard)/activity/page.tsx`: la pista `Enter open` se oculta mediante CSS cuando la fila activa tiene `data-no-target`.

3. **Pruebas**
   - `apps/web/src/components/activity/activity-list.test.tsx`: prueba que `verbOf` distingue detenciones de fallos y preguntas para distintos ids de trabajo.

## Archivos principales

- `apps/web/src/app/(dashboard)/activity/page.tsx`
- `apps/web/src/components/activity/activity-list.tsx`
- `apps/web/src/components/activity/activity-list.test.tsx`

## Traducción

Se tradujeron los comentarios JSDoc nuevos o reemplazados de `activity-list.tsx` al español, manteniendo identificadores y código en inglés.

## Comprobación

- `bun run typecheck` — OK.
- `bun run lint` — OK.
- `bun test apps/web/src/components/activity/activity-list.test.tsx --timeout 30000` — **3 pasan, 0 fallan** (13 expectativas).
