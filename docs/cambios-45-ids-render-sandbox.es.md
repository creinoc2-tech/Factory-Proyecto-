# Cambio 45: ids de Render para sandbox, grupo e instantánea

Commit: `91609347` — *feat(core): brand Render sandbox, group and snapshot ids*.

## Qué se hizo

Se añadieron a **`packages/core/src/ids.ts`** cinco tipos validados con Zod (los llamados *branded types*, que solo pueden crearse pasando la validación), con sus pruebas en **`ids.test.ts`**.

### Nuevos tipos

| Tipo | Formato | Ejemplo |
|---|---|---|
| `SandboxId` | `sbx-` + letras/números en minúscula | `sbx-18p4gdc2crku7bikc738990cg` |
| `SandboxGroupId` | `sbg-` + letras/números en minúscula | `sbg-dc2crkm7bikc73899050` |
| `SnapshotId` | `snp-` + letras/números en minúscula | `snp-dc2cstj5lo3g009g81v0` |
| `ProvisionHash` | sha256: 64 caracteres hexadecimales en minúscula | `aaaa…` (64) |
| `BaseSnapshotBuildId` | `base_` + UUID | `base_0b9f6c1e-3d2a-4c8e-9f00-1a2b3c4d5e6f` |

- `ProvisionHash` es el sha256 del script con el que se construyó una instantánea base.
- `BaseSnapshotBuildId` se usa también como nombre del sandbox constructor, para poder encontrarlo si hay un fallo justo al crearlo.

### Pruebas (`ids.test.ts`)

- Cada prefijo se mantiene separado: un `snp-…` no pasa como `SandboxId`, ni un `sbx-…` como `SnapshotId`.
- Rechaza `sbx-`, mayúsculas, espacios y prefijos incorrectos.
- `ProvisionHash` exige 64 hexadecimales en minúscula (rechaza 63, mayúsculas y letras fuera de `a-f`).
- `BaseSnapshotBuildId` exige el prefijo `base_` y un UUID.

## Traducción

Se tradujeron al español los JSDoc nuevos de `ProvisionHash` y `BaseSnapshotBuildId`.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages --timeout 30000` con `SKIP_DB_TESTS=1` → **551 pasan, 64 omitidas, 0 fallan**.

## En simple

Se añadieron **validadores** para los ids que usa Render: sandbox (`sbx-…`), grupo de sandboxes (`sbg-…`), instantánea (`snp-…`), el hash sha256 del script de provisión y el id `base_<uuid>` del sandbox constructor. Así el código no acepta textos con formato equivocado.
