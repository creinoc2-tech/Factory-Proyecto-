# Cambio 122: merge de `origin/main` en `fix/web-qa3-settings`

Commit: `9fe83801325c2928ae1ab7e650bd96d0652d6ad0` - *Merge origin/main into fix/web-qa3-settings*.

Este cambio es el merge que incorpora a la rama de ajustes web (`fix/web-qa3-settings`) los cambios que ya estaban en `main`.

## 1. Qué incluye

El merge toca los mismos bloques de `main` que el cambio 121:

- Navegación, panel y resumen de la lista de trabajos (`open-job.ts`, `jobs-workspace.tsx`, `jobs-summary.tsx`, etc.).
- Actividad e Inbox, incluidos controles de acceso para dueños (`activity-list.tsx`, `inbox-*`).
- Ajustes de Health, board, Home, not-found y paleta.
- Cambios en `packages/db/src/activity.ts` y `packages/db/src/job-list.ts`.
- Actualizaciones de documentación de verificación y convenciones.

## 2. Estado en este sistema

- Este merge no es ancestro directo de `HEAD`, pero su contenido ya está cubierto por los merges posteriores y por los cambios de la rama de ajustes ya presentes (108, 114, 115, 116, entre otros).
- Se comprobó que los archivos clave que introduce o actualiza (`open-job.ts`, `drop-param.tsx`, `not-found-copy.ts`, `jobs-workspace.tsx`, etc.) existen y contienen los cambios en el árbol actual.
- No se aplicó código nuevo para no pisar traducciones, DeepSeek ni los cambios posteriores.
- Se creó este resumen adaptado a la convención de los cambios 3–10.

## En simple

Es un merge para poner al día la rama de ajustes web con `main`. Ese contenido ya está presente en el sistema mediante los merges y cambios posteriores, así que no hubo que añadir código.
