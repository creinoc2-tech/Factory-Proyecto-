# Cambio 119: la tecla `F` abre el trabajo en pantalla completa también desde el sheet

Commit: `bc286388eacca9f61ad07712667ad57595c18938` - *fix(web): F opens the job full screen from the sheet too, now that 64rem and below get one*.

Este cambio permite usar la tecla `F` para llevar un trabajo a pantalla completa cuando se abrió dentro del sheet de pantallas angostas, no solo en el panel ancho.

## 1. Qué problema resuelve

Por debajo de 64rem el trabajo se abre en un sheet (una capa flotante). El manejador de atajos ignoraba las teclas cuando el foco estaba dentro de una capa, para no robarle las suyas a diálogos y menús. Por eso `F` no funcionaba dentro del sheet del trabajo.

## 2. Cómo se distingue el sheet del trabajo

- `JobPanel` marca el `SheetPopup` con `data-job-sheet=""`.
- `use-list-keys.ts` agrega `innermostLayer(target)`, que devuelve la capa abierta más cercana (omitendo las que están en animación de salida con `data-closed`).
- `jobs-workspace.tsx` (`usePanelKeys`) comprueba si la capa más interna es el sheet del trabajo (`hasAttribute("data-job-sheet")`). Si es así, deja pasar `F`; si hay otra capa dentro (diálogo, menú) o el foco está en otra parte, no.
- El botón `Full screen` del sheet ahora muestra `aria-keyshortcuts="F"` y la tecla `F` también como pista (oculta en pantallas muy angostas).

## 3. Archivos

| Archivo | Qué hace |
|---|---|
| `apps/web/src/components/jobs/job-panel.tsx` | Agrega `data-job-sheet` al sheet y muestra el atajo `F` en el botón de pantalla completa. |
| `apps/web/src/components/kit/use-list-keys.ts` | Agrega `innermostLayer` para saber qué capa contiene el foco. |
| `apps/web/src/components/jobs/jobs-workspace.tsx` | Permite `F` cuando la capa interna es el sheet del trabajo. |
| `apps/web/src/components/kit/use-list-keys.test.tsx` | Pruebas de `innermostLayer` y capas cerradas/abiertas. |
| `.claude/skills/verify/features/jobs-list.md` | Actualiza la documentación de verificación. |

## 4. Estado en este sistema

- El commit es ancestro de `HEAD`; los cambios ya están aplicados en los archivos actuales.
- No se aplicó código nuevo.
- Se creó este resumen adaptado a la convención de los cambios 3–10.
- Comprobación relacionada: `bun test apps/web/src/components/kit/use-list-keys.test.tsx --timeout 30000` (incluida en la tanda de pruebas del lote).

## En simple

En pantallas angostas el trabajo se abre en un panel flotante y antes la tecla `F` no hacía nada ahí. Ahora `F` también lleva ese trabajo a pantalla completa, salvo que haya un diálogo o menú abierto encima.
