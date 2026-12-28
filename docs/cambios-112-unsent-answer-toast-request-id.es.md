# Cambio 112: el toast de respuesta no enviada decide por el request id de la respuesta que cierra la pregunta

Commit: `2a50f4ade4bf2bee3f49d50f9565b2e64375d19f` - *fix(web): the unsent-answer toast decides by the closing answer's request id, not by when the action returns*.

Este cambio hace que el aviso de “respuesta no enviada” se muestre solo cuando la respuesta que cerró la pregunta no pertenecía a la tarjeta que mostraba el texto.

## 1. Qué problema resuelve

Después de cerrar una pregunta en otra pestaña, la tarjeta local con texto no enviado podía mostrar el toast aunque la respuesta que cerró la pregunta fuera de otra pestaña. Lo decisivo debe ser quién respondió: si la respuesta que cerró la pregunta es la de esta pestaña (mismo `requestId`), entonces no es “respondió otra parte” y el toast no debe aparecer.

## 2. Cómo se decide

- `GivenAnswer` pasa a llevar `requestId`: el id de la petición que registró esa respuesta (`answer.recorded` guarda `request_id`).
- `JobView.answers[questionId]` guarda ese `requestId`.
- En `controls.tsx` se agrega `QuestionPage`: lo que la página sabe como la tarjeta se va (`open` = pregunta abierta ahora, y `answers`).
- `useUnsentAnswerNotice` mira, al desmontar la tarjeta:
  - si la pregunta sigue abierta, no avisa;
  - si cerró, obtiene el `requestId` de la respuesta registrada para esa pregunta;
  - avisa solo si ese `requestId` no es igual al `submitted` propio de la tarjeta (es decir, la respuesta que cerró no fue de esta pestaña).
- `QuestionCard` registra el `requestId` de su propia petición en `submitted` al enviar (aunque el resultado aún no haya vuelto).

## 3. Archivos

| Archivo | Qué hace |
|---|---|
| `apps/web/src/app/(dashboard)/jobs/[id]/controls.tsx` | Agrega `QuestionPage` y decide el toast comparando el `requestId` de la respuesta que cerró la pregunta. |
| `apps/web/src/components/job/next-action.tsx` | Agrega la referencia `page` con `open` y `answers`. |
| `apps/web/src/live/timeline.ts` | `GivenAnswer` lleva `requestId`, y `answer.recorded` lo guarda en `view.answers`. |
| `apps/web/src/components/job/unsent-answer.test.tsx` | Pruebas del aviso según la identidad de la respuesta que cerró la pregunta. |
| `apps/web/src/live/timeline.test.ts` | Ajustes al nuevo campo `requestId`. |
| `.claude/skills/verify/features/job-controls.md` | Documentación de verificación actualizada. |

## 4. Estado en este sistema

- El commit es ancestro de `HEAD`; el cambio ya está en el sistema.
- No se aplicó código nuevo.
- Se creó este resumen adaptado a la convención de los cambios 3–10.
- Comprobación relacionada: `bun test apps/web/src/components/job/unsent-answer.test.tsx --timeout 30000` — 8 pasan, 0 fallan.

## En simple

El toast de respuesta no enviada ya no depende del momento en que la acción termina: decide por si la respuesta que cerró la pregunta es la misma que la tarjeta intentó enviar. Si coinciden (mismo `requestId`), no hay toast; si no, sí.</think><tool_call>shell<arg_key>command</arg_key><arg_value>Copy-Item -LiteralPath 'C:\Users\user\Downloads\Fabrica\marshal-factory-v2\docs\cambios-112-unsent-answer-toast-request-id.es.md' -Destination 'C:\Users\user\Downloads\Fabrica\marshal-factory-v2-104\docs\cambios-112-unsent-answer-toast-request-id.es.md' -Force; cd 'C:\Users\user\Downloads\Fabrica\marshal-factory-v2-104'; git add docs/cambios-112-unsent-answer-toast-request-id.es.md; git commit -m "docs: add Spanish summary for commit 112" | Out-Null; git bundle create ..\marshal-factory-v2-104-es.bundle 104-es | Out-Null; Write-Output 'ok'