# Cambio 108: merge de `fix/web-qa3-settings` (lote de fixes web)

Este cambio es un merge que agrupa 16 commits de correcciones de la web y su documentación de verificación.

## 1. Composer y creación de trabajos

- El composer rechaza una tarea vacía o en blanco con un motivo en línea, sin hacer la petición, y conserva los puntos de inicio.
- Los harnesses no conectados se atenúan sin perder contraste.

## 2. Panel y lista de trabajos

- El panel de trabajos se abre como sheet por debajo de 64rem.
- Un trabajo detenido no se marca en rojo en `/jobs`.
- El pill del trabajo muestra `Starting` cuando está en `Queued`.

## 3. Página del trabajo

- La pestaña Files nombra su árbol y el switch de revisión de archivo.
- El texto de personas y agentes renderiza negrita y enlaces web (`http`/`https`).
- La página lee el mensaje más reciente, muestra `Stopping`/`Interrupting` y mantiene estable el layout.
- Ajustes del header del trabajo en pantallas angostas.
- El título del trabajo usa `PageHeading`.
- La tecla `F` abre pantalla completa desde el sheet.
- `Interrupting` se mantiene mientras el driver termina la vuelta.

## 4. Turnos, interrupciones y respuestas

- Un interrupt marca solo el turno al que apuntaba.
- Una respuesta no enviada pasa al cuadro de mensaje.
- Una respuesta no enviada se conserva cuando la pregunta se contestó en otra pestaña.
- El toast de respuesta no enviada decide por la vuelta actual.
- Se actualiza la documentación de la página en `.claude/skills/verify/features/`.

## 5. Home y contraste

- Se ajusta el contraste de la línea de crédito de Home.

## 6. Archivos

| Archivo | Qué hace |
|---|---|
| `apps/web/src/app/(dashboard)/new-job-form.tsx` | Valida tarea vacía/en blanco y atenúa harnesses sin conexión. |
| `apps/web/src/components/jobs/job-panel.tsx` | Panel de trabajos como sheet en pantallas angostas. |
| `apps/web/src/components/job/files.tsx` | Nombres accesibles del árbol y del switch de revisión. |
| `apps/web/src/components/job/replay/agent-text.tsx` | Render de negrita y enlaces en texto de agentes. |
| `apps/web/src/components/job/replay/activity.tsx` | Estados de actividad y turnos. |
| `apps/web/src/app/(dashboard)/jobs/[id]/controls.tsx` | Interrupts y respuestas no enviadas. |
| `apps/web/src/components/job/next-action.tsx` | Handoff de respuestas no enviadas. |
| `apps/web/src/components/home/greeting.tsx` | Contraste de la línea de crédito. |
| `.claude/skills/verify/features/` | Documentación de verificación actualizada. |

## 7. Estado en este sistema

- Los cambios de este merge ya estaban presentes en el árbol actual (código, pruebas y documentación), así que no se aplicaron parches nuevos para no pisar traducciones ni cambios locales.
- Se comprobó con una prueba representativa: `bun test apps/web/src/app/(dashboard)/new-job-form.test.tsx --timeout 30000` — 12 pasan, 0 fallan.

## En simple

Es un lote de 16 arreglos web: validación del composer, panel de trabajos en pantallas angostas, mejoras de la página del trabajo (archivos, texto, estados, teclado y layout), manejo de interrupciones y respuestas sin enviar, y un ajuste de contraste en Home.
