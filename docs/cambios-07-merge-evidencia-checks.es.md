# Cambio 7: decisión de merge, evaluación, evidencia y checks confiables

Este es el commit más grande hasta ahora. Añade las reglas que deciden **cuándo un PR de la fábrica se puede fusionar solo**, usando la opinión del agente más pruebas objetivas (checks ejecutados en el commit exacto).

## 1. Evaluación del agente (`assessment.ts`)

Cuando el agente termina, envía una **evaluación** con:

- `recommendation`: `merge` (si está seguro) o `handover` (si no).
- `interpretation`: cómo entendió la issue y qué construyó.
- `assumptions`: suposiciones que tuvo que hacer.
- `confidence`: si está seguro y, si no, por qué.
- `notes`: cualquier otra cosa que el dueño deba saber.
- `screenshots`: capturas de las páginas que cambió (cuando el cambio se ve en pantalla).

También acepta el formato viejo de **seis checks** (`checks`, `reviewFocus`) y lo convierte al formato actual (`normalizeAssessment` / `parseAssessment`).

## 2. Evidencia (`evidence.ts`)

Es la **prueba objetiva** de lo que se ejecutó en un commit exacto:

- `sha`: commit sobre el que corrieron los checks.
- `clean`: si el árbol tenía cambios sin commitear (si está sucio, no prueba nada).
- `producer`: quién ejecutó los checks (`agent` o `runner` = la fábrica).
- `source`: de dónde salieron (`recipe`, `package` o `none`).
- `checks`: nombre, comando, código de salida, duración y cola de salida (redactada y recortada).

Funciones principales:

- **`planChecks`**: decide qué checks ejecutar: los de la receta si existe; si no, los scripts de `package.json` (`test`, `lint`, `typecheck`, `build`) usando el gestor que indique el lockfile (`bun`, `pnpm`, `yarn` o `npm`).
- **`runChecks`**: ejecuta los checks uno por uno (todos, aunque falle alguno) y arma la evidencia.
- **`outputTail`**: recorta la salida y oculta secretos (por nombre y por forma).
- **`headEvidence`**: compara la evidencia con el commit actual del PR y devuelve uno de estos estados:
  - `verified`: todo pasó en el head.
  - `failed`: algún check falló.
  - `missing`: no hay evidencia para ese intento.
  - `stale`: la evidencia es de otro commit.
  - `dirty`: los checks corrieron con cambios sin commitear.
  - `incomplete`: faltó algún check obligatorio.
  - `untrusted`: algún check ejecutó un comando distinto al de la receta registrada.
  - `no_checks`: el repo no define checks.
- **`evidenceLine`**: texto y tono para mostrar el estado de la evidencia en una tarjeta.

## 3. Decisión de merge (`merge-decision.ts`)

La función **`decideMerge`** decide qué hacer con un PR:

- **Resultados posibles:** `merge` (fusionar), `handover` (pasar al dueño) o `pending` (esperar).
- **Niveles de autonomía:** `off` (no evalúa nada, siempre handover), `trial` y `auto` (fusionar cuando hay confianza).

**Límites duros (siempre hacen handover, aunque el agente opine lo contrario):**
- La issue tiene la etiqueta `review`.
- Falló un check en el último commit.
- El PR tiene conflictos con la rama base.
- Bugbot falló o dejó hallazgos abiertos de severidad media/alta (si el repo exige Bugbot).
- El agente no está seguro o no reportó evaluación.
- El PR cambia archivos de UI y no adjuntó capturas (si tenía navegador).
- La evidencia en el head no está `verified` y el runner no puede verificarla.
- El PR editó archivos en los que la fábrica confía (ver punto 4).

**Esperas (`pending`):** si faltan checks, la revisión de Bugbot, la comprobación de mergeabilidad de GitHub o la verificación en el head, espera hasta el timeout configurado (`CHECKS_TIMEOUT_MS` = 60 min por defecto). Si se agota, hace `handover`.

También incluye:

- `approvalBlockers`: qué impide un merge aunque el dueño lo haya aprobado (solo hechos: check fallido, checks corriendo, conflictos o mergeabilidad desconocida).
- `reviewSummary`: resumen de archivos cambiados y hallazgos de Bugbot para la bandeja.
- `OFF_DECISION`, `DEFAULT_POLICY`, `noCiReason`, `blockedReason`.

## 4. Checks confiables (`trusted-checks.ts`)

Un PR **no puede cambiar** aquello de lo que dependen sus propios checks; si lo hace, se pasa al dueño (`handover`):

- El archivo de receta `.factory/setup.json`.
- Los workflows de CI (`.github/workflows/**`).
- Los scripts de `package.json` que ejecutan los checks (incluidos los que llama otro script).

Así el agente no puede "hacer trampa" cambiando los checks para que pasen.

## 5. Capturas (`screenshots.ts`)

- `SCREENSHOT_DIR`: carpeta donde el navegador headless del sandbox guarda las capturas.
- `UI_GLOBS`: extensiones de archivos que se ven en pantalla (`.tsx`, `.jsx`, `.vue`, `.svelte`, `.astro`, `.html`, `.css`, etc.).
- `uiFiles`: filtra las rutas cambiadas que son de UI.
- Máximo `MAX_SCREENSHOTS = 6` capturas.

## 6. Archivos

| Archivo | Qué hace |
|---|---|
| `packages/core/src/merge-decision.ts` | Decisión de merge, autonomía, límites duros y resumen de revisión |
| `packages/core/src/assessment.ts` | Esquema y normalización de la evaluación del agente |
| `packages/core/src/evidence.ts` | Evidencia por commit, plan de checks, ejecución y redacción de salida |
| `packages/core/src/trusted-checks.ts` | Detecta si el PR edita la receta, workflows o scripts de checks |
| `packages/core/src/screenshots.ts` | Capturas y archivos de UI |
| `packages/core/src/index.ts` | Exporta todo lo nuevo |
| `packages/core/src/*.test.ts` | Pruebas de cada parte |

## En simple

El agente **opina** (su evaluación), pero la fábrica **decide** con hechos: si los checks pasaron en el commit exacto, si el PR no tocó los checks, si no hay conflictos, si Bugbot está conforme y si hay capturas cuando se cambió una pantalla. Si todo está bien y hay confianza, fusiona; si falta algo o no está seguro, se lo pasa al dueño.
