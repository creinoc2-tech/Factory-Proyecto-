# Cambio 120: el título de la página de un trabajo usa `PageHeading`

Commit: `f81add2663fbf66d53951a4dc8853205389c3b15` - *fix(web): the job page's title is its PageHeading*.

Este cambio hace que el encabezado de un trabajo utilice el mismo componente de título de página que el resto del dashboard.

## 1. Qué cambia en `PageHeading`

`apps/web/src/components/shell/page.tsx` define `PageHeading`, el `h1` de una página. Ahora acepta:

- `className`: clases para el `h1` cuando comparte fila con otros elementos (el título del trabajo va al lado de su chip de repo).
- `title`: texto al pasar el ratón.
- El contenedor exterior agrega `min-w-0` para que el título pueda truncarse dentro de una fila flexible.

## 2. Qué cambia en el encabezado del trabajo

`run-replay.tsx` reemplaza el `<h1>` propio del `Header` por `<PageHeading>` con las mismas clases de tamaño/truncado (`@max-md:line-clamp-2 @md:truncate`) y el `title` con el título completo. Así el título del trabajo mantiene el estilo y la semántica común de las páginas.

## 3. Archivos

| Archivo | Qué hace |
|---|---|
| `apps/web/src/components/shell/page.tsx` | `PageHeading` acepta `className` y `title`, y su contenedor usa `min-w-0`. |
| `apps/web/src/components/job/replay/run-replay.tsx` | Usa `PageHeading` en lugar del `h1` propio del encabezado del trabajo. |

## 4. Estado en este sistema

- El commit es ancestro de `HEAD`; el cambio ya está aplicado en ambos archivos.
- No se aplicó código nuevo.
- Se creó este resumen adaptado a la convención de los cambios 3–10.
- Comprobación relacionada: `bun test apps/web/src/components/job/replay/run-replay.test.tsx --timeout 30000` (incluida en la tanda de pruebas del lote).

## En simple

El título de la página de un trabajo ahora sale del mismo componente que usan las demás páginas del dashboard, manteniendo su tamaño, truncado y texto emergente.
