# Cambio 123: merge del PR #177 (`fix/web-qa3-overview`)

Commit: `9277c1c56499976fa58fd19e89d003ee87541e37` - *Merge pull request #177 from ski043/fix/web-qa3-overview*.

Este cambio es el merge del PR #177, que agrupa correcciones de navegación y presentación de la web: volver de un trabajo a pantalla completa mantiene la lista coherente, enlaces «Newer», y una regla única de títulos, radios y alturas de controles.

## 1. Qué incluye

- **Navegación de trabajos:** el reductor `open-job.ts` distingue las escrituras de URL hechas por el propio panel de una navegación externa (filtro, página nueva, Atrás), mantiene el trabajo correcto abierto y las filas contraídas en la página siguiente.
- **Actividad e Inbox:** Enter en actividad solo abre páginas solo-para-dueños si el rol puede abrirlas; mejoras de actividad e Inbox.
- **Ajustes visuales:** una sola regla de altura de controles, radios y títulos (`PageHeading`), y ajustes en Home, board, Health, not-found y paleta.
- **Base de datos:** `activity.ts` y `job-list.ts` alimentan la lista y la actividad actualizadas.
- **Documentación:** actualizaciones en `.claude/skills/verify/` y `docs/conventions.md`.

## 2. Archivos principales

| Archivo | Qué hace |
|---|---|
| `apps/web/src/components/jobs/open-job.ts` | Estado de navegación del panel de trabajos (escrituras propias vs. URL externas). |
| `apps/web/src/components/jobs/jobs-workspace.tsx`, `jobs-list.tsx`, `jobs-header.tsx`, `jobs-summary.tsx` | Panel, lista, cabecera y resumen vivo de trabajos. |
| `apps/web/src/app/(dashboard)/activity/page.tsx`, `apps/web/src/components/activity/activity-list.tsx` | Actividad y apertura de filas según permisos. |
| `apps/web/src/components/kit/drop-param.tsx`, `use-list-keys.ts` | Utilidades de navegación y capas/atajos. |
| `apps/web/src/components/not-found-copy.ts` | Detección de áreas solo para dueños. |
| `packages/db/src/activity.ts`, `packages/db/src/job-list.ts` | Consultas actualizadas. |

## 3. Estado en este sistema

- El merge es ancestro de `HEAD`; su contenido ya está presente en el árbol actual.
- No se aplicó código nuevo.
- Se creó este resumen adaptado a la convención de los cambios 3–10.

## En simple

El PR #177 corrigió la navegación de la lista y el panel de trabajos, el comportamiento de actividad/Inbox según permisos y unificó alturas, radios y títulos en el dashboard. Todo ya está integrado en el sistema.
