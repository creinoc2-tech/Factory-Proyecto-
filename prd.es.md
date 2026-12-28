# Software Factory V2: Requisitos del producto

Estado: borrador · Responsable: Jan · Última actualización: 2026-11-23

Documentos complementarios:

- [docs/architecture.md](docs/architecture.md): cómo está construido el sistema: componentes, modelo de datos, ciclo de vida de los jobs, el driver del sandbox y seguridad.
- [docs/tech-stack.md](docs/tech-stack.md): librerías, servicios y versiones, y por qué cada uno.
- [docs/v1-port-map.md](docs/archive/v1-port-map.md): qué copiamos, reescribimos o descartamos de la V1 ([ski043/marshal-factory](https://github.com/ski043/marshal-factory)), y qué tomamos prestado de la [plantilla software-factory](https://github.com/render-examples/software-factory) de Render con licencia MIT, con la atribución correspondiente.

---

## 1. Problema

Los desarrolladores que ya usan agentes de código a diario quieren que esos agentes trabajen en su backlog en segundo plano. Quieren volver y encontrar pull requests terminados, no cuidar sesiones de terminal. Hoy eso significa elegir entre dos malas opciones:

1. **Ejecutar los agentes en local.** Las sesiones en paralelo compiten por un único portátil. El portátil tiene que quedarse despierto, y cuando se suspende o falla, el trabajo se pierde.
2. **Encadenar herramientas en la nube a mano.** La V1 de esta factoría necesitaba Linear, Neon, un runner Mac, Modal, Vercel y GitHub, cada uno con su propia cuenta, sus secretos y sus modos de fallo. Funcionaba, pero pocos usuarios podían configurarla, y era frágil allí donde se encontraban dos de esas herramientas.

Además, en ambos casos, cuando un agente se atasca no hay una buena forma de ver qué hizo, dirigirlo y dejar que termine. O lees los logs en crudo o empiezas de nuevo.

**La V2 resuelve esto:** un único despliegue en una sola plataforma. Toma los tickets de donde los equipos ya los registran, trabaja cada uno en un sandbox de nube aislado con el agente que elijas, sobrevive a los fallos sin perder trabajo y permite que cualquiera del equipo intervenga desde el navegador en cualquier momento.

## 2. Para quién es

- **Builders en solitario y fundadores técnicos.** Quieren un equipo de agentes en segundo plano sobre sus propios repos, sin administrar infraestructura.
- **Equipos de producto pequeños (2–10 personas).** Comparten una sola factoría: cualquiera puede registrar trabajo, responder las preguntas del agente, revisar y tomar el control.
- **Builders de IA.** Han superado los bucles de agentes en local por los timeouts, los arranques en frío y las ejecuciones perdidas.

El modelo de despliegue es **una factoría por equipo**. Cada usuario despliega su propia copia con el botón Deploy to Render. Esto no es un SaaS multiinquilino alojado.

## 3. Objetivos y métricas de éxito

| Objetivo | Métrica | Meta |
|---|---|---|
| Fácil de poner en marcha | Tiempo desde que se hace clic en Deploy to Render hasta que el primer job se ejecuta en tu propio repo | ≤ 15 minutos, sin pasos de CLI en la máquina del usuario |
| Ejecuciones sólidas como una roca | Jobs perdidos o duplicados cuando se mata una Workflow task, un sandbox o el Web Service en mitad de un turno | 0. Demostrado por una suite de pruebas de caída (sección 9) |
| Resultado útil | Proporción de jobs en el repo de demo que terminan en un PR fusionado sin ediciones humanas de código | ≥ 70% |
| Feedback rápido | Tiempo desde que se etiqueta un ticket hasta el primer evento en vivo en el dashboard | ≤ 30 s con una imagen caliente |
| Fácil de intervenir | Clics desde una tarjeta de job hasta dirigir al agente | ≤ 2 |
| Barato en reposo | Coste de cómputo de un job esperando a una persona | $0 de CPU/memoria (sandbox suspendido), solo almacenamiento de snapshots |
| Coste claro | Cada job muestra su gasto de cómputo y de modelo | 100% de los jobs en harnesses que reportan uso |

Las métricas son un filtro: una petición de funcionalidad que no mueva ninguna de estas espera.

## 4. Alcance

### 4.1 Dentro del alcance (V2)

**Plataforma**

- Todo se ejecuta en Render: Web Service, Workflows, Sandboxes, Postgres, Key Value y un Cron Job, todo declarado en un único Blueprint `render.yaml` con un botón Deploy to Render.

**Fuentes.** Cada una convierte una petición entrante en un job.

- **Formulario del dashboard:** título, descripción, imágenes, repo, harness, modelo.
- **Issues de GitHub:** añade la etiqueta `factory`. Las preguntas y los estados vuelven como comentarios en el issue.
- **Linear:** añade la etiqueta `factory` a un issue sin empezar. Estado, comentarios y cambios de estado vuelven a Linear, como en la V1.
- **Slack:** `/factory`, el atajo de mensaje «Send to factory», notificaciones con botones de acción y respuesta desde Slack.

**Harnesses.** Estos son los agentes de código.

- Claude Code, Codex, Cursor y Grok Build, todos detrás de un único adaptador construido sobre el Agent Client Protocol (ACP).
- Se elige por job: la etiqueta del ticket gana al valor por defecto del repo, que gana al valor por defecto del workspace (el orden de prioridad de la V1).
- Cada proveedor puede autenticarse con una **API key** o con un **inicio de sesión por suscripción**:
  - Claude: pega un token de `claude setup-token`.
  - Codex y Grok: device code.
  - Cursor: solo API key, ya que no tiene login sin interfaz.

**Pipeline**

- Etapas heredadas de la V1: `queued → triage → investigating → implementing → verifying → pr`, más `waiting`, `merged` y `failed`.
- El bucle de arreglo de CI: cuando fallan las comprobaciones en el PR, la factoría devuelve los logs al agente.
- El bucle de conflictos: cuando main avanza y el PR tiene conflictos, el agente fusiona main y lo arregla.
- El feedback de revisión («Request changes» en el dashboard, en Slack o en una revisión de GitHub) vuelve al agente.
- Reintento tras un fallo en una rama de intento nueva (`factory/<KEY>-a2`), con una nota opcional de quien reintenta.

**Fusión**

- Autonomía por repo: `Off`, `Trial` y `Merge when confident`. El valor por defecto es **Merge when confident**.
- Los límites duros de la V1 se aplican independientemente de la confianza del agente: comprobaciones en verde en la cabeza del PR, sin conflictos, revisiones requeridas presentes (Bugbot opcional), comprobaciones verificadas en el commit cabeza.
- Después de cada fusión que hace la factoría, esta vigila main y **revierte la fusión automáticamente** si main se pone en rojo.

**Sandboxes**

- Un Render Sandbox por job, arrancado desde el snapshot caliente del repo.
- Red de salida limitada a una allowlist.
- El sandbox se suspende mientras espera y se elimina cuando el job termina. Un sweeper elimina cualquier sandbox que ningún job posea.

**Incorporación de repos**

- Añade un repo desde la instalación de la GitHub App.
- Si el repo no tiene `.factory/setup.json`, un agente escribe la receta y abre un PR con ella (comportamiento de la V1).
- Los secretos requeridos se recogen en el dashboard. Se construye un snapshot caliente y se reconstruye cada vez que cambia la receta o un lockfile.

**Dashboard**

- Tablero y lista de jobs, detalle del job con una línea de tiempo en vivo y el historial de etapas, y agentes, modelos y gasto.
- Bandeja de entrada para todo lo que necesita a una persona: preguntas, PRs por revisar, fallos, reversiones fallidas.
- Repositorios, Ajustes, Miembros y Conexiones de proveedores.

**Toma de control.** Solo en el dashboard, sin terminal en la V2.

- Línea de tiempo del agente en vivo: planes, llamadas a herramientas, ediciones de archivos, resultados de tests.
- **Dirigir (Steer):** envía un mensaje. El agente detiene su turno actual y continúa con el mensaje, en la misma sesión.
- **Interrumpir.**
- **Tomar el control / Devolver el control:** mientras se ha tomado el control, la factoría deja de hacer avanzar el job por su cuenta (sin auto-merge, sin empujones del watchdog). Una persona conduce a la vez, y el resto observa.
- Pestaña **Diff** (`git diff` en vivo contra la base), pestaña **Files** (árbol y visor) y un cuadro **Command** (ejecuta un comando y ve su salida en streaming).

**Equipo y autenticación**

- Better Auth con GitHub OAuth y passkeys.
- Roles: **owner** y **member**. Quien despliega nombra el login de GitHub del owner al desplegar (`FACTORY_OWNER_GITHUB_LOGIN`). El primer inicio de sesión de esa cuenta vincula al owner con su id de GitHub, así que otra cuenta que luego se quede con el login es rechazada. El owner invita a los miembros.
- Un registro de actividad anota quién registró, respondió, dirigió, tomó el control, fusionó, reintentó o cambió ajustes.

**Notificaciones**

- Mensajes de Slack (DM o canal), editados en el sitio una vez resueltos, como en la V1.
- Insignia de bandeja de entrada dentro de la app.

**Observabilidad**

- Registro de eventos por job en Postgres.
- Logs y métricas propios de Render para cada servicio.
- Una página de estado que muestra los webhooks de las fuentes, las conexiones de proveedores, la cuota de sandboxes y la última ejecución del sweeper.

### 4.2 Fuera del alcance (no objetivos de la V2)

- **Una terminal en el navegador o una toma de control interactiva real tipo TUI.** Es explícitamente un experimento posterior. La arquitectura deja espacio para ello ([architecture §11](docs/architecture.md#11-future-the-terminal)).
- **URLs de preview para las apps que arranca el agente.** Los Render Sandboxes aún no admiten URLs de entrada.
- T3 Code, Herdr o cualquier otro entorno de agente de escritorio en la ruta de ejecución.
- Un servicio multiinquilino alojado, facturación u organizaciones más allá de un equipo.
- GitLab, Bitbucket o repos cuya rama por defecto no sea `main` (configurable más adelante).
- Render Credential Brokering y Claude Managed Agents. Ambos están en acceso anticipado y quedan fuera de la plantilla inicial.
- Límites de gasto que detengan una ejecución. El gasto se muestra, nunca se aplica (igual que en la V1).
- App móvil. El dashboard es responsive, y con eso basta.

## 5. Flujos de usuario principales

### 5.1 Despliegue y configuración (owner)

1. Haz clic en **Deploy to Render** en el README. Render crea el Web Service, el servicio de Workflow, Postgres, Key Value y el Cron Job, y genera los secretos de cifrado y de sesión de la factoría.
2. Abre el dashboard e inicia sesión con GitHub usando el login del owner definido al desplegar. Añade una passkey.
3. La lista de comprobación de la configuración recorre:
   - la creación de la GitHub App (flujo de manifest, un clic)
   - la conexión de al menos un proveedor (API key o inicio de sesión por suscripción)
   - opcionalmente Linear (API key y webhook, creados automáticamente) y Slack (se proporciona un manifest de app)
4. **Añadir repositorio** muestra los repos a los que puede llegar la GitHub App. Elegir uno inicia la incorporación: PR de receta si hace falta, petición de secretos, snapshot caliente. El repo pasa a **Ready**.

### 5.2 Un job, de principio a fin

1. Alguien registra un job etiquetando un issue de GitHub o de Linear, usando el formulario del dashboard o `/factory` en Slack.
2. En segundos el job aparece en el tablero como `queued`, y la fuente recibe un comentario de «picked up» («recogido»).
3. El pipeline crea el sandbox del job a partir del snapshot caliente y arranca el harness elegido con el playbook de la factoría.
4. El agente reporta cada etapa. La tarjeta avanza por las etapas, y la línea de tiempo emite cada paso en streaming.
5. El agente abre un PR a través de la factoría, que hace el push y lo abre, de modo que el agente nunca tiene acceso de escritura a GitHub.
6. Si falla CI, los logs vuelven al agente y este arregla el fallo. Lo mismo ocurre cuando el PR entra en conflicto con main.
7. **Merge when confident:** si el agente tiene confianza y pasan los límites duros, la factoría fusiona, luego vigila main y revierte si se pone en rojo. En caso contrario, el PR llega a la bandeja de entrada para revisión.
8. Al fusionarse, el elemento de la fuente pasa a Done, se elimina el sandbox y el job se archiva tras un periodo de gracia.

### 5.3 El agente necesita una decisión

1. El agente reporta `waiting` con una pregunta y dos o tres opciones concretas.
2. La pregunta va a la fuente (comentario en el issue, comentario en Linear, mensaje en Slack) y a la bandeja de entrada.
3. El turno termina y el sandbox se suspende automáticamente. No se factura cómputo mientras espera.
4. Cualquiera del equipo responde: en la fuente, en la bandeja de entrada o con **Answer** en Slack.
5. La factoría reanuda el sandbox y continúa la misma sesión del agente con la respuesta.

### 5.4 Dirección y toma de control

1. Un miembro abre un job en ejecución. La línea de tiempo y la pestaña Diff están en vivo.
2. **Dirigir:** escribe «usa el helper `formatPrice` que ya existe». Se cancela el turno actual del agente y el mensaje se entrega en la misma sesión.
3. **Tomar el control:** el job queda marcado como tomado por ese miembro. El auto-merge y los empujones del watchdog se pausan para él. El miembro dirige turno a turno, navega por las pestañas Diff y Files, y ejecuta `bun test` en el cuadro Command.
4. **Devolver el control:** la factoría continúa el pipeline desde la etapa actual.

### 5.5 Fallo y reintento

1. Un job falla cuando el agente se rinde, sigue atascado tras un empujón, o un error duro se repite más allá de su presupuesto de reintentos.
2. El motivo se publica en la fuente y en la bandeja de entrada, y el elemento de la fuente vuelve a su estado sin empezar con `factory-failed`.
3. **Reintentar** (opcionalmente con una nota) inicia un nuevo intento en una rama nueva. El sandbox del intento fallido se conserva tres días para que la gente pueda inspeccionarlo.

## 6. Requisitos funcionales

Prioridad: **P0** es obligatorio para la V2, **P1** debería salir con la V2 y **P2** es deseable.

### 6.1 Jobs y pipeline

- **P0** Cada job es una fila con una máquina de estados. Un movimiento entre etapas es válido solo si está en la tabla de transiciones (`STAGE_TRANSITIONS` de la V1).
- **P0** Cada cambio de estado puede ejecutarse dos veces sin problema. Cada uno tiene un id de evento, y un evento duplicado u obsoleto se omite y se registra, nunca se aplica dos veces.
- **P0** Un sandbox por intento de job. Su id se guarda en el job antes de crearlo, así siempre se puede limpiar.
- **P0** Un turno del agente es una unidad de trabajo que se puede reintentar. Una caída de la Workflow task nunca pierde ni repite el trabajo del agente: el reintento se vuelve a enganchar al turno que sigue en curso o lee su resultado.
- **P0** Watchdog: un job en silencio recibe un empujón tras N minutos y falla tras M más. Ambos son configurables y valen 30 y 30 por defecto.
- **P0** Stop: quitar la etiqueta de la fuente, cancelar el issue o pulsar **Stop** en el dashboard detiene al agente, confirma la parada y libera el hueco (el protocolo de parada de la V1).
- **P1** Límites de concurrencia: `maxInFlight` a nivel de workspace, por repo y por inicio de sesión de suscripción.

### 6.2 Fuentes

- **P0** Una interfaz `SourceAdapter` (forma de la V1): verificación y parseo de webhooks, un respaldo por polling (`ready()`), `announceClaim`, `writeBack`, lectura de respuestas y comprobación de parada.
- **P0** Adaptadores de dashboard e issues de GitHub.
- **P0** Adaptador de Linear (portado de la V1).
- **P0** Slack: notificaciones, botones interactivos, `/factory` y el atajo de mensaje (portado de la V1).
- **P0** Cada webhook se verifica, se deduplica por id de entrega y se almacena antes de actuar sobre él.
- **P1** Enrutamiento de repos por etiqueta (grupo de etiquetas `Repository` en Linear, o `repo:<name>` en GitHub). Sin etiqueta, el job va al repo por defecto.
- **P1** Etiquetas de anulación para harness, modelo y repo.

### 6.3 Harnesses

- **P0** Un adaptador de harness construido sobre ACP, para Claude Code, Codex, Cursor y Grok Build.
- **P0** El servidor MCP `factory-report` de la factoría (reportes de etapa, preguntas, peticiones de PR, evaluación de fusión) se adjunta a cada sesión, sea cual sea el harness que la ejecute.
- **P0** Continuidad de sesión: la dirección, las respuestas, el feedback de revisión y los arreglos de CI continúan la misma sesión del agente siempre que el harness lo soporte. Donde no lo hace, la factoría inicia una sesión nueva con un resumen escrito (`resume_context` de la V1).
- **P0** Por proveedor, credenciales de **API key** y de **inicio de sesión por suscripción**, almacenadas cifradas.
- **P1** Concurrencia por login: un job en ejecución por cada inicio de sesión de suscripción, salvo que se conecten más logins (los huecos de Codex de la V1).
- **P1** Uso y coste capturados por turno allí donde el harness los reporta.

### 6.4 Sandboxes y repos

- **P0** Receta de configuración del repo en `.factory/setup.json` (esquema de la V1): runtimes, instalación, comprobaciones, secretos por nombre y una clave de calentamiento (warm key).
- **P0** Snapshot caliente por repo, reconstruido cuando cambia la receta o un lockfile en main.
- **P0** Allowlist de red de salida por sandbox: APIs de proveedores, registros de paquetes, `github.com` para descargar y hosts extra que nombre la receta.
- **P0** Auto-suspensión mientras espera, borrado al completarse y un sweeper para los sandboxes que ningún job posee.
- **P1** El agente de incorporación escribe la receta y abre el PR de receta cuando falta.

### 6.5 Fusión

- **P0** Portar la decisión de fusión de la V1: la evaluación del agente más los límites duros, con `Off`, `Trial` y `Merge when confident`, y **Merge when confident** como valor por defecto.
- **P0** Vigilancia posterior a la fusión con reversión automática, y un elemento en la bandeja de entrada si la propia reversión falla.
- **P1** «Require Bugbot review» opcional por repo.

### 6.6 Dashboard y toma de control

- **P0** Tablero y detalle de job en vivo. Las actualizaciones llegan en menos de 1 s desde que se almacena el evento.
- **P0** Bandeja de entrada con acciones: responder, aprobar y fusionar, solicitar cambios, reintentar, descartar.
- **P0** Dirigir, Interrumpir, Tomar el control y Devolver el control. Como máximo un conductor por job, y los demás pueden ver quién es.
- **P0** Pestañas Diff y Files, leídas del sandbox en vivo, que se reanuda bajo demanda.
- **P1** Cuadro Command (comandos puntuales, salida en streaming, registrados en el registro de actividad).
- **P1** Capturas de pantalla y evidencias adjuntas a la etapa de PR (las funciones de evidencia y capturas de la V1).

### 6.7 Equipo, autenticación y secretos

- **P0** Better Auth con GitHub OAuth y passkeys. El registro está cerrado salvo por invitación, aparte del login del owner definido al desplegar.
- **P0** Roles:
  - **Owner:** todo.
  - **Member:** registrar, responder, dirigir, tomar el control, aprobar fusiones, reintentar.
  - Solo el owner gestiona repos, conexiones, secretos, miembros y niveles de autonomía.
- **P0** Todos los secretos (credenciales de proveedores, secretos de repos, tokens de Linear y Slack, la clave de la GitHub App) se cifran en reposo con una clave que Render genera en el despliegue. Nunca se escriben en logs ni se envían al navegador después de guardarse.
- **P0** Registro de actividad para cada acción que hace una persona.

## 7. Requisitos no funcionales

- **Durabilidad:** cualquier componente puede fallar en cualquier momento sin perder ni duplicar un job, un turno, una fusión o una escritura de vuelta a la fuente.
- **Seguridad:**
  - El agente nunca tiene credenciales de escritura de GitHub ni credenciales de base de datos.
  - Las credenciales del modelo son el único secreto de la factoría dentro del sandbox, además de los secretos de comprobación propios del repo.
  - Los sandboxes se ejecutan con una allowlist de salida.
  - Ver [architecture §9](docs/architecture.md#9-security-model).
- **Coste en reposo:** un job en espera no cuesta CPU ni memoria. El Web Service es el único cómputo siempre encendido.
- **Rendimiento:** primer evento ≤ 30 s desde un snapshot caliente. Latencia en vivo del dashboard ≤ 1 s.
- **Portabilidad:** el despliegue de un usuario solo necesita una cuenta de Render, una cuenta de GitHub y al menos una credencial de proveedor. Linear y Slack son opcionales.
- **Testabilidad:** cada pieza de lógica de dominio (etapas, decisión de fusión, receta, parseo de fuentes) es una función pura con tests. Los dobles (fakes) de GitHub, Linear, Slack y el sandbox permiten ejecutar todo el pipeline en CI sin servicios reales (el modo de test de la V1).

## 8. Riesgos y preguntas abiertas

Necesitan un spike antes de construir sobre ellos. Los detalles y los planes de spike están en [architecture §12](docs/architecture.md#12-spikes). La investigación de escritorio está hecha ([spike 01](docs/archive/spikes/01-desk-research.md)):

- R5 está resuelto: Bun para web y cron, Node para arrancar el servicio de Workflow.
- R4 está resuelto por proveedor.
- R1, R2, R3, R6 y R8 tienen sus datos de API confirmados y aún necesitan una ejecución real.

**Trabajo previo:** Render publica su propia [plantilla software-factory](https://github.com/render-examples/software-factory), un bucle de agente mínimo impulsado por GitHub. La V2 se posiciona como la versión de grado producción de la misma idea (§4.1). Su modelo de seguridad coincide con el nuestro.

| # | Riesgo o pregunta | Por qué importa |
|---|---|---|
| R1 | Mantener un `exec` largo desde una Workflow task y volver a engancharse tras una caída de la tarea | El objetivo de durabilidad depende de ello |
| R2 | Construir y restaurar snapshots calientes, y qué tan rápido es un restore | Latencia del primer evento y coste por job |
| R3 | Cada adaptador ACP (Claude, Codex, Cursor, Grok) ejecutándose headless: `session/load`, inyección del servidor MCP, cancel, reporte de uso | Dirección, reanudación y coste por harness |
| R4 | Inicios de sesión por suscripción sin stdin (`exec` no tiene): flujos de device code (Codex, Grok) frente a pegar un token (Claude) frente a OAuth en el navegador (Cursor) | El requisito de «ambos modos de autenticación» |
| R5 | Bun como runtime de producción en Render Web Service y Workflows | Elección del stack técnico (ver [tech-stack](docs/tech-stack.md)) |
| R6 | APIs de cancelación y estado de ejecución de Render Workflows desde el Web Service | Parada y toma de control |
| R7 | Términos de los proveedores para compartir un inicio de sesión de suscripción en un equipo | Claridad legal. Mostrar un aviso por proveedor |
| R8 | Cobertura de la allowlist de salida: API, telemetría y hosts de actualización de cada harness | Harnesses fallando en silencio dentro del sandbox |

Preguntas de producto abiertas:

- Q1. Enrutamiento de repos para issues de GitHub: ¿etiqueta (`repo:<name>`) o siempre el repo propio del issue? Propuesta: el repo propio del issue, con la etiqueta como anulación para trabajo entre repos.
- Q2. ¿Deberían los members poder cambiar el nivel de autonomía de un repo? Propuesta: solo el owner.
- Q3. ¿Cuánto tiempo se conservan los jobs archivados y sus registros de eventos? Propuesta: 90 días, configurable.

## 9. Aceptación: qué significa «sólido como una roca»

La V2 está terminada cuando todo esto pasa en el repo de demo:

1. **Suite de caídas.** Cada componente se mata en cada frontera de etapa y en mitad de un turno, y cada job termina correctamente sin comentarios, PRs ni fusiones duplicados:
   - la Workflow task
   - el Web Service
   - el sandbox (suspender o borrar)
2. **Caos de webhooks.** Los webhooks duplicados, desordenados y perdidos se absorben. El respaldo por polling recoge lo que se haya perdido dentro de su intervalo.
3. **Los cuatro harnesses** llevan un ticket hasta un PR fusionado en el repo de demo.
4. **Espera y reanudación.** Un job espera 24 h, recibe una respuesta y continúa la misma sesión.
5. **Toma de control.** Un miembro dirige, toma el control, ejecuta un comando, devuelve el control y el job se fusiona.
6. **Reversión.** Una fusión que rompe main se revierte automáticamente.
7. **Despliegue limpio.** Un Deploy to Render en una cuenta nueva llega a un primer job en ejecución en ≤ 15 minutos usando solo el dashboard.
