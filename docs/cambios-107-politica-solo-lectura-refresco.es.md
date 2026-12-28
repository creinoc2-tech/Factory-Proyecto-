# Cambio 107: campos de política solo lectura al guardar y revisión adoptada en refresco compatible

Este cambio evita que la respuesta de un guardado de política pise una edición hecha mientras tanto, y hace que un refresco del servidor actualice la revisión cuando el formulario ya coincide con lo que el servidor muestra.

## 1. Campos en solo lectura durante el guardado

Mientras se guarda la política de un repositorio, el formulario podía seguir recibiendo ediciones. Al llegar la respuesta del guardado, el formulario se rellenaba con la política guardada y podía perder lo escrito durante la espera.

Ahora, mientras el guardado está pendiente:

- Los campos de política quedan en solo lectura (`readOnly` / `inert`).
- Los controles (selects y toggles) quedan dentro de un contenedor `inert`.
- Al terminar el guardado, los campos vuelven a ser editables.

## 2. Refresco con revisión nueva

La página se refresca cuando algo cambia (por ejemplo, otro humano o un secreto guardado). Si el formulario tiene cambios sin guardar, normalmente conserva los valores y la revisión que cargó para que un guardado pueda rechazarse como obsoleto. Pero si los campos ya muestran exactamente la política nueva del servidor, el formulario la adopta (incluida su revisión) y vuelve a quedar limpio.

## 3. Archivos

| Archivo | Qué hace |
|---|---|
| `apps/web/src/components/repos/repo-policy-form.tsx` | Agrega bloques de solo lectura/inert durante el guardado y la adopción de revisión cuando el refresco coincide con los campos; actualiza el JSDoc en español. |
| `apps/web/src/components/repos/repo-forms.test.tsx` | Agrega pruebas de solo lectura durante el guardado y de adopción de revisión en refresco compatible. |

## 4. Estado en este sistema

- El cambio ya estaba presente en el sistema; no se aplicó código nuevo.
- Se comprobó con la prueba dirigida: `bun test apps/web/src/components/repos/repo-forms.test.tsx --timeout 30000` — 6 pasan, 0 fallan.

## En simple

Mientras se guarda la política del repositorio, los campos no se pueden editar para no perder cambios. Si el servidor manda una revisión nueva y los campos ya tienen exactamente esos valores, el formulario toma la revisión nueva y queda limpio.
