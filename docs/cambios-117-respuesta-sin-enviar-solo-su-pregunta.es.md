# Cambio 117: una respuesta sin enviar pasa al cuadro de mensaje solo cuando su propia pregunta se cierra en esta página

Commit: `d8b391e93a5181c3e1b598ffab3e6b9f1943b74f` - *fix(web): an unsent answer moves to the message box only when its own question closes on this page*.

Este cambio reemplaza el borrador global por trabajo que se guardaba al desmontar cualquier cuadro de texto por un traspaso explícito entre la tarjeta de pregunta y el cuadro de mensaje.

## 1. Qué problema resuelve

Antes existía un mapa `leftDrafts` por trabajo en `controls.tsx`: al desmontarse el cuadro de respuesta o el de mensaje, guardaba el texto escrito y el siguiente cuadro de la misma página lo restauraba. Eso hacía que el texto pudiera reaparecer aunque el cuadro no hubiera desaparecido por el cierre de su pregunta (por ejemplo, al cambiar de pestaña o de panel) y mezclaba borradores de respuesta con mensajes.

Ahora el traspaso solo ocurre cuando la **misma pregunta** que se estaba respondiendo deja de estar abierta en esta página, la tarjeta estaba visible, esta pestaña no envió la respuesta y el texto no está vacío.

## 2. Cómo funciona el traspaso (`useAnswerHandoff`)

- `QuestionCard` avisa de cada cambio de texto y del envío mediante `onDraft`, con un `AnswerDraft` (`question`, `text`, `sent`).
- `NextAction` llama a `useAnswerHandoff(openQuestionId, focus === "question")`.
- Cuando cambia la pregunta abierta y se cumplen las condiciones, guarda `{ question, text }` en `carried`; si no, lo deja en `null`.
- `JobControls` recibe `carried` y lo pasa a `MessageBox`, que arranca con ese texto y muestra la nota `The question was answered elsewhere. Your draft is kept here.`.
- Nada sobrevive a salir de la página: un steer nunca rellena una pregunta y una respuesta enviada por esta pestaña nunca vuelve como borrador.

## 3. Archivos

| Archivo | Qué hace |
|---|---|
| `apps/web/src/app/(dashboard)/jobs/[id]/controls.tsx` | Quita `leftDrafts`/`useLeftDraft`; agrega `AnswerDraft`, `onDraft`, `carried` y la nota en el cuadro de mensaje. |
| `apps/web/src/components/job/next-action.tsx` | Agrega `useAnswerHandoff` y conecta la tarjeta con el cuadro de mensaje. |
| `apps/web/src/components/job/draft-handoff.test.tsx` | Pruebas del traspaso entre pregunta y mensaje. |
| `.claude/skills/verify/features/job-controls.md` | Actualiza la documentación de verificación. |

## 4. Estado en este sistema

- El commit es ancestro de `HEAD`, así que su cambio ya estaba en el historial.
- En el código actual este mecanismo fue reemplazado por el cambio 113: ya no se mueve el borrador al cuadro de mensaje, sino que se muestra un toast con `Copy answer`. Por eso no existe `useAnswerHandoff` en `next-action.tsx`.
- No se aplicó código nuevo para no revertir el comportamiento posterior.
- Comprobación representativa del comportamiento actual: `bun test apps/web/src/components/job/unsent-answer.test.tsx --timeout 30000` — 8 pasan, 0 fallan.

## En simple

Antes el texto sin enviar se guardaba en un mapa y podía reaparecer en otro cuadro de la misma página. Con este cambio solo pasaba al cuadro de mensaje cuando la pregunta exacta que se estaba respondiendo se cerraba ahí mismo; después el cambio 113 lo reemplazó por un aviso con botón para copiar el texto.
