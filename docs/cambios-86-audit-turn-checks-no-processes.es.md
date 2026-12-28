# Cambio 86: `auditTurn` comprueba que no hay procesos de usuario-agent que sobreviven al turno finalizado

Commit: `96535812` — *feat(workflows): auditTurn checks that no agent-user process outlives the turn*.

## Qué se hizo

Se añadió una validación en la función `auditTurn` de `apps/workflows/src/ops/audit.ts` que verifica, después de que un turno ha finalizado, que **no queden procesos de usuario (`runner`) activos en el sandbox**. Antes de este cambio, si el proceso del agente seguía vivo después de que el turno terminó, la auditoría no lo detectaba.

### Cambio principal

#### `apps/workflows/src/ops/audit.ts`

- Se añadió, justo antes de terminar la auditoría, una llamada al sandbox para ejecutar `ps -o pid,stat,args --no-headers -u runner` y listar los procesos del usuario `runner`.
- Se comprueba que la lista esté vacía (`runnerProcesses.length === 0`); si hay procesos, se registra un fallo con el mensaje `${runnerProcesses.length} agent-user processes outlive the ended turn`.
- El nombre `runnerProcesses` se incluye en el objeto de retorno para que los consumidores sepan cuántos procesos quedaron vivos.

El propósito es detectar fugas de recursos: si un turno termina pero el proceso del agente sigue corriendo, algo no se está limpiando adecuadamente.

## Traducción

Sin comentarios nuevos ni modificados (el JSDoc existente ya estaba en inglés y se mantuvo).

## Comprobación

- `bun run typecheck` → sin errores (el cambio es runtime, no de tipos).
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **719 pasan, 140 omitidas, 24 fallan y 1 error** (mismo baseline de Windows; la nueva validación `runnerProcesses` se ejecuta solo cuando hay base de datos Postgres, que está omitida con `SKIP_DB_TESTS=1`).

## En simple

La auditoría `auditTurn` ahora **comprueba que el proceso del agente se haya detenido** cuando el turno termina. Si quedan procesos `runner` vivos, el test falla y avisa, ayudando a detectar fugas de procesos en los sandboxes.
