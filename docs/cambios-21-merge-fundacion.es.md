# Cambio 21: merge de la fundación (PR #1)

Commit: `fe387282` — *Merge pull request #1 from ski043/phase-0-foundation* (mensaje del PR: `feat(foundation): scaffold monorepo, domain core and event log`).

## Qué es

Es el **merge commit** que integra en `main` toda la **fase 0 (fundación)** del proyecto, es decir, los commits 1 a 18 que ya fuimos revisando uno por uno.

No añade lógica nueva respecto a esos commits: junta en `main` el monorepo, el motor de dominio y la capa de base de datos. Sus padres son:

- `2bc629d5`: documentos iniciales en `main` (PRD, arquitectura, tech stack, port map).
- `8ca00e15`: rama `phase-0-foundation` (commit 18).

Visto contra su primer padre, el merge añade 56 archivos y unas 3946 líneas.

## Qué entra en main con este merge

- **Configuración del monorepo**: `package.json` (workspaces `apps/*` y `packages/*`), `tsconfig.json`, `eslint.config.js`, `bun.lock`, `THIRD_PARTY_NOTICES.md`, `apps/.gitkeep`.
- **`packages/core`**: IDs, ramas, etapas, turnos, receta `.factory/setup.json`, evidencia/checks, decisión de merge, evaluación del agente, chequeos confiables, globs y capturas.
- **`packages/db`**: log de eventos append-only en PostgreSQL, proyección `jobs`, streams, lectura por cursor, migraciones `0000_event_log.sql` y `0001_jobs.sql`, y CLI `migrate` / `rebuild`.
- **`packages/testing`**: utilidades para pruebas con PostgreSQL 17.
- **Pruebas**: pruebas de unidad de `core`, `db`, `testing` y las raíz (`lint-boundary`, `version-pins`).

## Nota sobre la documentación

En este commit el árbol de `main` **todavía no tiene** los documentos de los commits 19 y 20 (`docs/spikes/02-live-results.md` y las actualizaciones de arquitectura/tech stack), porque venían en la rama `docs/spike-results` y entran en `main` con el merge del PR #2 (commit 22). Por eso, comparado con el checkout anterior (commit 20), parece que esos documentos se revierten; en realidad solo aún no se han fusionado en esta línea de `main`.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test packages --timeout 30000` con `SKIP_DB_TESTS=1` → **512 pasan, 37 omitidas, 0 fallan**.

## En simple

Es el commit que **une toda la fundación** (commits 1 a 18) en `main`: monorepo, lógica de la fábrica y base de datos con sus pruebas. No hay código nuevo; es la integración de lo ya revisado. Los documentos de los commits 19 y 20 entran con el merge siguiente.
