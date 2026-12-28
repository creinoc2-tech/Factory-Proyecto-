# Cambio 85: la clave `DEEPSEEK_API_KEY` en el servicio de workflows de Render

Commit: `4153900f` — *chore(render): the workflow service gets DEEPSEEK_API_KEY for job sandboxes*.

## Qué se hizo

Se añadió `DEEPSEEK_API_KEY` (con `sync: false`, es decir, se define en Render y no se sube al repo) al entorno del servicio de workflows en `render.yaml`, para que `withTurnDeps` pueda pasarla al sandbox del job y el agente pueda hablar con DeepSeek.

Sin este cambio el servicio fallaba al arrancar la tarea porque `required()` exige `DATABASE_URL`, `RENDER_API_KEY` y `DEEPSEEK_API_KEY`.

## Cambios principales

### `render.yaml`

- Una línea nueva en las variables del servicio de workflows:
  ```yaml
  - key: DEEPSEEK_API_KEY
    sync: false
  ```

## Traducción

Sin comentarios nuevos.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **719 pasan, 140 omitidas, 24 fallan y 1 error** (el baseline habitual de Windows).

## En simple

Se agregó la variable `DEEPSEEK_API_KEY` al servicio de workflows en Render para que los sandboxes de trabajo puedan usar la clave de DeepSeek.
