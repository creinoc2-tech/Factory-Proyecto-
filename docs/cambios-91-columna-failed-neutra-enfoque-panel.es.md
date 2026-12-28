# Cambio 91: fix(web): la columna Failed se vuelve neutra para trabajos detenidos y volver a un panel enfoca su encabezado

Commit: `8751133b` - *fix(web): the board's failed column goes neutral for stopped jobs as the list does, and back to a panel focuses its heading*.

## Qué se hizo

1. **La columna Failed del tablero se vuelve neutra cuando solo hay trabajos detenidos**
   - Nuevo helper `failedToneOf(stopped, total)` en `apps/web/src/components/board/stage-meta.ts`.
   - Devuelve `text-muted-foreground` solo si hay trabajos mostrados, todos los del grupo están mostrados y todos están detenidos (`stageCause === "stop"` / `row.stopped`); si hay un fallo o trabajos fuera de la página, conserva el tono rojo de `STAGE_META.failed`.
   - `apps/web/src/components/board/column.tsx`: el icono de la columna Failed del tablero usa `failedToneOf`.
   - `apps/web/src/components/jobs/jobs-list.tsx`: el grupo Failed de la lista reemplaza su condición inline por `failedToneOf`, manteniendo el mismo comportamiento.

2. **Volver a un panel desde la página de un trabajo enfoca su encabezado**
   - En `apps/web/src/components/jobs/jobs-workspace.tsx`, abrir un trabajo guarda `jobsPanelShown: true` en `history.state`; los enlaces y visitas nuevas no llevan esa marca.
   - Al volver desde la página del trabajo, el workspace se monta con el panel abierto; `cameBackToPanel()` detecta la marca y un efecto actualiza la clave de foco para que el encabezado del panel reciba el foco, igual que al abrirlo con el teclado.

3. **Pruebas nuevas**
   - `apps/web/src/components/board/stage-meta.test.ts`: cubre `failedToneOf` con todos detenidos, mezcla de detenido y fallo, trabajos fuera de la página y lista vacía.

## Archivos principales

- `apps/web/src/components/board/stage-meta.ts`
- `apps/web/src/components/board/stage-meta.test.ts`
- `apps/web/src/components/board/column.tsx`
- `apps/web/src/components/jobs/jobs-list.tsx`
- `apps/web/src/components/jobs/jobs-workspace.tsx`

## Traducción

Se tradujeron los comentarios y JSDoc nuevos de este commit en `stage-meta.ts` y `jobs-workspace.tsx`, manteniendo identificadores y código en inglés. Se conservaron las traducciones vigentes del resto de archivos modificados.

## Comprobación

- `bun run typecheck` — sin errores (tras limpiar `.next` obsoleto).
- `bun run lint` — sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` — se canceló tras más de 17 minutos por los timeouts baseline de Windows; la suite completa ya estaba desbordada en duración.
- Pruebas dirigidas: `bun test apps/web/src/components/board apps/web/src/components/jobs --timeout 30000` — **47 pasan, 0 fallan** (6 archivos), incluida la nueva `stage-meta.test.ts`.
