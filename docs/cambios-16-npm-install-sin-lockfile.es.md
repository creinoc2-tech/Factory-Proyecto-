# Cambio 16: usar `npm install` cuando el repo no tiene lockfile

Este commit corrige un fallo en `planChecks` (`packages/core/src/evidence.ts`) y añade una prueba.

## El problema

Cuando un repo no tiene receta ni ningún lockfile conocido (`bun.lock`, `pnpm-lock.yaml`, `yarn.lock`, `package-lock.json`), `planChecks` usaba como respaldo el gestor de npm con su comando normal:

- instalación: **`npm ci`**
- ejecutar checks: `npm run <check>`

Pero **`npm ci` falla si no existe `package-lock.json`**. Resultado: aunque todos los checks del repo pasaran, el paso de instalación (setup) fallaba.

## La solución

Se añadió un respaldo específico para cuando **no hay lockfile**:

```ts
const NO_LOCKFILE = { run: "npm run", install: "npm install" } as const;
```

- Sin lockfile → instalación con **`npm install`**, que sí funciona sin lockfile, y checks con `npm run`.
- Con `package-lock.json` → se sigue usando **`npm ci`** como antes.
- Con otro lockfile → se sigue usando el gestor que corresponda (bun, pnpm o yarn).

El cambio en `planChecks` es usar `NO_LOCKFILE` como valor por defecto en vez de `PACKAGE_MANAGERS[3]`.

## Prueba nueva (`packages/core/src/evidence.test.ts`)

Se añadió una prueba que verifica que, sin lockfile, el plan de setup es `["npm install"]`.

## Archivos

| Archivo | Cambio |
|---|---|
| `packages/core/src/evidence.ts` | Añade `NO_LOCKFILE` y lo usa como respaldo en `planChecks` |
| `packages/core/src/evidence.test.ts` | Prueba de que sin lockfile se instala con `npm install` |

## En simple

Antes, si un repo no tenía lockfile, se intentaba instalar con `npm ci`, que **exige** un lockfile y por eso fallaba. Ahora, si no hay lockfile, se usa **`npm install`**, que sí funciona. Con lockfile de npm se mantiene `npm ci`.
