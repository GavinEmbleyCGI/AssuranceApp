# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Package-Specific Guidance

**Each package has its own CLAUDE.md** with integration-specific details:
- `packages/powerplatform/CLAUDE.md` - PowerPlatform (applies to all 3 PP packages)
- `packages/azure-devops/CLAUDE.md` - Azure DevOps
- `packages/core/CLAUDE.md` - Core utilities
- And similar files for other packages

**Read the relevant package CLAUDE.md when working in that package directory.**

---

## Project Overview

MCP server providing intelligent access to Microsoft PowerPlatform/Dataverse, Azure DevOps, Figma, Application Insights, Log Analytics, Azure SQL, Service Bus, SharePoint, GitHub Enterprise, Azure B2C, and Azure Storage through an MCP-compatible interface.

## Related Repositories

Sibling repos share this project's conventions but live outside the monorepo (native binaries, OS-specific tooling).

| Repo | Path | Purpose |
|------|------|---------|
| `mcp-computer-use` | `~/Repo/mcp-computer-use/` | macOS agentic computer control (Swift AX + ScreenCaptureKit). Publishes `@mcp-consultant-tools/computer-use`. macOS-only, compile-from-source. |

### Cross-repo contract

Conventions that MUST stay synchronized across this repo and every sibling. When you change one, mirror it in the other (same PR where possible) or document the divergence.

- **npx publish pipeline** — `@mcp-consultant-tools/*` scope, `-beta.N` prereleases (`npm version prerelease --preid=beta` → `npm publish --tag beta`), promote via `npm dist-tag add @package@X.Y.Z latest`.
- **npx config format** — `["-y", "--package=@mcp-consultant-tools/PACKAGE@TAG", "BINARY"]`. Binary mapping table is in this file.
- **Layering** — `services/` business logic, `tools/` thin MCP wrappers, `cli/` thin Commander wrappers. ServiceContext shared via `context-factory.ts`.
- **CLI parity** — every MCP tool has a matching CLI command.
- **Core helpers** — `@mcp-consultant-tools/core`: `createMcpServer`, `createEnvLoader`, `createCliProgram`, `loadEnvForCli`, `outputResult`, `handleCliError`, `descWithExamples`. **API changes to core ripple to sibling repos on version bump.**
- **MCP stdio hygiene** — no `console.log` in `src/`. Stderr only.
- **Env var naming** — `MCP_{PACKAGE}_{SETTING}` prefix.
- **Tool examples** — `descWithExamples()` for complex params.
- **Secret-scan allowlists** — `.secret-scan-allowlist` + `.secret-scan-longstr-allowlist` per-repo.
- **Release notes** — `docs/release-notes/vX.Y.Z-beta.N.md`, update "Changes Implemented" per change.
- **MCP local testing** — `mcp-local-tester` agent + `.claude/templates/mcp-test-runner.mjs`.

### Files copied verbatim between repos

These files are mirrored between this repo and `mcp-computer-use`. Edit both, or record a deliberate divergence below:

- `.claude/agents/mcp-local-tester.md`, `.claude/templates/mcp-test-runner.mjs` — both copies carry a `SOURCE OF TRUTH` header pointing here
- `scripts/install-hooks.sh`, `scripts/hooks/pre-commit`
- `.secret-scan-allowlist`, `.secret-scan-longstr-allowlist` — file/header aligned; per-repo pattern entries can differ

**Deliberate divergences:** `mcp-computer-use` uses `MCP_CU_*` env prefix (not the verbose `MCP_COMPUTER_USE_*`); ships no prebuilt binaries (compile-from-source on postinstall); allowlists carry extra patterns for Apple frameworks, test fixtures with fake-secret strings, and `com.1password.1password8` bundle ID.

## Release Notes Instructions

**Branch:** `{RELEASE_BRANCH}`
**Release Notes:** `docs/release-notes/{RELEASE_NOTES_FILE}`

After completing any change:
1. Update the "Changes Implemented" section in the release notes file
2. Add a brief description of what was changed
3. Commit the release notes update with the change

## Build and Development Commands

```bash
npm run build      # Build all packages
npm start          # Run server locally
npx mcp-consultant-tools  # Run directly with npx
```

## Development Approach

Before writing code: (1) State verification method, (2) Write test first, (3) Implement, (4) Verify.

**After finishing development, always test locally first.** Build the modified package(s), run the MCP local tester or manual test, and confirm the change works before asking the user to reconnect, publishing, or moving on.

**MCP Server Verification:** Ask user to make server available locally, then use MCP tools to verify.

**Safe test env:** `https://mcptests.crm4.dynamics.com` (PowerPlatform). Never use client environments unless instructed.

## MCP Local Testing (AUTOMATIC)

**CRITICAL:** When modifying any file in `packages/*/src/`, test the change locally before asking the user to reconnect, restart Claude Code, or publish to beta.

**Test runner:**
```bash
npm run build --workspace=packages/{PACKAGE}
MCP_TEST_PACKAGE="./packages/{PACKAGE}/build/index.js" \
MCP_TEST_TOOL="{TOOL_NAME}" \
MCP_TEST_ARGS='{"param":"value"}' \
node .claude/templates/mcp-test-runner.mjs
```

**Method preference:**
- **Preferred (in cmux):** launch a visible Claude Code test session via `/cmux-launch-sessions` in a new pane of the current workspace. Klemens can watch results live.
- **Fallback (no cmux):** invoke the `mcp-local-tester` subagent with `subagent_type: "mcp-local-tester"` and a prompt naming the package + tool + args.

**Result handling:** tests PASS → ask user to reconnect. Tests FAIL → fix first, do NOT ask for reconnect.

**Files:** `.claude/agents/mcp-local-tester.md` (agent), `.claude/templates/mcp-test-runner.mjs` (runner), `.claude/commands/test-mcp-local.md` (`/test-mcp-local`).

## Security: Preventing Secret Leaks

Install the pre-commit hook once: `./scripts/install-hooks.sh`. The hook scans for secret patterns; allowlists at `.secret-scan-allowlist` (keywords) and `.secret-scan-longstr-allowlist` (long strings) reduce false positives.

**Auto-bypass policy** — when the hook blocks on commit, classify each flagged line:
- **All false positives** (env var references like `process.env.CLIENT_SECRET`, CLI command names like `reset-password`, comments, import paths, doc examples) → `git commit --no-verify` automatically AND add the patterns to the relevant allowlist so it doesn't trigger next time.
- **Any real-looking secret** → STOP, alert Klemens, do NOT bypass.

**Never commit:** `.env*`, `.claude/settings.json`, `*.pem`, `*.key`, `*.p12`. **If you accidentally do:** rotate credentials immediately, remove from history with `git-filter-repo`, notify affected parties.

## Monorepo Architecture (v28+)

Workspace root with `packages/`:
- **Foundations:** `core` (shared utilities), `powerplatform-core` (internal PP library), `meta` (all integrations bundled).
- **PowerPlatform (3-package split):** `powerplatform` read-only ✅ PRODUCTION-SAFE • `powerplatform-customization` schema changes ⚠️ DEV ONLY • `powerplatform-data` data CRUD ⚠️ OPERATIONAL.
- **Azure DevOps:** `azure-devops` (work items, wiki, PRs) • `azure-devops-admin` (pipelines, admin).
- **Azure platform:** `azure-management` (ARM) • `azure-data-factory` • `application-insights` • `log-analytics` • `azure-sql` • `service-bus` • `azure-storage` • `azure-b2c`.
- **Other integrations:** `figma` • `sharepoint` • `github-enterprise` • `teams` • `1password` • `rest-api`.

Tool counts live in `README.md` (don't duplicate). **Build order:** core → service packages → meta. **Setup:** `git clone` → `npm install` → `npm run build`. Per-package env config lives in each package's `CLAUDE.md`.

## Integration Technical Documentation

Detailed implementation guides in `docs/technical/{INTEGRATION}_TECHNICAL.md`:
- PowerPlatform, Azure DevOps, Figma, Application Insights
- Log Analytics, Azure SQL, Service Bus, SharePoint
- GitHub Enterprise, Azure B2C, Azure Data Factory, REST API, Teams

Each technical doc includes: Architecture, Available Tools, Service Implementation, Error Handling, Security Considerations, and **CLI Architecture** sections.

## Documentation Structure

### Documentation Files
1. **README.md** - Project overview, quick start, CLI examples
2. **CLAUDE.md** (this file) - Development guidance, CLI maintenance strategy
3. **packages/*/CLAUDE.md** - Package-specific guidance (includes CLI Usage)
4. **docs/documentation/{integration}.md** - **Short** user-facing guides (config + notable behavior only, ~50-100 lines)
5. **docs/technical/{INTEGRATION}_TECHNICAL.md** - Comprehensive reference with XML tags for agent consumption (all tools, parameters, examples, troubleshooting, architecture)
6. **docs/plans/2026_02_19-upgrade-mcp-structure-add-cli-adapted.md** - Canonical package architecture specification

### Documentation Strategy

**User docs (`docs/documentation/`) are deliberately minimal.** They contain ONLY:
- Agent pointer comment (directs agents to the technical doc)
- One MCP config example with all env vars annotated
- Prompts table (name + one sentence)
- Notable behavior: only tools/features with business logic that directly impacts users

**Technical docs (`docs/technical/`) are comprehensive and XML-tagged.** They contain everything an agent needs: full tool reference, parameters, error handling, architecture, examples, CLI commands, security, and performance details. XML tags provide structure for reliable agent parsing.

**Rule of thumb:** If the user directly controls it (config, feature flags, prefix settings) → user doc. If an agent handles it (error recovery, validation, query syntax) → technical doc only.

### Adding Features (Mandatory Checklist)

**Adding a tool to an existing domain:**
1. Add service method in `services/{domain}-service.ts`
2. Add tool registration in `tools/{domain}-tools.ts` (catch blocks must return `isError: true`)
3. Add examples to `tool-examples.ts` for complex params (queries, JSON, enums, IDs)
4. Add matching CLI command in `cli/commands/{domain}-commands.ts`
5. Update `.env.example` if new env vars
6. Update `docs/technical/{INTEGRATION}_TECHNICAL.md` (XML-tagged tool reference)
7. Update `docs/documentation/{integration}.md` ONLY if user-facing (env vars, flags, prompts)
8. Update `README.md` and package `CLAUDE.md` if needed

**Adding a new domain within a package** (e.g. "builds" to azure-devops):
- Create `services/{domain}-service.ts`, `tools/{domain}-tools.ts`, `cli/commands/{domain}-commands.ts`
- Add getter to `ServiceContext` in `types.ts`, wire lazy init in `index.ts` AND `context-factory.ts`
- Update barrels: `services/index.ts`, `tools/index.ts`, `cli/commands/index.ts`

**Adding a new integration package:**
- Follow the canonical structure (see Architecture section). Reference: `packages/azure-devops/`.
- Update `package.json` (MCP bin, CLI bin, `commander` dep), `.env.example`, `README.md`, `scripts/publish-all.sh` PACKAGES array.
- Create package `CLAUDE.md`, `docs/documentation/{integration}.md`, `docs/technical/{INTEGRATION}_TECHNICAL.md`.
- Wire into the meta package imports.
- Add row to the binary mapping table in this file.

## Architecture

### Service-Tool-Prompt Pattern (v28+)

Every package follows a layered architecture with standardized directory structure:

**Layers:**
1. **Client** (`{name}-client.ts`) - HTTP/SDK authentication and generic request methods
2. **Services** (`services/`) - Business logic, one class per domain, no MCP/CLI concerns
3. **Tools** (`tools/`) - Thin MCP tool wrappers calling service methods
3c. **CLI** (`cli/`) - Commander.js commands wrapping service methods
4. **Prompts** (`prompts/`) - MCP prompt templates and registration (if applicable)

### Canonical Package Structure

```
packages/{name}/src/
  index.ts                    # MCP server entry (~100-150 lines)
  {name}-client.ts            # Authenticated HTTP client
  types.ts                    # ServiceContext interface
  tool-examples.ts            # descWithExamples() helper + examples
  cli.ts                      # CLI entry point (Commander.js)
  context-factory.ts          # Shared createServiceContext() for MCP + CLI
  models/
    index.ts                  # Barrel export
    api-types.ts              # Shared response/request types
  services/
    index.ts                  # Barrel export
    {domain}-service.ts       # One service per domain (target <500 lines)
  tools/
    index.ts                  # registerAllTools() aggregator + barrel
    {domain}-tools.ts         # Tool registrations per domain
  prompts/                    # If package has prompts
    index.ts                  # registerAllPrompts() aggregator
    templates.ts              # Prompt template strings/formatters
  cli/
    output.ts                 # Package-specific output wrapper
    commands/
      index.ts                # registerAllCommands() aggregator
      {domain}-commands.ts    # CLI commands per domain
```

**Reference package:** `packages/azure-devops/` (most complete multi-service example)
**Canonical spec:** `docs/plans/2026_02_19-upgrade-mcp-structure-add-cli-adapted.md`

### Naming Conventions

| Element | Convention | Example |
|---------|-----------|---------|
| Files | kebab-case | `wiki-service.ts`, `wiki-tools.ts` |
| Service classes | `{Domain}Service` | `WikiService`, `BuildService` |
| Tool registration | `register{Domain}Tools(server, ctx)` | `registerWikiTools(server, ctx)` |
| Prompt registration | `register{Domain}Prompts(server, ctx)` | `registerAnalysisPrompts(server, ctx)` |
| MCP tool IDs | kebab-case verb-noun | `get-entity-metadata`, `export-solution` |
| Barrel files | `index.ts` in every subdirectory | Re-exports + `registerAllTools()` aggregator |

### ServiceContext + Entry Point Pattern

`types.ts` defines a readonly `ServiceContext` interface with one getter per domain service. `index.ts` builds it with lazy initialization (services constructed on first access via `??=`). `context-factory.ts` mirrors this for CLI use — keep them in sync.

`index.ts` structure: imports → `createServiceContext()` → `register{Package}Tools(server)` (backward-compat export for meta) → self-executing block (`if (import.meta.url === pathToFileURL(...).href)`) using `createMcpServer()` + `createEnvLoader()` from core.

See `packages/azure-devops/` for the canonical implementation.

### Tool Organization

Split by whatever grouping fits the API: domain (`wiki-tools.ts`, `work-item-tools.ts`), service (`blob-tools.ts`, `queue-tools.ts`), or entity (`metadata-tools.ts`, `flow-tools.ts`).

### Key Design Patterns

Lazy service init • ServiceContext DI shared across MCP+CLI • barrel exports with `registerAllTools()` aggregators • backward-compatible `register{Package}Tools(server)` export for meta • token caching until near expiration • stdout suppression (dotenv silenced for MCP protocol) • optional integrations.

### ⚠️ File Size Management

**Limits:** Files >500 lines need refactoring. Hard limit: 1,000 lines.

**STOP and propose refactoring if:**
- File >500 lines OR service has 10+ methods
- Code duplication across files

### ⚠️ MCP Protocol Requirements

**NEVER use `console.log()` or write to stdout!**

MCP uses stdio transport - any non-JSON stdout corrupts the protocol.

```typescript
console.log('...');    // ❌ FORBIDDEN - writes to stdout
console.error('...');  // ✅ OK - writes to stderr
console.warn('...');   // ✅ OK - writes to stderr
```

## Tool Design Best Practices

Examples in tool descriptions materially improve LLM accuracy. The MCP SDK has no native `examples` field, so embed them in Zod `.describe()` via `descWithExamples()` from core.

**Pattern** — every package has `src/tool-examples.ts` re-exporting `descWithExamples` and defining domain-specific arrays:

```typescript
export { descWithExamples } from '@mcp-consultant-tools/core';

export const MY_EXAMPLES = [
  { label: "Common use case", value: "example value here" },
  { label: "Another pattern", value: "another example" },
];
```

```typescript
param: z.string().describe(descWithExamples("What it does", MY_EXAMPLES))
```

**Tool descriptions** (2nd arg to `server.tool()`) — 1–2 sentences, what it does (not how), include prerequisites like `requires FEATURE_FLAG=true`. **Parameter descriptions** — explain purpose, list valid values/defaults, add examples for complex params (queries, JSON, enums, IDs).

**Good examples:** real-world use cases, 2–4 diverse scenarios, realistic values matching the param type. Cover simple case, filtering/querying, and relationships. Prioritize tools with complex query syntax (WIQL, OData), JSON/object params, or multiple modes.

**New-tool checklist:** clear description • parameter descriptions with valid values/defaults • examples for complex params via `descWithExamples()` • all catch blocks return `isError: true` • matching CLI command in `cli/commands/{domain}-commands.ts`.

## CLI Usage

Every package includes a Commander.js CLI alongside the MCP server. The CLI reuses the same services and ServiceContext.

### Running a CLI

```bash
# Via npx
npx --package=@mcp-consultant-tools/azure-devops mcp-ado-cli wiki list MyProject

# Global options
mcp-ado-cli --json wiki list MyProject    # Raw JSON output
mcp-ado-cli --no-cache wiki list MyProject # Skip cache
mcp-ado-cli --env-file .env.prod wiki list MyProject # Custom env file
```

### CLI Architecture

Each package follows this pattern:
- `context-factory.ts` - Shared `createServiceContext()` (used by both MCP and CLI)
- `cli.ts` - Entry point with Commander.js program
- `cli/output.ts` - Package-specific output wrapper (sets cache dir)
- `cli/commands/{domain}-commands.ts` - One file per tool domain
- Output: Summary to stdout + JSON cached to `.context/.mcp-{abbrev}-cache/`

### Adding a CLI Command

```typescript
// In cli/commands/{domain}-commands.ts
export function registerDomainCommands(program: any, ctx: ServiceContext): void {
  const domain = program.command('domain').description('Domain operations');
  domain
    .command('action <requiredArg>')
    .option('--optional-flag <value>', 'Description')
    .action(async (requiredArg: any, opts: any) => {
      try {
        const result = await ctx.service.doAction(requiredArg, opts.optionalFlag);
        outputResult({ fileName: `action-${requiredArg}`, data: result, summary: `Done` }, getGlobalFlags(program));
      } catch (error) { handleCliError(error, 'action'); }
    });
}
```

## CLI Maintenance Strategy

CLI is a first-class citizen alongside MCP tools — **every MCP tool has a matching CLI command**. Maintaining parity is non-negotiable.

| MCP Change | CLI Action |
|------------|-----------|
| New tool / renamed / removed | Add/rename/remove command in `cli/commands/{domain}-commands.ts` (keep old as alias if already published) |
| Tool params changed | Update command arguments/options to match |
| New domain | Create `cli/commands/{domain}-commands.ts` + register in `cli/commands/index.ts` |
| New package | Create full CLI scaffold: `cli.ts`, `context-factory.ts`, `cli/output.ts`, `cli/commands/` |

### Architectural Principles

- **Services are the single source of truth.** MCP tools and CLI commands both call the same service methods. Never duplicate business logic in CLI.
- **`context-factory.ts` mirrors `index.ts`.** Every getter added to `createServiceContext()` in `index.ts` must be added to `context-factory.ts`. Common triggers: new service import, new lazy getter, changed env validation, changed client config.
- **CLI commands are thin wrappers** — ~5–15 lines: parse args, call service, format output. Complexity belongs in services.
- **Always wrap `.action()` in try/catch with `handleCliError(error, 'command-name')`.**
- **Output:** `outputResult()` for everything. Summary → stdout, full JSON → `.context/.mcp-{abbrev}-cache/`. `--json` flag outputs raw JSON only.

### Parameter Mapping Convention

| MCP Tool (Zod) | CLI Command (Commander) |
|----------------|------------------------|
| Required `z.string()` | Positional `<arg>` |
| Required `z.number()` | Positional `<arg>` (parse with `parseInt`/`parseFloat`) |
| Optional `z.string().optional()` | Option flag `--flag <value>` |
| Optional `z.boolean().optional()` | Boolean flag `--flag` |
| Optional `z.number().optional()` | `--count <n>` (parse with `parseInt`) |
| `z.enum(["a","b","c"])` | `.choices(["a","b","c"])` |
| Complex `z.object()` | JSON string argument: `JSON.parse()` |

### Core CLI Helpers (from `@mcp-consultant-tools/core`)

| Helper | Purpose |
|--------|---------|
| `createCliProgram({ name, description, version })` | Commander program with `--json`, `--no-cache`, `--env-file` options |
| `loadEnvForCli(envFilePath?)` | Loads `.env` (CLI only — MCP servers don't need this) |
| `getGlobalFlags(program)` | Extracts `{ json, cache }` from Commander opts |
| `outputResult({ fileName, data, summary, cacheDir }, flags)` | Writes summary + caches JSON |
| `handleCliError(error, commandName)` | Formats error, exits code 1 |

### Verification After CLI Changes

```bash
npm run build --workspace=packages/{package}
node packages/{package}/build/cli.js --help

# Sanity-check every CLI builds + responds to --help
for pkg in azure-devops azure-devops-admin powerplatform powerplatform-customization powerplatform-data figma application-insights log-analytics azure-sql service-bus sharepoint github-enterprise azure-b2c azure-data-factory azure-management azure-storage rest-api teams 1password; do
  node packages/$pkg/build/cli.js --help > /dev/null 2>&1 && echo "OK: $pkg" || echo "FAIL: $pkg"
done
```

### Documentation to update on CLI changes

`packages/{pkg}/CLAUDE.md` (CLI Usage) • `docs/technical/{INTEGRATION}_TECHNICAL.md` (CLI Architecture — primary reference) • binary mapping table in this file (only if a new package or rename).

## Publishing

### Safe Release Workflow

1. **Local Testing:** `npm run build` → `node build/index.js`
2. **Package Validation:** `npm pack` → `npx ./package-name.tgz`
3. **Beta Release:** `npm version prerelease --preid=beta` → `npm publish --tag beta`
4. **Create Release Notes:** `docs/release_notes/vX.Y.Z-beta.md`
5. **USER TESTING REQUIRED** - User must test beta manually
6. **Production Release:** `npm dist-tag add @package@version latest` or `npm version patch` → `npm publish`

### Version Bumping
- `npm version prerelease --preid=beta`: Beta (1.0.0 → 1.0.0-beta.1)
- `npm version patch`: Bug fixes (1.0.0 → 1.0.1)
- `npm version minor`: New features (1.0.0 → 1.1.0)
- `npm version major`: Breaking changes (1.0.0 → 2.0.0)

### Emergency Rollback
```bash
npm deprecate @package@version "Broken - use X.X.X"
npm dist-tag add @package@old-version latest
```

## Teams Announcements

For release announcements, a Teams webhook is configured for the **SI - Internal Systems** team, channel **AI Domination (working title)**.

**Webhook URL stored in:** `.env.local` (not committed to git)

**To post an announcement:**
```bash
# Read webhook URL from local env file
source .env.local

# Post message (plain text - Teams doesn't support markdown in webhooks)
curl -X POST "$TEAMS_WEBHOOK_URL" \
  -H "Content-Type: application/json" \
  -d '{"text": "Your announcement message here"}'
```

**Format requirements:**
- Teams webhooks via Power Automate accept simple JSON with a `text` field
- No markdown support - use plain text formatting
- Keep messages concise and readable

## MCP Configuration Examples

When providing MCP server configuration examples (e.g., for claude_desktop_config.json), **always include ALL environment variables** with their default values, including optional ones, unless instructed otherwise. This helps users understand all available options.

### npx Args Format (IMPORTANT)

**Always use the explicit `--package` format** when the package name differs from the binary name:

```json
"args": ["-y", "--package=@mcp-consultant-tools/PACKAGE", "BINARY"]
```

This explicitly tells npx which package to install and which binary to run. The short format `["-y", "@mcp-consultant-tools/PACKAGE"]` relies on npx inferring the binary, which can be inconsistent.

**Package to Binary Mapping:**

| Package | MCP Binary | CLI Binary |
|---------|-----------|------------|
| `@mcp-consultant-tools/powerplatform` | `mcp-consultant-tools-powerplatform` | `mcp-pp-cli` |
| `@mcp-consultant-tools/powerplatform-customization` | `mcp-pp-custom` | `mcp-pp-custom-cli` |
| `@mcp-consultant-tools/powerplatform-data` | `mcp-pp-data` | `mcp-pp-data-cli` |
| `@mcp-consultant-tools/azure-devops` | `mcp-ado` | `mcp-ado-cli` |
| `@mcp-consultant-tools/azure-devops-admin` | `mcp-ado-admin` | `mcp-ado-admin-cli` |
| `@mcp-consultant-tools/log-analytics` | `mcp-loganalytics` | `mcp-loganalytics-cli` |
| `@mcp-consultant-tools/application-insights` | `mcp-appins` | `mcp-appins-cli` |
| `@mcp-consultant-tools/azure-sql` | `mcp-sql` | `mcp-sql-cli` |
| `@mcp-consultant-tools/service-bus` | `mcp-sb` | `mcp-sb-cli` |
| `@mcp-consultant-tools/sharepoint` | `mcp-spo` | `mcp-spo-cli` |
| `@mcp-consultant-tools/figma` | `mcp-figma` | `mcp-figma-cli` |
| `@mcp-consultant-tools/github-enterprise` | `mcp-ghe` | `mcp-ghe-cli` |
| `@mcp-consultant-tools/azure-b2c` | `mcp-azure-b2c` | `mcp-azure-b2c-cli` |
| `@mcp-consultant-tools/azure-management` | `mcp-azure-mgmt` | `mcp-azure-mgmt-cli` |
| `@mcp-consultant-tools/azure-storage` | `mcp-storage` | `mcp-storage-cli` |
| `@mcp-consultant-tools/azure-data-factory` | `mcp-adf` | `mcp-adf-cli` |
| `@mcp-consultant-tools/1password` | `mcp-op` | `mcp-op-cli` |
| `@mcp-consultant-tools/rest-api` | `mcp-rest-api` | `mcp-rest-api-cli` |
| `@mcp-consultant-tools/teams` | `mcp-teams` | `mcp-teams-cli` |
| `@mcp-consultant-tools/computer-use` *(sibling repo)* | `mcp-cu` | `mcp-cu-cli` |
| `mcp-consultant-tools` (meta) | `mcp-consultant-tools` | `mcp-tools-cli` |

### Example Configuration

```json
{
  "mcpServers": {
    "log-analytics": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/log-analytics@beta", "mcp-loganalytics"],
      "env": {
        "REQUIRED_VAR": "value",
        "OPTIONAL_VAR": "default-value",
        "FEATURE_FLAG": "false"
      }
    }
  }
}
```

## TypeScript Configuration

- Target: ES2022, Module: Node16, strict mode, output: `./build`

## Context Management

See the `<context-management>` section in global `~/.claude/CLAUDE.md` — same rules apply here. Pipe verbose builds/tests to `.context/terminal/`, save MCP responses >50 lines to `.context/mcp/`, grep when needed.