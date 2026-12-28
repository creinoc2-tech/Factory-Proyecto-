# Cambio 61: un sandbox local con procesos reales y un agente ACP falso

Commit: `e0335cee` — *feat(testing): a local sandbox that runs real processes, and a fake ACP agent*.

## Qué se hizo

Se añadieron dos herramientas de prueba en `packages/testing`:

- **`LocalSandboxApi`**: un sandbox que ejecuta comandos como procesos hijos reales en esta máquina.
- **`FakeAcpAgent`**: un agente ACP falso que repite una grabación hecha por el driver.

## Cambios principales

### `local-sandbox.ts` — `LocalSandboxApi`

- Implementa `SandboxApi` usando procesos hijos bajo una raíz temporal (`mkdtempSync`).
- **`exec`**: lanza `bash -c <comando>` con el entorno del proceso, uno base y el del sandbox; devuelve un iterable asíncrono de eventos: `output` (stdout/stderr) y `exit` (código de salida; 137 si fue `SIGKILL`, si no 128).
- Igual que Render: **abortar un exec deja de entregar salida, pero el comando sigue corriendo**.
- **`dropNextExecs(n)`**: los próximos `n` exec fallan como una conexión caída (`ECONNRESET`, «socket hang up») antes de ejecutar nada.
- `create`, `get`, `list`, `upload`, `download` y `terminate`, con un grupo local fijo (`sbg-local…`, el grupo por defecto).
- `snapshots` no está soportado: lanza error.
- **`dispose()`**: mata los procesos que sigan vivos y borra la raíz temporal.
- Detalle de tipos: con bun-types, `@types/node` 26 tipa `AbortSignal` como `{}`, así que se declara un tipo `Signal` propio.

### `fake-acp.ts` — agente ACP falso

- **`AcpRecord`**: un cuadro grabado (`dir: "in" | "out" | "report"`, `t`, `frame`), tal como los escribe el driver con `FACTORY_ACP_RECORD=1`.
- **`FAKE_ACP_AGENT`**: ruta al script; `bun FAKE_ACP_AGENT <fixture.jsonl>` habla ACP por stdio.
- **`readAcpFixture(path)`**: lee el archivo JSONL de la grabación.
- **`replay(records)`**:
  - antes de cada cuadro que envió el driver, espera el cuadro del driver en vivo y **verifica el método** (si no coincide, sale con código 3);
  - **renumera** los ids de petición grabados a los ids en vivo;
  - al ver `session/new` o `session/load`, toma el socket de reporte (`FACTORY_REPORT_SOCKET`) de los `mcpServers`;
  - responde con los cuadros grabados del agente y manda los reportes grabados al socket en vivo;
  - al terminar la grabación se queda esperando; si se cierra stdin, sale con 0.

### `index.ts`

Exporta los dos módulos nuevos.

## Traducción

Se tradujeron al español los JSDoc nuevos de `fake-acp.ts` y `local-sandbox.ts`. No hubo conflictos al mover las traducciones al commit.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **665 pasan, 83 omitidas, 2 fallan** por las mismas causas ambientales de Windows (WSL para `bash` y CRLF en `render.yaml`).

## En simple

Se prepararon dos piezas para probar el agente sin la nube:

- un **sandbox local** que corre comandos de verdad en la máquina, se comporta como Render al abortar y puede simular conexiones caídas;
- un **agente ACP falso** que repite una conversación grabada, como un actor con el guion.

Así se puede probar el driver sin depender de Render ni de un agente real.
