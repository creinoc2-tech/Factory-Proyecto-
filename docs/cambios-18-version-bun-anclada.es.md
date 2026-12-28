# Cambio 18: anclar la versión de Bun igual que la de Python

Este commit corrige un fallo en `packages/core/src/recipe.ts` y añade pruebas en `tests/version-pins.test.ts`.

## El problema

Para comprobar si Bun ya tenía la versión fijada por la receta, `runtimeSteps` usaba este `grep`:

```
grep -q '^1\.2'
```

Ese patrón no tenía un ancla al final, así que **`1.2` también coincidía con `1.20.0`**. Resultado: si el sandbox tenía Bun `1.20.0` y la receta pedía `1.2`, el script creía que ya estaba la versión correcta y **no instalaba la pedida**.

Python ya lo hacía bien: su `grep` exigía que después de la versión viniera un punto o el final de la línea (`\(\.\|$\)`), así que `3.12` coincide con `3.12.4` pero no con `3.120.1`.

## La solución

Se creó una función común, **`versionIs(prefix, pin)`**:

```ts
export const versionIs = (prefix: string, pin: string) =>
  `grep -q '^${prefix}${pin.replaceAll(".", "\\.")}\\(\\.\\|$\\)'`;
```

- `pythonIs(pin)` ahora es `versionIs("Python ", pin)`.
- La comprobación de Bun usa `versionIs("", runtimes.bun)`.

Así ambos anclan la versión al final: `1.2` coincide con `1.2.9` o `1.2`, pero **no** con `1.20.0` ni `1.2.90`.

## Pruebas nuevas (`tests/version-pins.test.ts`)

Se añadió una prueba en la raíz que **ejecuta el grep real en bash** con varios casos:

- `1.2.9` contra `1.2.9` → coincide.
- `1.2` contra `1.2.9` → coincide.
- `1.2` contra `1.20.0` → **no** coincide.
- `1.2.9` contra `1.2.90` → no coincide.
- `Python 3.12` contra `Python 3.12.4` → coincide.
- `Python 3.12` contra `Python 3.120.1` → no coincide.
- `Python 3.12` contra `Python 3.1` → no coincide.

## Archivos

| Archivo | Cambio |
|---|---|
| `packages/core/src/recipe.ts` | Añade `versionIs` y lo usa para Python y Bun |
| `tests/version-pins.test.ts` | Pruebas del `grep` de versiones en bash |

## En simple

Antes, la comprobación de Bun aceptaba `1.20.0` como si fuera `1.2`. Ahora Bun y Python usan la misma regla anclada al final, y unas pruebas en bash verifican que `1.2` no se confunda con `1.20`.
