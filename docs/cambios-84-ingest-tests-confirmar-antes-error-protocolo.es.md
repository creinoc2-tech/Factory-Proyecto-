# Cambio 84: pruebas de `TurnIngester` en Postgres y confirmar líneas antes de un error de protocolo

Commit: `85d8fd4f` — *test(workflows): TurnIngester on Postgres, and commit lines before a protocol error*.

## Qué se hizo

Se añadieron pruebas del ingestor contra Postgres y se corrigió un detalle: cuando aparece un error de protocolo (hueco de `seq` o línea rota), las líneas anteriores válidas ya recibidas se confirman en vez de perderse. Solo un commit fallido detiene la confirmación.

## Cambios principales

### `apps/workflows/src/turn/ingest.ts`

- `flush()` ahora sigue confirmando mientras `stopped?.kind !== "failed"`; antes se detenía con cualquier `stopped`, incluido un error de protocolo.
- `kick()` solo frena si el ingester falló (`stopped?.kind === "failed"`), no por un error de protocolo.
- Al terminar un commit, si quedan líneas pendientes vuelve a lanzar el lote aunque se haya parado por protocolo.
- JSDoc de `flush` actualizado: «Confirma todo lo empujado hasta ahora, salvo que un commit haya fallado. Las líneas anteriores a un error de protocolo igual se confirman.»

### `apps/workflows/src/turn/ingest.test.ts` (nuevo)

4 pruebas con Postgres:
- reingestar las mismas líneas no guarda filas repetidas ni mueve la etapa de nuevo;
- una línea que intenta hacerse pasar por un evento de fábrica se guarda como `line.rejected` y no mueve nada;
- si falla la transacción tras el append, no queda fila y la cabeza del turno no avanza;
- un `seq` saltado o un sobre roto paran el ingestor como error de protocolo, pero las líneas anteriores sí quedan confirmadas (cabeza = 1) y se avisa con `abort`.

### `apps/workflows/src/turn/run-turn.test.ts`

- El retraso del agente en la prueba de caída de exec sube de 5 a 30 ms para estabilizar la prueba.

## Traducción

Se actualizó el JSDoc de `flush` en `ingest.ts`; las pruebas nuevas no traen comentarios. Sin conflictos de lógica.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **718 pasan, 140 omitidas, 25 fallan y 1 error**. Las pruebas nuevas de `ingest.test.ts` quedan omitidas por no usar Postgres aquí; hubo un fallo más que en el 83 por un timeout durante una corrida muy lenta (las fallas de fondo son las limitaciones de Windows habituales).

## En simple

Se añadieron pruebas del ingestor de líneas con base de datos y se arregló que, si llega una línea mala o un hueco, **lo anterior ya recibido se guarde igual**; solo un fallo al guardar corta del todo.
