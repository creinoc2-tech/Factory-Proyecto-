# Cambio 116: el formulario de política conserva la revisión con la que se cargaron sus campos

Commit: `d3d7d6a4e115147ecd3331acf305cc3b1421a466` - *fix(web): the repo policy form keeps the revision its fields were loaded from*.

Este cambio hace que el formulario de política de un repositorio mantenga junta la revisión y la política que muestra, para no perder cambios cuando la página se refresca por un guardado de secreto o una lectura de receta.

## 1. Qué problema resuelve

El formulario de política envía al guardar la revisión con la que cargó sus campos. Si la página se refrescaba (por ejemplo, después de guardar un secreto), el componente recibía una revisión nueva y podía reenviarla aunque los campos tuvieran ediciones sin guardar. Eso hacía que una edición hecha en esta pestaña se mezclara con una revisión que no correspondía, o que se perdiera el control de cambios obsoletos.

## 2. Revisión y valores cargados juntos

El estado `loaded` guarda:

- `policy`: la política desde la que se rellenaron los campos.
- `revision`: la revisión que corresponde a esa política.
- `fresh`: un contador que se usa como clave para remontar los campos y que empiecen desde la política nueva.

`fill(next, nextRevision)` actualiza ese estado y también los valores controlados (`autonomy`, `harness` y `shown`).

## 3. Cuándo se toma un refresco

Un refresco del servidor con revisión nueva se adopta solo cuando:

- No hay un guardado pendiente (`!pending`).
- Los campos no tienen ediciones sin guardar (`!dirty`), o ya muestran exactamente la política nueva (`shown === savedValues(policy)`).

En ese caso los campos vuelven a empezar desde la política y la revisión nuevas. Si hay ediciones sin guardar y no coinciden con el refresco, el formulario conserva la revisión que tenía cargada y el guardado se enviará con ella.

## 4. Envío, rechazo stale y Reload

- El campo oculto `revision` ahora usa `loaded.revision`, no la prop directa.
- Un rechazo por `stale` se refiere al relleno desde el que se envió el guardado; si los campos ya volvieron a empezar con otra revisión, el rechazo deja de mostrarse.
- El botón `Reload` rellena el formulario con la política y revisión actuales antes de pedir `router.refresh()`, en lugar de depender solo del refresco.
- El formulario acepta una prop `save` inyectable; las pruebas pueden pasar un guardado falso en vez de la server action.

## 5. Archivos

| Archivo | Qué hace |
|---|---|
| `apps/web/src/components/repos/repo-policy-form.tsx` | Agrega el estado `loaded` (`policy`, `revision`, `fresh`), la función `fill`, la prop `save` y la lógica de adopción de refrescos; ajusta `revision`, `Reload` y los valores iniciales de los campos. |

## 6. Estado en este sistema

- El cambio ya estaba presente en el sistema: el formulario actual conserva la revisión cargada y además incorpora los ajustes posteriores de solo lectura/solo `inert` durante el guardado y la adopción de la política y revisión devueltas por el propio guardado.
- No se aplicó código nuevo para no duplicar ni revertir esos cambios.
- Se comprobó con la prueba dirigida: `bun test apps/web/src/components/repos/repo-forms.test.tsx --timeout 30000` — 6 pasan, 0 fallan.

## En simple

El formulario de política ahora recuerda junto con los valores la revisión con la que se cargaron. Si llega un refresco, solo toma la política y revisión nuevas cuando no hay cambios sin guardar o cuando los campos ya muestran lo mismo; así una edición local no se pierde ni se envía con una revisión equivocada.
