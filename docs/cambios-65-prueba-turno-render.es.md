# Cambio 65: la prueba del turno en vivo contra Render Sandboxes

Commit: `afaf77ef` — *test(driver): the live turn check against Render Sandboxes*.

## Qué se hizo

Se añadió un script de verificación manual, `packages/driver/scripts/live-turn.ts`, que levanta un sandbox real en **Render Sandboxes** desde una instantánea base y corre un turno completo con un agente real (Haiku) y el driver, usando `DriverHost`. No es una prueba automática de `bun test`: se ejecuta a mano con claves de Render y de Anthropic.

## Qué comprueba el script

- **Sandbox**: crea un sandbox desde `--snapshot` con política de red **solo `api.anthropic.com`** y espera a que esté corriendo; en `finally` lo termina siempre.
- **Espacio de trabajo**: prepara `/workspace/demo` como repo git de `runner`.
- **Instalación**: corre `host.install()` dos veces y comprueba que la segunda no vuelve a subir nada.
- **Turno 1 (agente real)**:
  - lanza dos `host.start()` a la vez → exactamente un `started`, un `running`, el mismo pid y un solo proceso `driver.mjs`;
  - sigue el log por tramos, aborta un segmento al llegar a `seq 3` y comprueba que sale `dropped`;
  - verifica `seq` densos (1..N sin huecos ni repetidos), y que existen `session.ready`, `prompt.sent`, `agent.message`, `tool.started`, `tool.finished`, `stage.reported` (`implementing`), `pr.requested`, `agent.usage` (costo > 0) y `driver.finished` con `stop: end_turn`;
  - un tercer `start()` responde `finished`;
  - comprueba permisos: `hello.txt` es de `runner`, `events.jsonl` es de `root:644` y `runner` no puede escribir en él.
  - con `--record` guarda `acp.jsonl` y `events.jsonl` como fixtures (`claude-0.110.1-turn.*.jsonl`).
- **Turno 2 (muerte del driver)**:
  - pide `sleep 120` y luego un ensayo, para que el turno siga en marcha;
  - congela el grupo del agente (`kill -STOP`) y mata al driver con `kill -9`;
  - comprueba que `follow` pasa a `lost` sin línea terminal, que un `start` posterior sigue diciendo `lost` (no reinicia) y que `reap` mata al grupo congelado (`agent: "killed"`) y barre los procesos sobrantes (`strays > 0`), sin dejar ningún proceso de `runner`;
  - con `--record` guarda `claude-0.110.1-lost.events.jsonl`.

## Uso

```
RENDER_API_KEY=… ANTHROPIC_API_KEY=… bun packages/driver/scripts/live-turn.ts \
  --snapshot snp-… --group sbg-… [--record] [--model haiku]
```

## Traducción

Se tradujeron al español los dos comentarios nuevos de `live-turn.ts`. No hubo conflictos.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **683 pasan, 83 omitidas, 8 fallan y 1 error**, los mismos de siempre en Windows (WSL y CRLF en `render.yaml`; los tests del driver y `core.test.ts` por las rutas `/C:/...`). El script nuevo no se ejecuta con `bun test`; requiere Render y Anthropic reales.

## En simple

Es una **prueba en vivo** (no automática) que corre en Render de verdad: lanza un turno con un agente real, mira que el log salga completo y ordenado, que un segundo arranque no duplique el driver, y que si matas el driver de golpe el turno se detecta como perdido y `reap` limpia todo. Además sirve para regrabar las grabaciones que usan las pruebas.
