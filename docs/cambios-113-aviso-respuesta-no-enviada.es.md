# Cambio 113: aviso de respuesta no enviada cuando la pregunta se cierra en otro lugar

Este cambio ajusta qué pasa en la página de un trabajo cuando el agente hizo una pregunta, el dueño estaba escribiendo una respuesta en esa pestaña y la pregunta se responde en otra pestaña antes de enviar.

## 1. Qué problema resuelve

Mientras un trabajo espera una respuesta (`waiting`), la página muestra una tarjeta con un cuadro de texto. Si la misma pregunta se contesta desde otra pestaña, la tarjeta desaparece. Antes, el texto escrito acá se movía al cuadro de mensaje con una nota. Eso podía rellenar un campo que el usuario no esperaba y hacía difícil distinguir un borrador no enviado de un mensaje para el agente.

Ahora, en ese caso, se avisa con un toast y se ofrece copiar lo escrito, sin tocar ningún otro campo.

## 2. Cuándo aparece el aviso

- La tarjeta tenía texto que esta pestaña **no registró como respuesta** (no se envió, el envío falló o ya estaba respondida).
- La pregunta se cerró (la página ya no la muestra como abierta).

En ese caso aparece un único toast:

- Título: `This question was answered elsewhere. Your answer was not sent.`
- Acción: `Copy answer`, que copia al portapapeles el texto que se había escrito.

Si hay dos tarjetas con texto para la misma pregunta, el toast se muestra una sola vez (se identifica por la pregunta).

## 3. Qué no hace

- **Envío fallido:** el texto se queda en la tarjeta; solo una respuesta registrada la limpia.
- **Cambio de pestaña o salir de la página:** si la tarjeta desaparece pero la pregunta sigue abierta, no hay toast y no se rellena ningún campo.
- **Volver a la página:** no se restaura nada; lo escrito antes de salir no reaparece.

## 4. Cómo está armado

- `controls.tsx`: `QuestionCard` avisa al desmontarse solo si la pregunta ya no está abierta (`openQuestion`) y queda texto sin registrar (`useUnsentAnswerNotice`). El aviso se crea con `toastUnsentAnswer`.
- `next-action.tsx`: mantiene la pregunta abierta actual en una referencia (`openQuestion`) para que la tarjeta sepa si su salida corresponde a un cierre real.
- `layout.tsx`: agrega `ToastProvider` alrededor del contenido del dashboard para poder mostrar toasts.
- Se elimina el mecanismo anterior de traspaso de borradores (`draft-handoff.test.tsx` y `useAnswerHandoff`) y se reemplaza por `unsent-answer.test.tsx`.

## 5. Archivos

| Archivo | Qué hace |
|---|---|
| `apps/web/src/app/(dashboard)/jobs/[id]/controls.tsx` | Agrega `toastUnsentAnswer`, `useUnsentAnswerNotice` y quita el traspaso de borrador al cuadro de mensaje. |
| `apps/web/src/components/job/next-action.tsx` | Reemplaza `useAnswerHandoff` por la referencia `openQuestion`. |
| `apps/web/src/app/(dashboard)/layout.tsx` | Envuelve el dashboard con `ToastProvider`. |
| `apps/web/src/components/job/unsent-answer.test.tsx` | Pruebas nuevas del aviso, copia, fallos y casos sin aviso. |
| `apps/web/src/components/job/draft-handoff.test.tsx` | Prueba anterior eliminada. |
| `.claude/skills/verify/features/job-controls.md` | Documenta el nuevo comportamiento de verificación. |

## 6. Estado en este sistema

- El cambio ya estaba presente en el sistema; no se aplicó código nuevo.
- Se comprobó con la prueba dirigida: `bun test apps/web/src/components/job/unsent-answer.test.tsx --timeout 30000` — 8 pasan, 0 fallan.

## En simple

Si estabas escribiendo una respuesta y alguien contesta la pregunta desde otra pestaña, tu texto ya no se mueve a otro campo: aparece un aviso con un botón para copiarlo. Si el envío falla, el texto se conserva en la tarjeta; si solo cambiaste de pestaña o saliste de la página, no pasa nada.
