# Cambio 106: mensaje claro cuando falla la configuración del webhook

Este cambio corrige el texto que muestra la página de configuración de la GitHub App cuando una tarea de configurar o rotar el webhook falla.

## 1. Qué problema resuelve

Una ejecución de la tarea puede fallar **después** de sellar y guardar el secreto nuevo. Por eso, tras un fallo el mensaje no debe afirmar qué secreto tiene GitHub en ese momento (ni el nuevo ni el anterior).

Antes el texto podía asegurar cuál secreto conservaba GitHub; ahora el mensaje es neutral y pide volver a intentarlo.

## 2. Qué cambió

- `webhook-copy.ts`: cuando el resultado de la ejecución es un fallo (`failed`), el mensaje ahora explica que el webhook no quedó configurado, muestra el motivo, y avisa que GitHub puede seguir firmando con el secreto anterior hasta que la ejecución tenga éxito.
- `webhook-copy.test.ts`: se actualizó la expectativa para cubrir ese caso y dejar explícito que un fallo no afirma qué secreto conserva GitHub.

## 3. Archivos

| Archivo | Qué hace |
|---|---|
| `apps/web/src/app/(dashboard)/setup/github-app/webhook-copy.ts` | Cambia el texto del resultado fallido para no prometer qué secreto tiene GitHub. |
| `apps/web/src/app/(dashboard)/setup/github-app/webhook-copy.test.ts` | Prueba el mensaje neutral ante un fallo. |

## 4. Estado en este sistema

- El cambio ya estaba presente en el sistema; no se aplicó código nuevo.
- Se comprobó con la prueba dirigida: `bun test apps/web/src/app/(dashboard)/setup/github-app/webhook-copy.test.ts --timeout 30000` — 3 pasan, 0 fallan.

## En simple

Si la configuración del webhook falla, la página ya no dice qué secreto tiene GitHub; solo indica que no se configuró, da el motivo y sugiere intentar de nuevo, advirtiendo que GitHub podría seguir usando el secreto anterior.
