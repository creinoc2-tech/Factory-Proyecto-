# Cambio 71: stop y reap matan todos los procesos que arrancó el agente

Commit: `453d4819` — *fix(driver): stop and reap kill every process the agent started*.

## Qué se hizo

Antes, al detener un turno o al hacer `reap` solo se mataba el grupo de procesos del agente y se barrían por uid los procesos de Linux. Pero Claude ejecuta cada herramienta Bash en su propio grupo, y una herramienta huérfana ya no está en el grupo del agente. Ahora el driver **congela** todos los procesos del agente (grupo, descendientes y, si hay usuario de agente, todos los de ese uid) y los mata, tanto en `reap` como cuando se corta un turno.

## Cambios principales

### `packages/driver/src/bin/processes.ts` (nuevo)

- **`stopGroup`**: manda `SIGTERM` al grupo, espera el plazo de gracia y luego `SIGKILL`; tolera `ESRCH` y devuelve `absent`/`terminated`/`killed`.
- **`agentProcesses`** / **`freeze`**: lista los procesos de Linux (`/proc`) o de macOS (`ps`), reúne el grupo del agente, su uid y todos los descendientes, y los detiene con `SIGSTOP` para que no puedan bifurcar ni escapar durante la limpieza.
- **`killAgentProcesses`** y **`stopAgent`**: congelan, paran el grupo y matan con `SIGKILL`; `stopAgent` devuelve también cuántos procesos sobrantes (`strays`) mató.
- El `kill` se puede inyectar para las pruebas.

### `packages/driver/src/bin/main.ts` y `shell.ts`

- `reap` usa `stopAgent` (agente) y `stopGroup` (driver), con `REAP_GRACE_MS = 5_000`; desaparecen `killProcessesOf`, `groupExists` y `stopGroup` locales.
- `shell.ts` elimina `killAgent` y `signalGroup`; al procesar `killAgent` marca `killed` y llama a `killAgentProcesses`, y al terminar hace `stopAgent(agentPid, TERM_GRACE_MS)` si el agente sigue vivo y no se mató antes.

### `packages/driver/src/protocol.ts`

- Añade el tipo inferido `AgentPid`.

### Pruebas

- **`packages/driver/src/bin/processes.test.ts`** (nuevo): simula que el grupo del agente ya desaparece justo al `SIGKILL` y verifica que aun así se mata una herramienta que está en su propio grupo.
- **`packages/driver/src/bin/driver.test.ts`**: prueba de `stop` con `STUBBORN_AGENT` (no obedece `SIGTERM` y lanza un `sleep 300` separado); tras el plazo de cancelación de 300 ms comprueba que agente y herramienta están muertos y que el turno termina `stopped` con el error `the agent did not stop within 0.3 s of session/cancel`.
- **`fixtures/stubborn-agent.ts`** (nuevo) y **`fixtures/root.ts`**: agente terco de prueba, `STUBBORN_AGENT` y `running(pid)` (un proceso detenido sigue vivo; un zombi no).

## Traducción

Se tradujeron los comentarios nuevos de `processes.ts` y `fixtures/root.ts`; se conservaron las traducciones vigentes y se resolvieron conflictos descartando el código reemplazado por upstream.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **692 pasan, 83 omitidas, 20 fallan y 1 error**. Las 2 pruebas nuevas fallan en Windows por sus limitaciones habituales: `processes.test.ts` usa `bash` (WSL roto) y agota el tiempo, y la prueba de `stop` usa el agente terco con `sleep`/señales de Unix; el resto son las fallas ambientales ya vistas.

## En simple

Al parar un turno o limpiar el sandbox, ahora se buscan **todos** los procesos que lanzó el agente —incluidas herramientas en grupos separados o huérfanas— se congelan y se matan. Así no queda nada corriendo por detrás.
