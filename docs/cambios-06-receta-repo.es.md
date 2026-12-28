# Cambio 6: receta del repositorio, clave warm y globs

Este cambio añade la **receta de configuración de un repositorio** (`recipe.ts`) y las utilidades de **patrones de archivos** (`globs.ts`). Sirve para que la fábrica sepa cómo preparar un sandbox para trabajar en un repo.

## 1. ¿Qué es la receta?

Es un archivo llamado:

```
.factory/setup.json
```

Ahí el repositorio declara lo que un sandbox necesita instalar y ejecutar para que pasen sus checks (test, lint, typecheck, build). La fábrica construye una **imagen warm** (ya preparada) a partir de la receta, para que el sandbox de un trabajo arranque con paquetes, runtimes y cachés ya listos.

## 2. Qué contiene la receta (`recipeSchema`)

| Campo | Qué significa |
|---|---|
| `system` | Paquetes del sistema (apt) que hay que instalar |
| `runtimes` | Versiones fijadas de `node`, `bun` y/o `python` (solo se instalan si faltan o son distintas) |
| `setup` | Lista de comandos que se ejecutan para preparar el repo |
| `checks` | Comandos para `test`, `lint`, `typecheck` y `build` |
| `env` | Variables de entorno que la receta necesita (nombre, propósito y si son obligatorias). **Los secretos se nombran, nunca se guardan sus valores** |
| `warmKey` | Patrones de archivos propios (opcional). Si no se ponen, se usa `DEFAULT_WARM_KEY` |

## 3. Clave warm (`warmKey`)

Es la lista de archivos cuyo cambio invalida la imagen preparada. Por defecto incluye los archivos de dependencias típicos:

- `bun.lock`, `bun.lockb`
- `package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`
- `requirements*.txt`, `poetry.lock`, `uv.lock`, `Pipfile.lock`
- `Gemfile.lock`, `go.sum`, `Cargo.lock`

Funciones:

- `warmKeyOf(recipe)`: devuelve los patrones de la receta (o los de por defecto) más `.factory/setup.json`.
- `warmKeyTouched(recipe, files)`: dice si un push tocó algún archivo que deja obsoleta la imagen warm.
- `canonicalRecipe(recipe)`: genera el mismo texto para recetas equivalentes sin importar el orden de las claves; su hash nombra la imagen warm.

## 4. Variables de entorno

- `requiredEnv(recipe)`: nombres de las variables obligatorias.
- `missingEnv(recipe, set)`: variables obligatorias para las que todavía no hay secreto guardado.

## 5. Script de build (`buildScript`)

Genera el script que corre el sandbox para preparar el repo:

1. Instala los paquetes del sistema (`system`).
2. Instala los runtimes fijados que falten (`node`, `bun`, `python`).
3. Ejecuta cada comando de `setup`, deteniéndose en el primero que falle.
4. Si se piden `checks`, ejecuta cada check y guarda su resultado en `checks.tsv` (un check fallido no hace fallar el build).

Los comandos se pasan codificados en base64 para que ningún entrecomillado rompa el script.

Códigos de salida (`BUILD_EXIT`): 10 (paquetes del sistema), 11 (Node), 12 (Bun), 13 (Python), 20 (comando de setup).

## 6. Logs y secretos (`redact`)

`redact` recorta un log a las últimas líneas y oculta cualquier cosa que parezca una credencial:

- valores asignados a variables de entorno conocidas,
- tokens bearer/basic,
- usuario y contraseña dentro de una URL,
- tokens con forma de token largo (GitHub, `sk-`, Slack, etc.).

## 7. Patrones de archivos (`globs.ts`)

- `globToRegExp(glob)`: convierte un patrón glob en una expresión regular:
  - `**` abarca cualquier cantidad de directorios (y al inicio también coincide con la raíz),
  - `*` y `?` se quedan dentro de un mismo directorio.
- `matchesAny(path, globs)`: dice si una ruta coincide con alguno de los patrones.

## 8. Archivos

| Archivo | Qué hace |
|---|---|
| `packages/core/src/recipe.ts` | Esquema de la receta, validación, warm key, script de build, resultados de checks y redacción de logs |
| `packages/core/src/globs.ts` | Conversión de globs a expresiones regulares y búsqueda de coincidencias |
| `packages/core/src/recipe.test.ts` | Pruebas de receta, warm key, build script y redacción |
| `packages/core/src/index.ts` | Exporta lo nuevo |

## En simple

La **receta** es un archivo que le dice a la fábrica cómo preparar el entorno de un repo (qué instalar y qué comandos correr). Con eso la fábrica arma una imagen ya preparada (**warm**), sabe cuándo hay que rehacerla si cambian archivos de dependencias, y puede correr los checks y mostrar logs sin filtrar secretos.
