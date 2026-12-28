# Cambio 57: documentar el contrato del turno (driver, tarea y línea de tiempo)

Commit: `010897e9` — *docs: turn contract for the driver, turn task and timeline*.

## Qué se hizo

Se añadió el documento **`docs/turn-contract.md`** (1250 líneas). **No se tocó código**: es el contrato de diseño de la Fase 1 para los pasos 4 a 7.

## Contenido del documento

- **Problema**: el stream de turno en Postgres es el único cursor; el driver numera cada línea (`seq`), el ingestor la guarda en versión `seq` y un reintento pide la cabeza del stream a la base de datos, nunca al sandbox. Incluye restricciones reales del paso 3/4 (cliente de sandbox, instantánea base, eventos, hechos ACP y Workflow).
- **Uso**: ejemplos de llamada del formulario, la tarea `runTurn`, el host del driver, la página del trabajo y el reporte del agente.
- **Forma**:
  - mapa de módulos (`packages/events`, `packages/driver`, cambios en core/db/testing/workflows/web/github);
  - unión de eventos (`defineEvent`, `StreamKind`, límites, `agent.ts`, `factory.ts`, registry y resultado del turno);
  - formato de línea (ASCII escapado, `parseLine` en niveles, idempotencia y versión, rutas, comandos `start`/`run`/`follow`/`reap`/`changes`, vitalidad y segmentos de follow de 10 min);
  - driver en el sandbox (Node, agente como `runner`, reducer puro ACP, `TurnInput`, socket de reportes, modos de workspace, plazo, clone/scratch);
  - tarea de Workflow (máquina de estados `nextTurnStep`, `recordTurnFact` y tabla de hechos/efectos, ingesta, despacho/revive, proyecciones `attempts` y `turns`);
  - entrega en vivo por NOTIFY + SSE + línea de tiempo;
  - costura del paso 7 (PR, GitHub App, `loadPrHandoff`);
  - **matriz de kill**: puntos de caída, concurrencia y fallos externos.
- **Decisión de síntesis**: elige como base al Runner A; injerta piezas de B y C; resuelve 12 conflictos (cursor, exec sostenido, tarea larga + revive, transporte MCP, ubicación del ciclo de vida, línea terminal, reloj/efectos de etapa, catálogo, usuario, empaquetado).
- **Compromisos aceptados**, **alternativas consideradas** y **unidades con comprobaciones en vivo** para los pasos 4, 5, 6 y 7.
- **Plan de pruebas** por paso, **reconciliación de implementación** (vacía al inicio), **preguntas abiertas** y **siguiente paso** (crear `packages/events`).

## Traducción

Se creó **`docs/turn-contract.es.md`** con la traducción completa al español del documento nuevo, manteniendo intactos los identificadores, rutas y bloques de código.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **564 pasan, 83 omitidas, 2 fallan** por las mismas causas ambientales de Windows (WSL para `bash` y CRLF en `render.yaml`).

## En simple

Se añadió la documentación del **contrato del turno**: cómo el stream de Postgres es el único cursor, cómo trabajan el driver y la tarea de Workflow, cómo se ingieren líneas, se entrega la línea de tiempo en vivo, se despacha el PR y se sobrevive a caídas/reintentos. Solo es documentación; no se modificó código.
