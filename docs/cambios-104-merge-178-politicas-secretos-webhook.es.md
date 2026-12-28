# Cambio 104: Merge pull request #178 (políticas de repo, secretos y webhook)

Commit: `4830ecc9` - *Merge pull request #178 from ski043/fix/web-qa3-settings* (`fix(web): repo policy refuses stale tabs, secrets answer in place, and setup and settings polish`).

## Qué se hizo

El merge agrupa 31 commits de la rama `fix/web-qa3-settings`:

- **Política de repo con revisión y protección ante pestañas obsoletas**
  - `packages/db/src/repos.ts`: `policyRevision` calcula la versión del stream del último `repo.policy_changed`; `listRepoPolicies` la devuelve junto a cada repo, y `setRepoPolicy` acepta `basedOn` y devuelve `stale` si la política cambió desde la carga.
  - `apps/web/src/app/(dashboard)/repos/policy-action.ts`, `repo-policy-form.tsx`: el formulario guarda la revisión junto a los valores, adopta la que devuelve el guardado o un refresco compatible, y muestra `Not saved: this policy changed in another tab.` con `Reload` ante un rechazo `stale`. Los campos son de solo lectura mientras se guarda.
- **Secretos que se guardan y borran en el sitio**
  - `apps/web/src/components/repos/secret-form.tsx`, `apps/web/src/app/(dashboard)/repos/actions.ts`, `result.ts`: guardar o borrar responde con estado en el formulario/sección, sin navegar; conserva scroll, foco y lo escrito ante un rechazo; una nota en la sección confirma el borrado.
- **Webhook de GitHub con resultado propio por pulsación**
  - `packages/db/src/schema.ts` y migración `0059_outgoing_alex_wilder.sql`: nueva tabla `webhook_runs` (`request_id`, `outcome`, `detail`, `finished_at`).
  - `packages/db/src/github-app.ts`: `recordWebhookRun` y `webhookRunResult`; un reintento reemplaza el resultado anterior.
  - `apps/workflows/src/ops/configure-webhook.ts`: acepta `requestId` y registra cómo terminó (`configured`, `no_hook` o `failed`).
  - `apps/web/src/app/(dashboard)/setup/github-app/`: `webhook-button.tsx`, `webhook-copy.ts`, `actions.ts` y `page.tsx` muestran el resultado de la propia pulsación, piden confirmación antes de rotar y deshabilitan el botón mientras corre.
- **Setup y ajustes**
  - `apps/web/src/components/setup/save-row.tsx` unifica el patrón de guardado de las tarjetas; `setup/slack/page.tsx` usa el mismo paso numerado.
  - Ajustes de textos, botones y diseño en setup, miembros, cuenta, integraciones, página 404 y encabezados; los campos de tarifa aceptan coma decimal.
  - `packages/core/src/recipe.ts`: errores de esquema de receta convertidos en frases accionables.
  - `apps/workflows/src/sources/connect-linear.ts`: una caída de Linear falla en el último intento con `Linear could not be reached` en vez de quedarse en `Checking`.
  - Pruebas de retención con timeout de 20 s (`retention.test.ts`).
- **Documentación de verificación:** actualizados `.claude/skills/verify/*` y `docs/architecture.md` (conexión Linear, tabla `webhook_runs` y tarea `configureWebhook`).

## Archivos principales

- `packages/db/src/repos.ts`, `github-app.ts`, `schema.ts` y `drizzle/0059_outgoing_alex_wilder.sql`
- `packages/core/src/recipe.ts`
- `apps/web/src/app/(dashboard)/repos/*`, `setup/github-app/*`, `settings/*`
- `apps/web/src/components/repos/repo-policy-form.tsx`, `secret-form.tsx`, `setup/save-row.tsx`, `kit/connection.tsx`
- `apps/workflows/src/ops/configure-webhook.ts`, `sources/connect-linear.ts`

## Traducción

Se tradujeron los comentarios y JSDoc nuevos o reescritos por el PR en los archivos de `apps/web`, `apps/workflows`, `packages/core`, `packages/db` y los checks de `.claude/skills/verify/checks/`, manteniendo identificadores y código en inglés. Las guías `.claude/skills/verify/features/*.md` no tienen versión `.es.md`. `docs/architecture.es.md` sigue basado en una revisión anterior y no contiene esas secciones, así que no se modificó.

## Comprobación

- `bun run typecheck` — OK.
- `bun run lint` — OK.
- `bun test packages/core/src/recipe.test.ts apps/web/src/app/(dashboard)/setup/github-app/webhook-copy.test.ts apps/web/src/components/repos/repo-forms.test.tsx --timeout 30000` — **61 pasan, 0 fallan** (113 expectativas).
