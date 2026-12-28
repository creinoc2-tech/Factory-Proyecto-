# Cambio 44: `factory-db` solo acepta conexiones internas

Commit: `a0f0f060` — *sec: factory-db accepts internal connections only*.

## Qué se hizo

Un cambio de seguridad en **`render.yaml`**: se añade `ipAllowList: []` a la base de datos `factory-db`.

## Por qué

- El Blueprint dejaba la lista de IPs permitidas en el valor por defecto de Render: **`0.0.0.0/0`** (cualquier IP de internet).
- Así, cualquiera que tuviera la contraseña podría conectarse desde fuera.
- Una **lista vacía** limita las conexiones a la **red privada de Render**.

## Cambio

```yaml
databases:
  - name: factory-db
    region: oregon
    plan: basic-256mb
    postgresMajorVersion: "17"
    ipAllowList: []
```

Los servicios de Render (la web y Workflows) siguen conectándose por dentro con `DATABASE_URL`, así que no se rompe nada.

## Traducción

No hay comentarios nuevos ni documentación que traducir en este commit.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages --timeout 30000` con `SKIP_DB_TESTS=1` → **549 pasan, 64 omitidas, 0 fallan**.

## En simple

Antes la base de datos aceptaba conexiones desde cualquier lugar de internet si alguien tenía la contraseña. Ahora **solo acepta conexiones desde dentro de Render**, que es donde viven tus servicios.
