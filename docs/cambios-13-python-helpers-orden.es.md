# Cambio 13: declarar los ayudantes de Python antes de `runtimeSteps`

Este commit solo reordena código en `packages/core/src/recipe.ts`. No cambia ninguna lógica.

## Qué se movió

Los tres ayudantes para fijar la versión de Python se declararon **antes** de `runtimeSteps`:

- `UV_PYTHON_DIR` — carpeta donde `uv` guarda el Python que fija la receta (`/opt/uv-python`).
- `pythonIs(pin)` — comprueba con `grep` si la salida de `python3 --version` corresponde a la versión fijada (ej. `3.12` coincide con `3.12.4`, no con `3.120`).
- `pythonPinCheck(pin)` — hace fallar el build si `python3` en PATH no es la versión fijada.

Antes estaban definidos **después** de `runtimeSteps`, aunque `runtimeSteps` ya los usaba dentro de su cuerpo. Ahora se declaran **antes**, que es el orden en que se leen y usan.

## Por qué

- Deja el archivo en orden: primero se definen los ayudantes, luego la función que los usa.
- Evita que parezca que se usan antes de existir (aunque en JavaScript funcionaba igual porque `runtimeSteps` se ejecuta después).

El comportamiento es idéntico: mismos valores, mismos comandos, mismas comprobaciones.

## Archivos

| Archivo | Cambio |
|---|---|
| `packages/core/src/recipe.ts` | Mueve 3 declaraciones (10 líneas) antes de `runtimeSteps` |

## En simple

Se **cortó y pegó** un bloque de 3 ayudantes para Python más arriba en el archivo. Nada más: no se borró lógica, no se cambió ningún comando, solo el orden en que están escritos.
