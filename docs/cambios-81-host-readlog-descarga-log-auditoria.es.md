# Cambio 81: `DriverHost.readLog` descarga todo el log para la auditoría

Commit: `9206a117` — *feat(driver): DriverHost.readLog downloads the whole log for the audit*.

## Qué se hizo

Se añadió `readLog(turn)` a `DriverHost` en `packages/driver/src/host.ts` para leer el archivo de log completo de un turno usando la API de archivos del sandbox, en vez del `exec` con búfer (que corta a 256 KiB). Así la auditoría puede revisar el log entero aunque sea largo.

## Cambios principales

### `packages/driver/src/host.ts`

- Nuevo método en la interfaz `DriverHost`:
  ```ts
  /** Todo el log, a través de la API de archivos: el exec con búfer solo guarda 256 KiB. */
  readLog(turn: TurnId): Promise<string>;
  ```
- Implementación en `driverHost`: decodifica con `TextDecoder` el contenido de `turnPaths(root, turn).log` leído con `sandboxes.readFile(sandboxId, ...)`.

## Traducción

Se tradujo el JSDoc nuevo de `readLog`. Sin conflictos.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **719 pasan, 101 omitidas, 24 fallan y 1 error**, igual que en el 80 (las fallas son las limitaciones de Windows habituales).

## En simple

Ahora el host del driver puede **descargar el log completo de un turno** por la API de archivos, sin el límite de 256 KiB del `exec`, para poder auditarlo entero.
