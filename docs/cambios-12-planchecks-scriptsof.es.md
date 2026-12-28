# Cambio 12: `planChecks` lee los scripts a través de `scriptsOf`

Este commit es pequeño y toca un solo archivo: `packages/core/src/evidence.ts`.

## Qué se cambió

Antes, `planChecks` leía `package.json` por su cuenta para sacar sus `scripts`:

- Hacía `JSON.parse(packageJson)` dentro de un `try/catch`.
- Si fallaba o no había `package.json`, usaba `{}`.
- Filtraba los checks cuyo script fuera un texto (`typeof scripts[name] === "string"`).

Ahora reutiliza la función **`scriptsOf(packageJson)`** que ya existía en `trusted-checks.ts`:

- `scriptsOf` devuelve los `scripts` con valor de texto de un `package.json`, o `null` si falta o no es JSON válido.
- `planChecks` hace `const scripts = scriptsOf(packageJson) ?? {}`.
- Comprueba `name in scripts` para quedarse con los checks que existen.

## Por qué

Evita duplicar la lógica de parsear `package.json` en dos sitios: tanto `planChecks` (planificar checks) como los checks de confianza (`trusted-checks`) usan ahora la misma función `scriptsOf`.

El comportamiento es el mismo que antes: si el `package.json` falta o está mal formado, no hay scripts y el plan sale con `source: "none"`.

## Archivos

| Archivo | Cambio |
|---|---|
| `packages/core/src/evidence.ts` | Importa `scriptsOf` y lo usa en `planChecks` |

## En simple

Antes `planChecks` abría el `package.json` y leía los scripts por su cuenta. Ahora usa una función que ya existía (`scriptsOf`) para leerlos, así no hay dos trozos de código haciendo lo mismo. El resultado es el mismo: los checks que existan como script en `package.json` se planifican con el gestor de paquetes del lockfile.
