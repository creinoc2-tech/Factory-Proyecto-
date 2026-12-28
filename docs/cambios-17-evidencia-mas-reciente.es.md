# Cambio 17: juzgar el head por la evidencia más reciente

Este commit corrige `headEvidence` en `packages/core/src/evidence.ts` y añade una prueba.

## El problema

`headEvidence(rows, headSha, required)` decidía el estado del PR mirando la evidencia del commit head (`headSha`). Antes hacía:

```ts
const atHead = rows.find((r) => r.sha === headSha);
```

`find` devuelve la **primera** fila que coincida, sin importar su fecha. Si la lista traía primero una ejecución vieja que falló y después una más nueva que pasó, se quedaba con la vieja y marcaba el head como fallido, ocultando la ejecución buena.

## La solución

Ahora primero se ordenan una copia de las filas de **más reciente a más antigua** por `recordedAt`, y luego se busca la primera que corresponda al head:

```ts
const newestFirst = [...rows].sort((a, b) => b.recordedAt.getTime() - a.recordedAt.getTime());
const atHead = newestFirst.find((r) => r.sha === headSha);
```

Además, si no hay evidencia para ese head, se reutiliza esa misma lista ordenada para elegir la evidencia más reciente y devolver `stale` (o `missing` si no hay ninguna).

## Prueba nueva (`packages/core/src/evidence.test.ts`)

Se añadió una prueba que pasa dos filas del mismo `headSha` en ambos órdenes:

- una ejecución anterior que falló (`recordedAt: at(1)`)
- una posterior que pasó (`recordedAt: at(2)`)

En los dos órdenes el resultado debe ser `verified`. Así se comprueba que gana la más reciente, no la primera de la lista.

## Archivos

| Archivo | Cambio |
|---|---|
| `packages/core/src/evidence.ts` | Ordena por fecha antes de buscar la evidencia del head |
| `packages/core/src/evidence.test.ts` | Prueba de que gana la ejecución más reciente |

## En simple

Antes se elegía la primera evidencia que aparecía en la lista y podía ganar una vieja que falló aunque hubiera una nueva que pasó. Ahora se ordena por fecha y se juzga con **la más reciente** del commit head.
