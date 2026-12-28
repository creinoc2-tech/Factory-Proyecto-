# Cambio 110: el webhook de GitHub registra el resultado de cada pulsación y la página lee el de su propia pulsación

Este cambio hace que cada vez que se pulsa el botón del webhook se registre cómo terminó esa ejecución, y que la página de configuración lea el resultado que corresponde a la pulsación que hizo el dueño.

## 1. Qué problema resuelve

Antes, la página infería el resultado mirando si el secreto almacenado había cambiado. Eso no distinguía una pulsación de otra y podía mostrar un resultado incorrecto si otra pestaña o un reintento cambiaba el secreto.

Ahora cada pulsación genera un `requestId` único. La tarea de workflows recibe ese id y guarda su resultado en la tabla `webhook_runs` bajo ese id.

## 2. Resultados registrados

La tarea `configureWebhook` registra cómo terminó cada ejecución:

| Resultado | Significado |
|---|---|
| `configured` | El secreto se guardó y el webhook quedó configurado o rotado. |
| `no_hook` | No se pudo cambiar nada porque la App todavía no tiene webhook. |
| `failed` | La ejecución falló; incluye un detalle del motivo. |

La página lee el resultado de su propia pulsación con `webhookRunOf(requestId)`, en vez de inferirlo por cambios de secreto. Mientras no hay resultado, la tarjeta sigue en espera; si pasa `WEBHOOK_WAIT_MS`, avisa que la tarea pudo detenerse.

## 3. Esquema y migración

Se agrega la tabla `webhook_runs` y la migración `0059_outgoing_alex_wilder.sql`. Cada fila guarda el resultado de una pulsación identificada por su `requestId`.

## 4. Archivos

| Archivo | Qué hace |
|---|---|
| `apps/workflows/src/ops/configure-webhook.ts` | Recibe `requestId` y registra el resultado de la ejecución. |
| `apps/workflows/src/index.ts` | Registra la tarea actualizada y su contrato de entrada. |
| `apps/web/src/app/(dashboard)/setup/github-app/actions.ts` | Inicia la tarea con `requestId` y expone `webhookRunOf`. |
| `apps/web/src/app/(dashboard)/setup/github-app/webhook-button.tsx` | Sondea el resultado de su propia pulsación y actualiza la página. |
| `apps/web/src/app/(dashboard)/setup/github-app/webhook-copy.ts` | Mensajes según el resultado registrado o el tiempo agotado. |
| `apps/web/src/app/(dashboard)/setup/github-app/page.tsx` | Pasa el estado leído al componente. |
| `apps/web/src/app/(dashboard)/setup/github-app/webhook-section.tsx` | Mantiene la vista de la tarjeta y sus pruebas. |
| `packages/db/src/github-app.ts` | `recordWebhookRun` y `webhookRunResult`. |
| `packages/db/src/schema.ts` | Tabla `webhook_runs`. |
| `packages/db/drizzle/0059_outgoing_alex_wilder.sql` | Migración de la tabla. |
| `docs/architecture.md` | Documenta el flujo. |

## 5. Estado en este sistema

- El cambio ya estaba presente en el sistema; no se aplicó código nuevo para no afectar lo existente.
- Se creó este resumen adaptado a la convención de los cambios 3–10.
- Comprobación relacionada: `bun test apps/web/src/app/(dashboard)/setup/github-app/webhook-copy.test.ts --timeout 30000` — 3 pasan, 0 fallan. La prueba de acciones (`actions.test.ts`) requiere Postgres y se salta con `SKIP_DB_TESTS=1`.

## En simple

Cada pulsación del botón del webhook tiene su propio identificador y deja registrado cómo terminó (configurado, sin webhook o falló). La página consulta el resultado de su propia pulsación, así no confunde lo que pasó en otra pestaña con lo que hizo este dueño.
