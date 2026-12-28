# Cambio 3: identificadores y nombres de rama

Este cambio añade dos piezas básicas al paquete `packages/core`:

- `ids.ts`: crea y valida los **nombres únicos** de trabajos, repositorios e intentos.
- `branch.ts`: genera el **nombre de la rama** de GitHub para cada intento.

Todavía no hay programa en ejecución: son utilidades que se usarán más adelante.

---

## 1. `ids.ts` — nombres únicos y validados

Sirve para que cada trabajo tenga una "matrícula" clara y el sistema no acepte nombres con formato incorrecto.

### `Source`: de dónde viene el ticket

Solo permite cuatro orígenes:

- `dashboard`
- `github`
- `linear`
- `slack`

### `JobId`: identificador del trabajo

Formato: `<fuente>:<id externo>`

Ejemplos válidos:

- `github:acme/web#42` → issue 42 del repositorio `acme/web`
- `linear:FAC-12` → issue FAC-12 de Linear
- `slack:C123/1700000000.000100` → mensaje de Slack
- `dashboard:job_01HX` → ticket creado en el dashboard

Ejemplos rechazados:

- `FAC-12` (no tiene fuente)
- `jira:FAC-12` (fuente no permitida)
- `linear:` (sin id)
- `linear:has space` (contiene espacio)
- ids externos de más de 200 caracteres

Funciones:

- `jobId("github", "acme/web#42")` → construye el `JobId`.
- `sourceOf(id)` → devuelve el origen (`github`, `linear`, etc.).

### `RepoFullName`: nombre del repositorio

Formato `dueño/nombre`, por ejemplo `acme/web`.
Rechaza cosas como `acme`, `acme/web/extra` o `a b/c`.

### `AttemptNumber`: número de intento

Número entero positivo: `1` (primer intento), `2` (primer reintento), etc.
Rechaza `0`, negativos y decimales.

---

## 2. `branch.ts` — nombre de la rama por intento

Función `attemptBranch(clave, intento)`:

| Intento | Rama generada |
|---|---|
| 1 | `factory/FAC-5` |
| 2 | `factory/FAC-5-a2` |
| 3 | `factory/FAC-5-a3` |

Así cada intento del agente trabaja en su propia rama y no pisa los cambios de un intento anterior.

---

## 3. Archivos añadidos o modificados

| Archivo | Qué hace |
|---|---|
| `packages/core/src/ids.ts` | Define `Source`, `JobId`, `RepoFullName`, `AttemptNumber`, `jobId()` y `sourceOf()`. |
| `packages/core/src/ids.test.ts` | Pruebas de los identificadores (válidos e inválidos). |
| `packages/core/src/branch.ts` | Define `attemptBranch()`. |
| `packages/core/src/branch.test.ts` | Prueba los nombres de rama de los intentos 1, 2 y 3. |
| `packages/core/src/index.ts` | Exporta todo lo anterior para usarlo desde otros paquetes. |

---

## 4. Para qué se usarán después

Cuando llegue un ticket:

1. `ids.ts` le asigna su `JobId` (ej. `github:acme/web#42`).
2. `branch.ts` calcula la rama de su intento (ej. `factory/FAC-5`).
3. La fábrica clona el repositorio, trabaja en esa rama y abre el Pull Request desde ella.

Son las "etiquetas internas" del trabajo: sirven para identificarlo y seguirlo durante todo su ciclo (creado, trabajando, reintento, PR, terminado).
