# Mapa de portación de V1 → V2

Fuente: [ski043/marshal-factory](https://github.com/ski043/marshal-factory) (alrededor de 31k líneas de TypeScript). Para cada área de V1: **Copiar** (traer casi sin cambios), **Adaptar** (conservar la lógica, cambiar la E/S), **Reescribir** (misma responsabilidad, nuevo diseño) o **Descartar**.

## Lógica de dominio → `packages/core`

| V1 | Veredicto | Notas |
|---|---|---|
| `lib/stages.ts` (`STAGE_TRANSITIONS`, `decideStage`) | **Copiar** | Añadir una causa `ci_failed` (pr → implementing); eliminar la causa legada `budget`. Takeover es un flag del trabajo, no una causa de etapa |
| `lib/merge-decision.ts`, `lib/assessment.ts`, `lib/trusted-checks.ts` | **Copiar** | Niveles de autonomía sin cambios. La política predeterminada pasa a `auto` |
| `lib/evidence.ts`, `lib/screenshots.ts` | **Adaptar** | La evidencia viene de eventos del driver en lugar de hooks |
| `lib/recipe.ts` (`.factory/setup.json`) | **Copiar** | La lógica de warm key no cambia. `UNMERGED_RECIPE_PATH` pasa a estar bajo `/factory` |
| `lib/conflicts.ts`, `lib/merge-comments.ts` | **Copiar** | |
| `lib/stop.ts` | **Adaptar** | Más simple: eliminar el sandbox cuenta como una parada confirmada |
| `lib/watchdog.ts` | **Adaptar** | Se ejecuta en el cron de reconciliación. Omite los trabajos sobre los que se tomó el control |
| `lib/ticket-overrides.ts` | **Adaptar** | Añadir Cursor y Grok al grupo de etiquetas Harness |
| `lib/factory.ts` (nombres de rama, `attemptBranch`) | **Copiar** | |
| `lib/globs.ts`, `lib/repo-name.ts`, `lib/utils.ts` | **Copiar** | |
| `lib/pricing.ts`, `lib/spend.ts` | **Adaptar** | Alimentados por eventos de uso ACP, por harness |
| `lib/codex-usage.ts` | **Reescribir** | Generalizado en `connection_leases` para cada proveedor de suscripción |

## Fuentes → `packages/sources`

| V1 | Veredicto | Notas |
|---|---|---|
| `lib/sources/types.ts` (`SourceAdapter`, `SourceWebhook`) | **Copiar** | La interfaz ya encaja. Añadir un adaptador de issues de GitHub |
| `lib/sources/linear.ts`, `lib/linear.ts` | **Copiar/Adaptar** | Las escrituras se trasladan al outbox |
| `lib/slack*.ts`, `app/api/slack/*` | **Adaptar** | Las rutas pasan a `apps/web`. Las acciones llaman a disparadores de workflows en lugar de intenciones del runner |
| `lib/webhooks.ts`, `functions/ingest/` | **Reescribir** | Los webhooks son route handlers del Web Service. La Neon Function desaparece |
| `lib/new-job*.ts` (formulario del panel) | **Adaptar** | Crea archivos en la fuente elegida (Linear o GitHub) o crea un trabajo nativo del panel |

## Persistencia → `packages/db`

| V1 | Veredicto | Notas |
|---|---|---|
| `db/schema.ts` | **Reescribir** | Misma forma central para `jobs`. Tablas nuevas: `attempts`, `turns`, `outbox`, `connections`, `connection_leases`, `invites`. Se eliminan `machines`, `intents`, `intent_receipts`, `codex_slot_leases`. Ver [architecture §4](architecture.md#4-data-model) |
| `lib/migrate-guard.ts` | **Adaptar** | Protege contra migrar producción desde una vista previa. Basado en el entorno del servicio de Render en lugar del endpoint de Neon |
| `lib/outbox.ts`, `runner/outbox.ts` | **Reescribir** | Un solo outbox para cada escritura externa |

## Ejecución → `apps/workflows`, `packages/sandbox`, `packages/driver`

| V1 | Veredicto | Notas |
|---|---|---|
| `runner/index.ts`, `runner/queue.ts`, `runner/launch.ts`, `runner/lifecycle.ts` | **Reescribir** | Pasan a ser tareas de Workflow ([architecture §5.1](architecture.md#51-workflow-tasks)) |
| `runner/sandbox.ts`, `lib/sandbox.ts`, `lib/modal-*.ts` | **Reescribir** | Wrapper del cliente de Render Sandboxes |
| `lib/sandbox-image-build.ts`, `runner/base-image.ts`, `scripts/repo-image.ts` | **Adaptar** | Pasan a ser `buildSnapshot` con snapshots del sistema de archivos de Render |
| `runner/onboarding.ts`, `lib/onboarding.ts`, `lib/repo-onboarding.ts`, `playbooks/onboarding.md` | **Adaptar** | Mismo flujo, nueva ejecución |
| `runner/merge-service.ts`, `runner/post-merge.ts`, `runner/merge-decision.ts` | **Adaptar** | Pasan a ser las tareas `merge` y `postMergeWatch` |
| `runner/reconcile.ts`, `runner/recheck.ts` | **Adaptar** | Pasa a ser el cron de reconciliación |
| `runner/heartbeat.ts`, `lib/machine.ts`, `lib/host.ts`, `scripts/install-runner.ts` | **Descartar** | Sin runner de Mac |
| `lib/t3-client.ts`, `lib/t3-state.ts`, `lib/t3-pairing.ts`, `runner/threads.ts` | **Descartar** | Reemplazados por el driver y ACP |
| `lib/harness.ts` | **Reescribir** | Registro de harness en `packages/harness` |
| `lib/worktrees.ts`, `lib/git-head.ts`, `lib/session-branch.ts` | **Adaptar** | Se ejecutan dentro del sandbox a través del driver |
| Uso de `lib/github*` en el runner, `scripts/setup-github-app.ts` | **Adaptar** | El flujo del manifest pasa a la lista de verificación de configuración del panel |

## Lado del agente → `packages/report-mcp`, `playbooks/`

| V1 | Veredicto | Notas |
|---|---|---|
| `mcp/factory-report.ts` | **Adaptar** | Las mismas herramientas (`report_stage`, question, assessment), más `request_pr`. Escriben al flujo de eventos del driver en lugar de hacer POST a ingest, así que no hay secreto de ingest |
| `hooks/report.ts`, `hooks/verify.ts`, `hooks/budget.ts` | **Descartar/Adaptar** | Los hooks exclusivos de Claude no encajan con cuatro harnesses. La verificación pasa al playbook y a los eventos del driver. `budget` se descarta (ya no se usaba) |
| `playbooks/factory.md` | **Adaptar** | Reemplazar el uso de `gh` con las herramientas de `factory-report`. Quitar las referencias a T3. Mantener las reglas permanentes (informar cada etapa, nunca preguntar en el hilo, bloqueado significa esperando) |
| `scripts/install-target.ts` | **Descartar** | No se instala nada en los repositorios destino. El servidor MCP y el playbook vienen en la imagen del sandbox |

## Panel de control → `apps/web`

| V1 | Veredicto | Notas |
|---|---|---|
| `app/(panel)/*`, `components/*` | **Adaptar** | El tablero, la lista, el detalle del trabajo, la bandeja de entrada, los repositorios y los ajustes se conservan. Añadir Miembros, Conexiones, la vista de toma de control y las pestañas Diff/Files/Command |
| `lib/live-queries.ts`, `lib/events.ts` | **Reescribir** | SSE + KV en lugar de Neon Realtime |
| `lib/auth/*`, `proxy.ts` | **Reescribir** | Better Auth, roles |
| `lib/inbox*.ts`, `lib/archive*.ts`, `lib/notifications.ts` | **Adaptar** | Las acciones disparan workflows |
| `lib/settings.ts`, `lib/repositories.ts` | **Adaptar** | |

## Pruebas → `packages/testing` + `scripts/`

| V1 | Veredicto | Notas |
|---|---|---|
| `scripts/*-regressions.ts` (alrededor de 60 archivos) | **Adaptar** por área | Portar junto con el módulo que cubre cada uno. El Postgres de una rama por ejecución pasa a ser una base de datos desechable |
| `scripts/fixtures.ts`, `scripts/fake-modal.ts` | **Reescribir** | Sandbox falso y agente ACP falso |
| `lib/test-mode.ts` | **Copiar** | |

---

# Tomado de la plantilla `software-factory` de Render

Fuente: [render-examples/software-factory](https://github.com/render-examples/software-factory), MIT, © 2026 Render Services, Inc. Revisado en el commit `21ce196`.

## Reglas de atribución

- Cada archivo copiado o adaptado de cerca conserva un encabezado: `Adapted from render-examples/software-factory (MIT, © 2026 Render Services, Inc.), <path>@21ce196`.
- `THIRD_PARTY_NOTICES.md` en la raíz del repositorio contiene el texto completo de su licencia MIT.
- El README acredita la plantilla en una sección "Acknowledgements". El video también la acredita.
- Copiamos en un commit fijado. No rastreamos su repositorio; los cambios se incorporan a mano cuando vale la pena.

## Qué tomamos

| Su(s) archivo(s) | Veredicto | Dónde va en V2 | Por qué |
|---|---|---|---|
| `app/agent-runs/relay.ts` (`LineRelay`, `followRun`) + `sandbox/run-agent.sh` | **Copiar** | `packages/sandbox`, lanzador del driver | Exactamente nuestro diseño de reconexión por turno (R1): la salida va a un archivo propiedad de root y a stdout, y el host sigue el archivo desde su desplazamiento en bytes. Los caracteres no ASCII se escapan para que los desplazamientos en bytes coincidan con la salida decodificada |
| `app/db/store.ts`, `read.ts`, `projections.ts`, `migrate.ts` (registro de eventos de solo adición, versiones por flujo, `expectedVersion`, `VersionConflict`, proyecciones actualizadas en la misma transacción, reconstrucción por reproducción) | **Adaptar** | `packages/db` | Reemplaza nuestra tabla `events` simple más "`decideStage` en una transacción". El fencing por versión de flujo convierte "una ejecución posee un trabajo" en una garantía de base de datos |
| `app/runs/thread.ts`, `run.ts`, `status.ts` (propiedad del hilo, desplazamiento de trazas obsoletas, cancelar y limpiar con estados no confirmados) | **Adaptar** | propiedad de trabajos en `apps/workflows` | Los casos difíciles de concurrencia (dos disparadores a la vez, ejecuciones hijas obsoletas) ya están resueltos. Su "thread" corresponde a nuestro intento (attempt) de trabajo |
| `app/gateway/signature.ts`, registro de entregas en `state.ts`/`routes.ts` | **Adaptar** | rutas de webhook de `apps/web`, para GitHub; mismo patrón para Linear y Slack | Las entregas y sus decisiones de enrutamiento se almacenan. Una reentrega reproduce la decisión. El id de entrega es la clave de idempotencia de Workflows |
| `app/gateway/hub.ts`, `live.ts`, `stream.ts` (una conexión `LISTEN` por instancia, notify despierta a los lectores que leen desde sus propios cursores, respaldo de polling cada 5 s, texto transmitido por `NOTIFY` y nunca almacenado) | **Copiar** | feed en vivo de `apps/web` | Más simple que pub/sub de KV para el feed de eventos, con la misma garantía (un notify perdido cuesta latencia, nunca un evento). Key Value mantiene leases, bloqueos y límites de tasa |
| `app/sandbox/sandbox.ts`, `client.ts`, `egress.ts`, `verify.ts`, `shell.ts` | **Copiar/Adaptar** | `packages/sandbox` | Wrapper del SDK de Render, reglas de egress, entrecomillado de `shq`, comprobaciones en tiempo de ejecución |
| `app/sandbox/snapshot.ts`, `app/workflows/refresh-snapshot.ts`, `sandbox/lockfile-hash.sh`, `install-tools.sh` | **Adaptar** | `buildSnapshot` | Un snapshot por cada push a la base, intercambio por hash del bundle al restaurar, reinstalación cuando cambian los lockfiles. Fusionado con la receta `.factory/setup.json` de V1 |
| Secuencia de inicio del sandbox: token de fetch de solo lectura → eliminar → verificar eliminado; usuario runner sin privilegios (`as-runner.sh`); bundle del driver propiedad de root y de solo lectura | **Copiar** | `ensureSandbox` | Mejor que mi plan de dejar un token de fetch de 1 h en su sitio |
| `sandbox/collect-changes.sh` + `app/github/git-data.ts` (árbol candidato acotado extraído del sandbox, el host lo escribe con la API de Git Data, rama determinista, se niega a sobrescribir commits humanos) | **Adaptar** | `openPr` | Reemplaza mi descarga del bundle de git. El host nunca ejecuta `git push`, y la salida se valida contra límites |
| `app/github/markers.ts` | **Copiar** | `packages/github` | Marcadores ocultos para actualizar nuestros propios comentarios y PRs en lugar de duplicarlos |
| `app/github/auth.ts`, `client.ts`, `request.ts` | **Adaptar** | `packages/github` | Autenticación de la App y tokens de instalación. Fusionado con el código de merge/revert de V1 |
| `app/runner/core/protocol.ts`, `kernel.ts` (contrato versionado host↔runner: JSON por stdin con la clave en la primera línea, eventos JSONL a la salida; el kernel controla los límites y el envío) | **Adaptar** | `packages/driver` | Forma para nuestro contrato del driver. Nuestro driver habla ACP con el agente, pero el protocolo host↔driver toma prestado este versionado y la idea del kernel |
| `app/runner-bundle/` (bundle de esbuild del runner) | **Copiar** | build del driver | Driver de un solo archivo, verificado por hash al restaurar |
| `scripts/doctor.ts`, `preflight.ts`, `setup-github.ts`, `setup-render.ts` | **Adaptar** | lista de verificación de configuración + `bun run doctor` | Ideas para la lista de verificación del panel y un doctor de CLI |
| Patrones de `tests/` (fakes para Render y GitHub, pruebas con Postgres) | **Adaptar** | `packages/testing` | Junto a las regresiones de V1 |

## Lo que deliberadamente no tomamos

| Suyo | Por qué no |
|---|---|
| Harness del SDK de Pi con herramientas exclusivas de la factory, shell de solo lectura, sin descubrimiento de `AGENTS.md`/skills | V2 ejecuta CLIs reales con total autonomía en el sandbox, además de pstack y playbooks. Nuestra seguridad proviene del límite del sandbox, las reglas de egress y las escrituras del lado del host, no de limitar las herramientas del agente |
| Flujo de etiqueta como comando (triage → spec → spec-approved → draft PR → review) | V2 usa el pipeline de etapas de V1 hasta el merge. Un modo "spec primero" podría llegar después como opción por repositorio |
| Comentarios de GitHub como única UI | V2 tiene el panel de control |
| "Sin sweeper" | Mantenemos un cron de reconciliación, porque Linear y Slack no tienen reentrega y los leases de toma de control expiran |
