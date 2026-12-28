# Cambio 68: congelar y matar al agente en un solo exec, y refrescar los fixtures

Commit: `8141da0b` — *test(driver): freeze and kill the agent in one exec, and refresh the fixtures*.

## Qué se hizo

Se ajustó el script manual de prueba en vivo `packages/driver/scripts/live-turn.ts` para que la prueba del turno 2 sea más fiable y se regrabaron las grabaciones (fixtures) que usan las pruebas automáticas.

## Cambios principales

### `packages/driver/scripts/live-turn.ts`

- **Costo del turno 1**: importa `turnCost` y registra `sessionCumulative` (costo acumulado de la sesión) y `turnDelta` (costo propio del turno usando `turnCost(null, …)`).
- **Comentario eliminado**: se quitó el JSDoc de `followAll` que solo repetía lo que ya hacía la función (limpieza del commit 67).
- **Tarea larga del turno 2**: ya no pide `sleep 120` suelto (Claude Code bloquea un `sleep` aislado); ahora pide el comando `for i in $(seq 1 60); do echo tick $i; sleep 2; done`, que tarda unos 2 minutos y mantiene el turno vivo durante la prueba.
- **Congelar y matar en un solo exec**: antes se leía el `pgid` del agente, se mandaba `kill -STOP` y después se mataba el driver en otro exec. Ahora un único comando del sandbox imprime el `ps` de `runner`, extrae `pgid` de `agent.pid` con `sed`, congela el grupo del agente (`kill -STOP -"$pg"`) y mata al driver (`kill -9 <pid>`). El `ps` de antes del `kill` sale de la salida de ese mismo exec.

### Fixtures refrescados

- `packages/testing/fixtures/acp/claude-0.110.1-lost.events.jsonl`
- `packages/testing/fixtures/acp/claude-0.110.1-turn.acp.jsonl`
- `packages/testing/fixtures/acp/claude-0.110.1-turn.events.jsonl`

Se regeneraron con `--record` en una nueva corrida en vivo: cambian ids de sesión, llamadas de herramientas, tiempos, costos y algunos textos de los mensajes; la estructura y los tipos de eventos siguen siendo los mismos.

## Traducción

Se conservó la traducción del comentario vigente de `live-turn.ts` y se eliminó el comentario que upstream quitó. No hay comentarios nuevos en este commit.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **685 pasan, 83 omitidas, 8 fallan y 1 error**, las mismas fallas ambientales de Windows (WSL, CRLF en `render.yaml` y rutas `/C:/...` en los tests del driver). El script en vivo no corre en `bun test`.

## En simple

Se afinó la prueba manual en Render para que use un comando largo que el agente sí ejecuta, congele al agente y mate al driver en un solo paso, y muestre mejor el costo del turno; después se regrabaron las grabaciones de prueba con esa corrida real.
