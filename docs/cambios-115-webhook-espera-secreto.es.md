# Cambio 115: la tarjeta del webhook relee la página hasta que llega su secreto y avisa si no llega

Este cambio mejora la tarjeta **Webhook** de la página de configuración de la GitHub App para que, después de pulsar el botón, sepa cuándo quedó guardado el secreto nuevo y avise si la tarea no lo consigue.

## 1. Qué problema resuelve

Al configurar o rotar el webhook se inicia una tarea en segundo plano que sella un secreto y lo guarda. Antes, la tarjeta solo miraba si existía un secreto almacenado, así que una rotación podía parecer terminada antes de que el secreto nuevo estuviera realmente guardado.

## 2. Marca del secreto (`secretMark`)

La página calcula una **marca** corta del secreto almacenado: los primeros 12 caracteres de su hash SHA-256. Nunca expone el secreto; solo sirve para notar cuándo cambia.

- Si no hay secreto, la marca es `null`.
- Al pulsar el botón, el formulario envía la marca actual en un campo oculto (`mark`).
- La acción devuelve esa marca como `from` junto con el estado `started`.

## 3. Cuándo espera, cuándo termina y cuándo falla (`webhookRunNote`)

`webhookRunNote` compara la marca actual de la página con la marca `from` del inicio:

- **Cambió la marca** (o hay una marca nueva): la tarea ya guardó su secreto. Muestra `Secret rotated...` si era rotación o `Webhook configured...` si era la primera configuración.
- **No cambió y aún no pasó el tiempo:** sigue esperando. Mientras tanto, `LiveRefresh` relee la página periódicamente.
- **No cambió y pasó `WEBHOOK_WAIT_MS` (90 segundos):** deja de esperar y muestra un aviso de posible fallo indicando revisar los logs de workflows e intentar de nuevo.

## 4. La tarjeta y sus componentes

- `page.tsx` calcula `secretMark` y lo pasa a `WebhookSection`.
- `WebhookSection` se lo pasa a `WebhookButton` (campo oculto `mark`) y a `WebhookResult` (para comparar la marca nueva).
- `WebhookResult` usa `webhookRunNote`, muestra un estado `waiting`, `landed` o `late`, y activa `LiveRefresh` mientras espera.

## 5. Archivos

| Archivo | Qué hace |
|---|---|
| `apps/web/src/app/(dashboard)/setup/github-app/page.tsx` | Calcula la marca corta del secreto almacenado. |
| `apps/web/src/app/(dashboard)/setup/github-app/actions.ts` | Devuelve `from` con la marca enviada al iniciar. |
| `apps/web/src/app/(dashboard)/setup/github-app/webhook-copy.ts` | Agrega `WEBHOOK_WAIT_MS` y `webhookRunNote`. |
| `apps/web/src/app/(dashboard)/setup/github-app/webhook-copy.test.ts` | Pruebas de espera, llegada y tiempo agotado. |
| `apps/web/src/app/(dashboard)/setup/github-app/webhook-button.tsx` | Envía la marca y usa `webhookRunNote` con `LiveRefresh`. |
| `apps/web/src/app/(dashboard)/setup/github-app/webhook-section.tsx` | Agrega `secretMark` a `WebhookView` y lo pasa a los componentes. |
| `apps/web/src/github/hook-state.test.ts` | Ajusta el fixture de `WebhookView` con `secretMark`. |

## 6. Estado en este sistema

- Este diseño fue reemplazado por un commit posterior ya presente en el sistema: cada pulsación registra su resultado en la tabla `webhook_runs` bajo su `requestId`, y la página lee el resultado de su propia pulsación con `webhookRunOf`.
- En el código actual no existe `secretMark`; `WebhookState` usa `requestId` en su lugar y `webhookRunNote` recibe el resultado registrado (`configured`, `no_hook`, `failed`) además del estado de espera. Eso cubre el mismo objetivo sin revertir el diseño posterior.
- Por eso no se aplicó código nuevo del commit 115.
- Comprobación: `bun test apps/web/src/app/(dashboard)/setup/github-app/webhook-copy.test.ts --timeout 30000` — 3 pasan, 0 fallan. `hook-state.test.ts` fue ajustado en el commit posterior y sus pruebas se ejecutan en el mismo entorno.

## En simple

Al pulsar configurar o rotar el webhook, la tarjeta espera y relee la página hasta detectar que el secreto guardado cambió; si pasa demasiado tiempo sin cambio, avisa que la tarea pudo fallar. En este sistema ese mismo comportamiento se resolvió luego guardando el resultado de cada pulsación por su identificador de petición.
