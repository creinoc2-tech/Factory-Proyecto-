# Cambio 124: en Actividad, Enter solo abre páginas solo-para-dueños cuando el usuario es dueño

Commit: `52a97e5140e4aa6e818f403c50dd55ea680f4241` - *fix(web): activity Enter opens an owner-only page only for the owner*.

Este cambio impide que un miembro sin permisos de configuración abra con Enter una página restringida a dueños desde la lista de actividad.

## 1. Qué problema resuelve

En la actividad, al pulsar Enter sobre una fila se navega al trabajo o a la página que contiene lo que cambió (por ejemplo, ajustes). Algunas de esas páginas son solo para dueños (`ownerOnlyArea`). Un miembro veía la fila y, al pulsar Enter, podía acabar en una página que no puede abrir.

## 2. Cómo se decide el destino

En `activity-list.tsx`:

- Se separa `pageOf(entry)`, que devuelve la página asociada a la entrada, de `targetOf(entry, role)`.
- `targetOf` devuelve `null` si el destino es un área solo para dueños (`ownerOnlyArea(target) !== null`) y el rol no puede `change_settings` (`can(role, "change_settings")`).
- `KeyedActivity` lee el rol con `useMe()` y pasa `targetOf(entry, role)`; si devuelve `null`, Enter no navega.

## 3. Pruebas

`activity-list.test.tsx` agrega casos para dueño (puede abrir la página) y miembro (Enter no navega a la página solo para dueños).

## 4. Archivos

| Archivo | Qué hace |
|---|---|
| `apps/web/src/components/activity/activity-list.tsx` | Agrega `pageOf`, cambia `targetOf` para recibir el rol y filtra destinos solo-para-dueños sin permiso. |
| `apps/web/src/components/activity/activity-list.test.tsx` | Pruebas de apertura con Enter según rol. |

## 5. Estado en este sistema

- El commit es ancestro de `HEAD`; el cambio ya está aplicado en `activity-list.tsx`.
- No se aplicó código nuevo.
- Se creó este resumen adaptado a la convención de los cambios 3–10.
- Comprobación relacionada: `bun test apps/web/src/components/activity/activity-list.test.tsx --timeout 30000` (incluida en la tanda de pruebas del lote).

## En simple

Si una fila de Actividad lleva a una página que solo pueden ver los dueños, un miembro ya no navega ahí al pulsar Enter; el dueño sí puede.
