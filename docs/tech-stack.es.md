# Software Factory V2: Stack tecnológico

Acompaña a [prd.md](../prd.md) y [architecture.md](architecture.md). La base es el stack de V1, con Neon, Vercel, Modal y T3 reemplazados por Render.

Fija las versiones exactas en `package.json` cuando se cree el andamiaje del repositorio. Las versiones siguientes son las familias que buscamos, no versiones fijadas.

## Runtime y herramientas

| Elección | Uso | Por qué |
|---|---|---|
| **TypeScript 5** (strict) | Todo | Igual que V1 |
| **Bun 1.x** | Gestor de paquetes, workspaces, scripts, ejecutor de pruebas, desarrollo local | Igual que V1. Instalaciones y pruebas rápidas |
| Runtime de producción | **Web y Cron: Bun** (incluido en el runtime nativo `node` de Render; fija la versión con `BUN_VERSION`). **Workflows: Bun** en el runtime `node` (el servicio solo acepta `node`/`python`, pero `bun` está en el PATH y arranca el servicio; confirmado en [spike 02](archive/spikes/02-live-results.md)) | [Spike 01](archive/spikes/01-desk-research.md#r5-bun-on-render). Los paquetes compartidos evitan APIs exclusivas de Bun (`bun:sqlite`, `Bun.serve`) |
| **zod 4** | Cada frontera: webhooks, eventos, payloads ACP, receta, ajustes, entorno | Igual que V1 |
| **ESLint 9** + una regla de lint de fronteras | Mantiene `packages/core` puro e impide que `apps/web` importe rutas de escritura | V1 tuvo una regresión de límites de lint; mantenla |

## Web (panel de control)

| Elección | Uso |
|---|---|
| **Next.js 16** (App Router) | Panel de control, server actions, route handlers para webhooks y SSE |
| **React 19** | UI |
| **Tailwind CSS 4** + **shadcn/ui** (primitivas Base UI) | Componentes, la misma configuración que V1 |
| **lucide-react** | Iconos |
| **motion** | Transiciones del tablero |
| **react-hook-form** + resolvers de zod | Formularios |
| **next-themes** | Tema oscuro/claro |
| **@pierre/diffs** (alternativa: react-diff-view) | Pestaña Diff |
| UI de chat/línea de tiempo | Construida sobre shadcn. Considera AI Elements o piezas de assistant-ui para renderizar mensajes y llamadas a herramientas, pero la línea de tiempo renderiza *eventos de la factory*, no mensajes del AI SDK, así que el componente es nuestro |
| SSE | Route handlers nativos con `ReadableStream`, `EventSource` en el navegador |

## Autenticación

| Elección | Uso |
|---|---|
| **Better Auth** | Sesiones, GitHub OAuth, plugin de passkeys, adaptador de Drizzle |
| Roles | Columna `role` en `users` (`owner` o `member`) más nuestra propia tabla `invites`. Los plugins admin u organization de Better Auth son opcionales y solo se usan si encajan limpiamente con un equipo por despliegue |

## Datos

| Elección | Uso |
|---|---|
| **Render Postgres** | Todo el estado duradero |
| **Drizzle ORM** + **drizzle-kit** | Esquema, migraciones, consultas (igual que V1) |
| **pg** (node-postgres) | Driver. Con pool para web, directo para migraciones |
| **Render Key Value** (compatible con Valkey/Redis) | Pub/sub para actualizaciones en vivo, leases, límites de tasa |
| **ioredis** (o `redis` v5) | Cliente KV. Elige uno al crear el andamiaje; ambos admiten pub/sub |

## Plataforma Render

| Elección | Uso |
|---|---|
| **@renderinc/sdk** | Definiciones de tareas de Workflow, disparo de ejecuciones desde web, Sandboxes (crear, exec, archivos, snapshots, política de red) |
| **Render API** (REST) | Escribir de vuelta las credenciales de la GitHub App en el grupo de entorno durante la configuración |
| Blueprint **render.yaml** | Web, workflow, cron, Key Value, Postgres, grupos de entorno |

## Integraciones

| Elección | Uso |
|---|---|
| **GitHub App** + **Octokit** (`@octokit/app`, `@octokit/rest`, `@octokit/webhooks`) | Tokens de instalación, PRs, checks, merges, reversiones, origen de issues, webhooks |
| **Linear SDK** (`@linear/sdk`) o la API GraphQL como la usaba V1 | Origen Linear |
| **Slack**: Web API (`@slack/web-api`) + firma de solicitudes | Notificaciones, interactividad, slash command, shortcut. V1 usaba solicitudes directas, y conservamos lo que se porte limpiamente |

## Lado del sandbox (incluido en la imagen base)

| Elección | Uso |
|---|---|
| Imagen base | Imagen OCI pública en GHCR (linux/amd64), importada en el grupo de sandboxes de cada despliegue con `sandboxes.images.import`. Render no compila Dockerfiles |
| **@agentclientprotocol/sdk** (ACP TypeScript SDK, protocolo v1) | El cliente ACP del driver |
| **Claude Code** mediante `@agentclientprotocol/claude-agent-acp` | Harness (el adaptador incluye `claude`) |
| **Codex** mediante `@agentclientprotocol/codex-acp` | Harness (incluye `@openai/codex`) |
| **Cursor CLI** (`agent acp`) | Harness |
| **Grok Build** (`grok agent --always-approve stdio`) | Harness |
| **@modelcontextprotocol/sdk** | Servidor MCP `factory-report` (igual que V1) |
| **pstack** + `playbooks/` | Playbooks de agente (igual que V1) |
| git, sin `gh` | El agente no tiene `gh` ni token de escritura de GitHub. Las acciones de PR pasan por las herramientas de `factory-report` |

## Pruebas

| Elección | Uso |
|---|---|
| `bun test` | Pruebas unitarias para `packages/core` y adaptadores |
| Scripts de regresión contra un Postgres desechable | El enfoque `*-regressions.ts` de V1, apuntado a una base de datos Render Postgres desechable o a un Postgres local en CI en lugar de ramas de Neon |
| Fakes en `packages/testing` | GitHub, Linear, Slack, Sandbox y un agente ACP, para que todo el pipeline se ejecute sin red |
| Guardia de modo de prueba | Los clientes reales se niegan a ejecutarse en modo de prueba (`forbidInTest` de V1) |

## Explícitamente no se usa

- **Neon** (Postgres, Auth, Realtime, Functions), reemplazado por Render Postgres, Better Auth, Key Value y el Web Service.
- **Vercel**, reemplazado por el Render Web Service.
- **Modal**, reemplazado por Render Sandboxes.
- **T3 Code**: la abstracción de harness es ACP, los hilos son sesiones ACP más disco del sandbox, y la UI es el panel de control.
- **El runner de Mac y launchd**, reemplazados por Render Workflows y el Cron Job.
