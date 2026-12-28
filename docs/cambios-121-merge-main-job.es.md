# Cambio 121: merge de `origin/main` en `fix/web-qa3-job`

Commit: `be41895711eb8e7e5bab5d999f0b7df748e2e747` - *Merge origin/main into fix/web-qa3-job*.

Este cambio es un merge que incorpora a la rama de correcciones de la página del trabajo los cambios que ya estaban en `main`.

## 1. Qué incluye

Al ser un merge amplio, reúne 42 archivos. Los bloques principales son:

- **Lista y panel de trabajos:** navegación al abrir un trabajo (`open-job.ts`), persistencia del panel, filtros y resumen vivo (`jobs-workspace.tsx`, `jobs-list.tsx`, `jobs-header.tsx`, `jobs-summary.tsx`).
- **Actividad e Inbox:** filas de actividad, enlaces solo para dueños y estados de Inbox (`activity-list.tsx`, `activity/page.tsx`, `inbox-*.tsx`).
- **Resto de la web:** ajustes de Health, board, Home, not-found, paleta y componentes de kit (`use-list-keys.ts`, `settings.tsx`).
- **Base de datos:** cambios en `packages/db/src/activity.ts` y `packages/db/src/job-list.ts` (listas de trabajos y actividad).
- **Documentación:** actualizaciones en `.claude/skills/verify/` y `docs/conventions.md`.

## 2. Archivos principales

| Archivo | Qué hace |
|---|---|
| `apps/web/src/components/jobs/open-job.ts` | Reductor que decide qué trabajo está abierto según las escrituras de URL del panel y las navegaciones externas. |
| `apps/web/src/components/kit/drop-param.tsx` | Utilidad de navegación para quitar parámetros de la URL. |
| `apps/web/src/components/not-found-copy.ts` | Textos y detección de áreas solo para dueños. |
| `apps/web/src/components/activity/*`, `apps/web/src/components/inbox/*` | Ajustes de actividad, Inbox y permisos por rol. |
| `apps/web/src/components/jobs/jobs-workspace.tsx`, `jobs-list.tsx`, `jobs-header.tsx`, `jobs-summary.tsx` | Navegación, panel y resumen de la lista. |
| `packages/db/src/activity.ts`, `packages/db/src/job-list.ts` | Consultas de actividad y lista de trabajos. |

## 3. Estado en este sistema

- El merge es ancestro de `HEAD`; su contenido ya está presente en el sistema.
- No se aplicó código nuevo.
- Se creó este resumen adaptado a la convención de los cambios 3–10.

## En simple

Es un merge que trajo a la rama de la página del trabajo los cambios recientes de `main`: navegación y panel de trabajos, actividad/Inbox, ajustes web y cambios de consultas en la base de datos. Todo eso ya está integrado en el sistema.
