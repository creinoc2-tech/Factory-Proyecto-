# Cambio 111: guardar la política devuelve la revisión escrita y el formulario la adopta

Este cambio hace que, al guardar la política de un repositorio, la respuesta incluya la política y la revisión que realmente quedaron guardadas, y que el formulario use esos datos en lugar de esperar a un refresco.

## 1. Qué problema resuelve

El formulario de política envía la revisión con la que cargó los campos. Un guardado puede rechazarse como obsoleto si la revisión no coincide.

Antes, tras guardar, el formulario dependía de un refresco posterior para tener la revisión nueva. Eso fallaba cuando el servidor guardaba una política normalizada (por ejemplo, un tope escrito como `03` se guarda como `3`): el formulario seguía mostrando `03` y un segundo guardado podía rechazarse como `stale`.

Ahora la propia respuesta del guardado trae la política y la revisión escritas.

## 2. Qué devuelve la base de datos (`setRepoPolicy`)

`setRepoPolicy` devuelve el estado del intento:

| Estado | Significado |
|---|---|
| `changed` | Se guardó una política distinta con una revisión nueva. |
| `unchanged` | La política enviada ya era la vigente. |
| `repeated` | La misma petición ya se había procesado antes (idempotencia). |
| `stale` | La revisión enviada ya no era la actual; alguien guardó antes. |
| `not_registered` | El repositorio no está registrado. |

Junto con el estado devuelve la política vigente y su revisión, leída bajo bloqueo cuando corresponde.

## 3. Qué devuelve la acción web

`policy-action.ts` traduce ese resultado a `saved` o `unchanged` con `policy` y `revision`, para que la interfaz adopte exactamente lo que quedó guardado.

## 4. Qué hace el formulario

`repo-policy-form.tsx` escucha la respuesta de la acción. Cuando es `saved` o `unchanged`, rellena los campos con `result.policy` y adopta `result.revision`. Así un valor normalizado por el servidor (como `03` → `3`) queda en el formulario y el siguiente guardado usa la revisión correcta.

## 5. Archivos

| Archivo | Qué hace |
|---|---|
| `packages/db/src/repos.ts` | `setRepoPolicy` devuelve estado, política vigente y revisión. |
| `apps/web/src/app/(dashboard)/repos/policy-action.ts` | Devuelve `saved`/`unchanged` con política y revisión. |
| `apps/web/src/components/repos/repo-policy-form.tsx` | Adopta la política y revisión devueltas por el guardado. |
| `apps/web/src/components/repos/repo-forms.test.tsx` | Prueba que un tope escrito como `03` se guarda y adopta como `3` sin quedar obsoleto. |
| `packages/db/src/repos.test.ts`, `policy-action.test.ts`, `job-progress.test.ts`, `slots.test.ts` | Pruebas actualizadas al nuevo contrato. |

## 6. Estado en este sistema

- El cambio ya estaba presente en el sistema; no se aplicó código nuevo.
- Se comprobó con la prueba dirigida: `bun test apps/web/src/components/repos/repo-forms.test.tsx --timeout 30000` — 6 pasan, 0 fallan. Las pruebas de base de datos quedan para un entorno con Postgres.

## En simple

Al guardar la política, la respuesta ya incluye la política y la revisión que el servidor guardó de verdad. El formulario las adopta en el acto, evitando rechazos por revisión obsoleta cuando el servidor normaliza algún valor.
