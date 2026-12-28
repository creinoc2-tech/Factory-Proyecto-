# Cambio 14: quitar comentarios que repiten el código

Este commit es una **limpieza de comentarios**. No cambia ninguna lógica del programa.

## Qué se hizo

Se borraron **58 líneas de comentarios** en 15 archivos que solo repetían lo que el código ya dice por sí solo. Por ejemplo:

- Comentarios de cabecera que describían un archivo entero (en `assessment.ts`, `evidence.ts`, `merge-decision.ts`, `recipe.ts`, `screenshots.ts`, `trusted-checks.ts`).
- JSDoc obvio sobre funciones o tipos cuyo nombre ya lo explica (por ejemplo `/** Lo que GitHub dice sobre el head del PR. */` encima de `PrFacts`, o `/** Lo que decideStage lee de un trabajo. */` encima de `StageRow`).
- Comentarios de sección que solo separaban bloques (`// --- qué ejecutar`, etc.).
- Comentarios en pruebas que describían lo que la función de prueba ya dice (`hold`, `moveStage`, `legacy`).

## Único cambio de texto (1 inserción)

En `packages/core/src/recipe.ts` se actualizó el comentario de `parseRecipe`:

- **Antes:** `/** The recipe in a setup.json's text, or why it is not one. Services are not supported yet. */`
- **Ahora:** `/** La receta en el texto de un setup.json, o por qué no lo es. */` (en español en nuestra copia; el original en inglés quitó la frase de que los servicios no están soportados).

## Por qué

Los comentarios que solo repiten el código se quedan obsoletos cuando el código cambia y añaden ruido al leer. El commit deja solo los comentarios que explican el **por qué** o reglas que no son obvias.

## Archivos tocados

- `eslint.config.js`
- `packages/core/src/assessment.ts` y `assessment.test.ts`
- `packages/core/src/evidence.ts`
- `packages/core/src/ids.ts`
- `packages/core/src/merge-decision.ts`
- `packages/core/src/recipe.ts`
- `packages/core/src/screenshots.ts`
- `packages/core/src/stages.ts`
- `packages/core/src/trusted-checks.ts`
- `packages/core/src/turns.ts`
- `packages/db/src/projections.test.ts`
- `packages/db/src/store.test.ts` y `store.ts`
- `packages/db/src/streams.ts`

## En simple

Se limpiaron comentarios que decían lo mismo que el código (del estilo "esto es un tipo de trabajo" encima de `type Trabajo`). Se borraron; no se tocó el funcionamiento. Solo se reescribió un comentario en `recipe.ts` para quitar una frase desactualizada.
