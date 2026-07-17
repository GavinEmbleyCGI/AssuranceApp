# Assurance 360 Technical Architecture

## 1. Document purpose

This document describes how Assurance 360 is currently built, how it connects to Microsoft Dataverse and supporting local services, and how the application is being migrated from its Node.js backend to ASP.NET Core.

The repository currently contains two backend implementations:

| Implementation | Status | Default URL | Scope |
| --- | --- | --- | --- |
| Node.js | Current complete application | `http://127.0.0.1:4785` | All nine Assurance skills and all existing API routes |
| ASP.NET Core | Strangler migration slice | `http://127.0.0.1:4786` | Client discovery, authentication, output access, and the Dataverse connection-test skill |

The browser frontend is shared. The ASP.NET Core application serves the existing frontend files directly and does not currently replace them with Razor or Blazor.

## 2. System objectives

Assurance 360 provides a local operations interface for inspecting Power Platform and Dataverse environments. Its main responsibilities are:

- Discover configured clients and environments from the local workspace.
- Authenticate with Dataverse using an App Registration or delegated Microsoft user account.
- Run a selected assessment or documentation skill.
- Query live Dataverse metadata and operational data or inspect local solution/code packages.
- Generate Markdown, JSON, CSV, SVG, Mermaid, HTML, or Word-compatible evidence files.
- Present structured result summaries and links to generated evidence in the browser.
- Keep client secrets out of source files and generated reports.

## 3. System context

```mermaid
flowchart LR
    User[Assurance user] --> Browser[Vanilla HTML, CSS and JavaScript]
    Browser -->|JSON over local HTTP| Backend[Assurance backend]
    Backend --> Config[Client .env configuration]
    Backend --> CredMan[Windows Credential Manager]
    Backend --> TokenCache[Protected MSAL token cache]
    Backend --> Dataverse[Microsoft Dataverse Web API]
    Backend --> PPCLI[Power Platform CLI helper]
    Backend --> Source[Local solution and source packages]
    Backend --> Reports[Client Markdown and evidence folders]
    Dataverse --> Entra[Microsoft Entra ID]
    PPCLI --> Dataverse
```

The application is local-first. Both current backends bind to `127.0.0.1`, so they are not exposed to other machines by default.

## 4. Repository structure

```text
Assurance/
├── assurance-app/
│   ├── server.js                   Current Node.js backend
│   ├── package.json                Node dependency and script definition
│   └── public/
│       ├── index.html              Shared browser page
│       ├── app.js                  Shared browser behaviour and API client
│       └── styles.css              Shared presentation layer
├── Assurance.Api/                 ASP.NET controllers, middleware and hosting
├── Assurance.Core/                Shared C# contracts and abstractions
├── Assurance.Dataverse/           C# configuration, authentication and Dataverse access
├── Assurance.Skills/              Ported C# skill implementations
├── Assurance.Tests/               C# contract and repository tests
├── client-folder/                 Per-client configuration and generated evidence
├── .codex/skills/                 Codex skill instructions and report templates
├── infra/                         Azure Bicep templates
├── Assurance.sln                  ASP.NET Core solution
├── Start-AssuranceApp.ps1         Node application launcher
└── Start-AssuranceDotNetApi.ps1   ASP.NET migration-slice launcher
```

## 5. Technology stack

### 5.1 Current frontend

| Concern | Technology |
| --- | --- |
| Page structure | HTML5 |
| Styling | CSS |
| Browser behaviour | Vanilla JavaScript |
| API transport | Browser `fetch` with JSON |
| Client-side framework | None |
| Build/transpilation step | None |

The frontend is contract-driven. It loads clients and skill definitions from the backend, posts skill requests to `/api/skills/run`, and renders the returned JSON according to `skillId`.

### 5.2 Current Node backend

| Concern | Technology |
| --- | --- |
| Runtime | Node.js |
| Module style | CommonJS |
| HTTP server | Node built-in `http` module |
| Authentication library | `@azure/msal-node` |
| External command execution | PowerShell child processes and `mcp-pp-cli` |
| Dataverse access | Direct Web API requests and Power Platform CLI operations |
| Persistence | Local filesystem reports and encrypted local token cache |

The Node backend is primarily contained in `assurance-app/server.js`. It currently combines route handling, environment discovery, authentication, Dataverse access, skill orchestration, analysis logic, and report generation in one process.

### 5.3 ASP.NET Core migration backend

| Concern | Technology |
| --- | --- |
| Runtime | .NET 10 LTS |
| Web framework | ASP.NET Core Web API |
| JSON | `System.Text.Json` with camel-case naming |
| Dependency injection | Built-in ASP.NET Core container |
| Authentication | MSAL.NET |
| Protected token storage | `Microsoft.Identity.Client.Extensions.Msal` |
| HTTP resilience | `Microsoft.Extensions.Http.Resilience` standard handler |
| Tests | xUnit |

## 6. Frontend architecture

The frontend files are:

- `assurance-app/public/index.html`: semantic page structure, selectors, authentication controls, skill inputs, result tables, and output links.
- `assurance-app/public/app.js`: state management, event handling, API requests, authentication polling, validation, and result rendering.
- `assurance-app/public/styles.css`: layout, colours, responsive behaviour, status panels, forms, and output tables.

The browser maintains transient state for:

- Available clients and environments.
- Available skills.
- Selected authentication method.
- Microsoft user authentication status.
- Available solutions and model-driven apps.
- Current skill inputs and execution state.
- Returned summary and output-file metadata.

### 6.1 Frontend startup flow

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as Assurance API
    B->>A: GET /api/clients
    B->>A: GET /api/skills
    A-->>B: Client and environment metadata
    A-->>B: Skill definitions and parameters
    B->>B: Populate selectors and validate state
    opt Selected skill needs a solution or app
        B->>A: GET /api/powerplatform/solutions or /apps
        A-->>B: Available records
    end
```

### 6.2 Skill execution contract

The core request is:

```http
POST /api/skills/run
Content-Type: application/json
```

Typical request:

```json
{
  "client": "sonicfruits",
  "skillId": "dataverse-connection-test",
  "authMethod": "appreg"
}
```

Skill-specific requests may also include solution names, app IDs, reporting windows, local solution paths, or source-code paths.

Every successful response includes `skillId`, a user-facing `message`, and skill-specific result data. Skills that generate files also return `outputs` containing:

```json
{
  "name": "dataverse-connection-test.md",
  "type": "Report",
  "path": "absolute-local-path",
  "relativePath": "client-folder/sonicfruits/markdown/_connection-tests/dataverse-connection-test.md",
  "url": "/api/outputs/file?path=...",
  "copyable": true
}
```

Failures use the frontend-compatible shape:

```json
{
  "error": "Human-readable failure message",
  "correlationId": "request-correlation-id"
}
```

The Node backend currently returns `error` and optional `details`. The ASP.NET Core backend adds `correlationId` consistently.

## 7. Current Node backend architecture

### 7.1 Request processing

The Node server:

1. Creates a local HTTP server.
2. Serves files under `assurance-app/public` for non-API requests.
3. Routes `/api/*` requests through a central API handler.
4. Uses `AsyncLocalStorage` to carry the selected authentication method through an execution.
5. Validates client references and local paths.
6. Dispatches `/api/skills/run` to the selected skill implementation.
7. Writes generated files beneath the selected client's folder.
8. Returns structured JSON to the browser.

### 7.2 Node API routes

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/api/clients` | Discover clients and environments |
| `GET` | `/api/skills` | Return available skill definitions |
| `GET` | `/api/powerplatform/auth/status` | Return delegated authentication status |
| `POST` | `/api/powerplatform/auth/sign-in` | Start Microsoft device-code authentication |
| `POST` | `/api/powerplatform/auth/sign-out` | Remove the delegated account and cached token |
| `GET` | `/api/powerplatform/solutions` | List Dataverse solutions |
| `GET` | `/api/powerplatform/apps` | List model-driven apps |
| `POST` | `/api/skills/run` | Execute the selected skill |
| `POST` | `/api/powerplatform/flow-health` | Compatibility route for flow-health generation |
| `GET` | `/api/outputs/file` | Return an authorized local output file |

### 7.3 Skill dispatch

The Node backend contains a static skill catalogue and a central dispatcher. Each skill has metadata used by the UI, including:

- ID and display name.
- Category and description.
- Output descriptions.
- Required environment capabilities.
- Required input controls.
- Run-button label.
- Availability state.

The dispatcher currently uses skill ID conditions to invoke the appropriate implementation. This is one of the main areas being replaced by dependency-injected `ISkill` implementations in C#.

## 8. Skill catalogue

| Skill ID | Purpose | Data source |
| --- | --- | --- |
| `dataverse-connection-test` | Retrieve the first 20 account records and create connection evidence | Live Dataverse |
| `flow-documenter` | Document cloud flows and generate diagrams | Live Dataverse or local solution package |
| `cloud-flow-health` | Assess flow runs, success rates, failures, and expected recurrence | Live Dataverse |
| `solution-ootb-columns` | Identify OOTB columns and selected-solution dependencies | Live Dataverse or local package with limitations |
| `solution-form-customisation-review` | Classify OOTB and custom forms | Live Dataverse or local solution package |
| `solution-javascript-documentation` | Document JavaScript web resources and form usage | Live Dataverse or local solution package |
| `solution-plugin-assembly-step-review` | Document assemblies, types, steps, messages, images, fields, and tables | Live Dataverse or local package evidence |
| `deployed-code-review` | Recursively analyse source folders and C# Dataverse plug-in logic | Local source folder |
| `dynamics-app-customisation-breakdown` | Summarize customisation applied to a model-driven application | Live Dataverse and optional package evidence |

## 9. Client and environment configuration

Clients are discovered under `client-folder`.

Single-environment structure:

```text
client-folder/<client>/.env
```

Multi-environment structure:

```text
client-folder/<client>/<environment>/.env
```

The environment reference sent to the API is either `<client>` or `<client>/<environment>`.

Common non-secret Power Platform settings are:

```text
PP_ENVIRONMENT_URL
PP_TENANT_ID
PP_CLIENT_ID
PP_USER_CLIENT_ID
```

- `PP_CLIENT_ID` identifies the confidential App Registration used for application authentication.
- `PP_USER_CLIENT_ID` identifies a separate public-client registration used for delegated Microsoft user authentication.
- Usernames, passwords, and client secrets must not be placed in `.env` files.

The repository `.gitignore` excludes client `.env` files, generated client evidence, build output, and local caches.

## 10. Authentication architecture

### 10.1 App Registration flow

```mermaid
sequenceDiagram
    participant API as Assurance API
    participant CM as Windows Credential Manager
    participant E as Microsoft Entra ID
    participant D as Dataverse
    API->>CM: Read Assurance/client/dataverseapi
    CM-->>API: Client secret in process memory
    API->>E: Client credentials token request
    E-->>API: Application access token
    API->>D: Dataverse request with bearer token
    D-->>API: Dataverse response
```

The secret is read from Windows Credential Manager using targets such as:

```text
Assurance/<client>/dataverseapi
Assurance/<client>/pp
```

The secret is not returned to the browser or written into generated reports.

### 10.2 Microsoft user flow

```mermaid
sequenceDiagram
    participant B as Browser
    participant API as Assurance API
    participant E as Microsoft Entra ID
    participant D as Dataverse
    B->>API: POST /auth/sign-in
    API->>E: Start device-code flow
    E-->>API: Verification URL and user code
    API-->>B: Verification URL and user code
    B->>E: User enters code, credentials, and MFA
    B->>API: Poll GET /auth/status
    API->>E: Redeem/refresh delegated token
    E-->>API: Delegated access token
    API-->>B: Authenticated account status
    API->>D: Dataverse request as signed-in user
```

Assurance does not receive the user's password. Credentials and MFA are entered only on Microsoft's hosted sign-in page.

The Node backend uses an encrypted MSAL cache compatible with its Power Platform helper. The ASP.NET Core backend uses `Microsoft.Identity.Client.Extensions.Msal`, which applies operating-system-protected token persistence.

## 11. Dataverse and Power Platform integration

The complete Node backend uses two integration approaches:

- Direct Dataverse Web API requests for selected operations.
- `mcp-pp-cli` child processes for Power Platform inventory, solution, flow, app, and metadata operations.

Before invoking the CLI, Node maps Assurance configuration names to the environment variables expected by the Power Platform helper. For App Registration authentication, the client secret is injected only into the child-process environment.

The ASP.NET Core migration slice currently uses:

- MSAL.NET to acquire application or delegated access tokens.
- A typed `IDataverseClientFactory` abstraction.
- `HttpClient` for Dataverse Web API operations.
- The standard .NET resilience handler for transient HTTP failures.
- Cancellation tokens throughout asynchronous requests.

The first C# client operation implements the account query needed by `dataverse-connection-test`. Additional Dataverse operations will be introduced as each skill is ported.

## 12. Report and output handling

Generated evidence is stored beneath the selected client environment, normally under:

```text
client-folder/<client>/markdown/
client-folder/<client>/<environment>/markdown/
```

Examples include:

- `_connection-tests`
- `_code-review`
- `_app-customisation`
- Per-solution documentation folders

The backend returns output metadata rather than embedding entire generated files in the skill response. The browser uses `/api/outputs/file` to open a generated file.

Output access is restricted to files within the Assurance workspace and to an allowlist of supported extensions. The Node implementation also applies restrictive response headers to generated output.

## 13. ASP.NET Core architecture

```mermaid
flowchart TB
    Browser[Existing frontend] --> Api[Assurance.Api]
    Api --> Core[Assurance.Core contracts]
    Api --> Skills[Assurance.Skills]
    Skills --> Core
    Skills --> DV[Assurance.Dataverse]
    DV --> Core
    Tests[Assurance.Tests] --> Api
    Tests --> Skills
    Tests --> DV
```

### 13.1 Assurance.Api

Responsibilities:

- Configure dependency injection.
- Configure camel-case JSON serialization.
- Host the existing static frontend.
- Expose thin API controllers.
- Assign a correlation ID to every request.
- Map exceptions to the frontend-compatible error response.

Controllers currently include:

- `ClientsController`
- `SkillsController`
- `PowerPlatformAuthController`
- `OutputsController`

### 13.2 Assurance.Core

This project has no infrastructure dependency. It defines:

- `ISkill`
- `SkillDefinition`
- `SkillRunRequest`
- Client and environment records
- Authentication status records
- `IClientEnvironmentRepository`
- `IPowerPlatformAuthService`
- Shared application exceptions

The request DTO supports JSON extension data so future skill-specific input fields can be accepted without weakening the common contract.

### 13.3 Assurance.Skills

Each ported skill is represented by an `ISkill` implementation and registered through dependency injection. The API discovers registered skills rather than maintaining a controller dispatch chain.

`DataverseConnectionTestSkill` is the first completed implementation. It:

1. Validates the selected client.
2. Requests an authenticated Dataverse client from the factory.
3. Retrieves up to 20 accounts.
4. Writes the Markdown evidence report.
5. Returns the same JSON fields expected by the existing frontend.

### 13.4 Assurance.Dataverse

Responsibilities:

- Discover and parse per-environment `.env` files.
- Validate safe client references and resolved paths.
- Read App Registration secrets from Windows Credential Manager.
- Perform confidential and public-client MSAL flows.
- Persist delegated token caches using OS protection.
- Create authenticated Dataverse clients.
- Apply resilient HTTP behaviour.

### 13.5 Assurance.Tests

Current tests verify:

- The serialized connection-test result matches the frontend contract.
- Client discovery returns the expected authentication capability flags.

The first migration slice builds with zero compiler warnings and its tests pass. A live Sonic Fruits test through the C# backend retrieved 20 account records and generated the expected report output.

## 14. Error handling and observability

### Node

The Node server catches request exceptions and returns JSON containing `error` and optional diagnostic details. Child-process failures retain stdout, stderr, arguments, and exit codes for server-side diagnosis.

### ASP.NET Core

The C# middleware maps known exception categories to HTTP status codes:

| Exception | HTTP status |
| --- | ---: |
| Validation failure | 400 |
| Authentication failure | 401 |
| Missing client/output | 404 |
| Unexpected failure | 500 |

Every ASP.NET request receives an `X-Correlation-ID` response header. The same value is included in JSON error responses and structured application logs.

## 15. Local execution

### Complete Node application

```powershell
.\Start-AssuranceApp.ps1
```

Open `http://127.0.0.1:4785`.

### ASP.NET Core migration slice

```powershell
.\Start-AssuranceDotNetApi.ps1
```

Open `http://127.0.0.1:4786`.

The .NET launcher uses the per-user SDK under `%USERPROFILE%\.dotnet` when available and otherwise resolves `dotnet` from `PATH`.

## 16. Azure hosting design

The existing `infra/main.bicep` template currently targets the Node application. It provisions:

- Linux App Service Plan and App Service.
- App Service Microsoft Entra authentication.
- User-assigned managed identity.
- Azure Key Vault with RBAC.
- Private Blob containers for reports, uploads, and temporary code review.
- Log Analytics and Application Insights.
- Diagnostic settings and managed-identity role assignments.

The current template configures a Node Linux runtime and Node-specific application settings. Before the ASP.NET backend becomes the hosted implementation, the Bicep definition must be updated to an appropriate .NET App Service runtime and the deployment package must publish `Assurance.Api` rather than `assurance-app`.

## 17. Security controls

Implemented or designed controls include:

- Localhost-only binding for local execution.
- Client secrets stored outside the repository.
- Passwordless application handling of delegated user credentials.
- MFA-compatible Microsoft device-code authentication.
- Protected local MSAL token caches.
- Environment and path validation.
- Output-file root and extension restrictions.
- Private Azure storage containers.
- Managed identity for Key Vault and Blob access in Azure.
- Key Vault RBAC, soft delete, and purge protection.
- TLS 1.2 minimum in the Azure design.
- Application Insights and Log Analytics diagnostics.
- `.gitignore` exclusions for `.env`, generated client evidence, caches, and build output.

## 18. Migration strategy and current boundary

The migration follows a strangler pattern:

1. Keep the existing frontend contract stable.
2. Run the ASP.NET API beside Node.
3. Port one skill and its dependencies at a time.
4. Add a serialization contract test for each ported skill.
5. Verify live and offline outputs against the Node implementation.
6. Move route authority to ASP.NET only after parity is demonstrated.
7. Retire `assurance-app/server.js` after all routes and skills have been replaced.

Currently only `dataverse-connection-test` is fully ported. The ASP.NET `/api/skills` endpoint therefore advertises only that skill. The Node application remains required for all other skills, solution/app inventories, flow operations, and the complete production workflow.

## 19. Recommended next technical increments

1. Port solution and application inventory endpoints.
2. Introduce a temporary Node proxy for unported routes, or continue using separate ports during migration.
3. Port `flow-documenter` and its output contract.
4. Port the remaining live Dataverse skills.
5. Port local solution-package readers and deployed-code review.
6. Add FluentValidation for common and skill-specific request validation.
7. Add Serilog sinks and durable correlation-aware logging.
8. Add WireMock.NET integration tests for Dataverse error, throttling, and pagination scenarios.
9. Add CI build, test, dependency, and contract-parity gates.
10. Update the Bicep deployment from Node to .NET after feature parity.

## 20. Key design decisions

| Decision | Rationale |
| --- | --- |
| Preserve the vanilla frontend initially | Minimizes migration scope and protects the working API contract |
| Model skills as `ISkill` implementations | Removes the growing backend dispatch chain and enables unit testing |
| Keep core contracts infrastructure-free | Allows skills and API behaviour to be tested without Dataverse |
| Use camel-case `System.Text.Json` output | Maintains compatibility with the existing JavaScript renderer |
| Keep App Registration and user authentication separate | Preserves least privilege and avoids treating a confidential client as a public client |
| Use operating-system-protected token storage | Avoids custom token encryption in the new backend |
| Port one vertical slice at a time | Provides demonstrable parity before decommissioning working Node behaviour |
| Retain the existing evidence-folder structure | Avoids breaking report links and client operating practices |

