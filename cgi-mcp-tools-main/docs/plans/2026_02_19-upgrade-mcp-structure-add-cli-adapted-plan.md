# Implementation Plan: Upgrade MCP Structure & Add CLI

**Date:** 2026-02-19
**Reference:** `2026_02_19-upgrade-mcp-structure-add-cli-adapted.md`
**Branch:** `release/28.0` (after publishing v27 to production)

---

## Table of Contents

1. [Overview](#1-overview)
2. [Prerequisites — Ship v27 to Production](#2-prerequisites--ship-v27-to-production)
3. [Stage 1 — Pilot: Azure DevOps](#3-stage-1--pilot-azure-devops)
4. [Stage 2 — Core Package Upgrades](#4-stage-2--core-package-upgrades)
5. [Stage 3 — Standalone Packages](#5-stage-3--standalone-packages)
6. [Stage 4 — PowerPlatform Packages (Shared Core)](#6-stage-4--powerplatform-packages-shared-core)
7. [Stage 5 — Meta Package & Publish Script](#7-stage-5--meta-package--publish-script)
8. [Stage 6 — Slash Commands & Release Workflow Upgrades](#8-stage-6--slash-commands--release-workflow-upgrades)
9. [Stage 7 — Documentation Updates](#9-stage-7--documentation-updates)
10. [Package Inventory & Binary Mapping](#10-package-inventory--binary-mapping)
11. [Risk Mitigation](#11-risk-mitigation)
12. [Definition of Done](#12-definition-of-done)

---

## 1. Overview

### What We're Doing

Upgrading every package in the monorepo to follow the **Service-Tool-Prompt-CLI** pattern from the adapted architecture document. This adds:

1. **CLI entry point** (`cli.ts`) alongside the MCP server (`index.ts`) for every package
2. **Modular file structure** — services, tools, prompts, and CLI commands in separate directories
3. **ServiceContext dependency injection** — shared between MCP and CLI layers
4. **Barrel exports** — clean `index.ts` files in each subdirectory
5. **commander-based CLI** — `outputResult()` with JSON caching

### What We're NOT Doing

- Changing package names (keeping `@mcp-consultant-tools/{name}`)
- Changing MCP tool IDs (all kebab-case verb-noun IDs stay identical)
- Changing environment variable names
- Changing authentication flows
- Removing any existing functionality
- Changing the naming convention to SmartImpact/SI (keeping our own)

### What Must Continue Working

- Beta release workflow (`/release_workflow_beta`)
- Production release workflow (`/release_workflow`)
- `publish-all.sh` script
- Local MCP testing via `mcp-local-tester` agent
- All existing MCP server binaries (e.g., `mcp-ado`, `mcp-pp`)
- All existing tool IDs and parameter schemas

---

## 2. Prerequisites — Ship v27 to Production

> **Status: COMPLETE** — v27.0.0 shipped to production, release/28.0 branch created.

**Before starting any upgrade work**, the current release/27.0 branch must be finalized and shipped.

### Steps

1. ~~**Finalize v27 beta testing** — confirm all beta packages are validated~~ ✅
2. ~~**Run `/release_workflow`** — promote v27.0.0-beta.N → v27.0.0 (production)~~ ✅
3. ~~**Merge release/27.0 → main** — standard merge + git tag `v27.0.0`~~ ✅
4. ~~**Create release/28.0 branch** from main~~ ✅
5. ~~**Initialize v28.0.0-beta.1 release notes** — mention this is the architecture upgrade release~~ ✅

### Why This Comes First

- Clean separation: v27 = last release with old structure, v28 = new structure
- No risk of the upgrade breaking in-flight v27 features
- Clear rollback point if needed

---

## 3. Stage 1 — Pilot: Azure DevOps

> **Status: COMPLETE** — Published as `28.0.0-beta.1` on 2026-02-20. CLI deferred to a later beta.

**Package:** `@mcp-consultant-tools/azure-devops`
**Why:** Used daily, standalone (no shared core beyond `core`), medium complexity (39 base tools + 7 PR write = 46 total, 4 prompts), good test coverage through daily use.

### 3.1 Current State Analysis

```
packages/azure-devops/src/
├── index.ts                    # 2,623 lines (MCP server + ALL tool registrations)
├── AzureDevOpsService.ts       # 2,342 lines (ALL business logic)
├── tool-examples.ts            # 191 lines (already extracted)
└── sync/                       # ~1,900 lines (work item sync utilities)
    ├── index.ts
    ├── file-utils.ts
    ├── git-utils.ts
    ├── html-converter.ts
    ├── html-detection.ts
    ├── markdown-serializer.ts
    └── task-serializer.ts
```

**Problems:**
- `index.ts` at 2,623 lines — 2.6x over the 1,000-line hard limit
- `AzureDevOpsService.ts` at 2,342 lines — 2.3x over the hard limit
- No separation between tool registration and business logic
- No CLI support
- No ServiceContext dependency injection

### 3.2 Target State (Actual — as built in beta.1)

```
packages/azure-devops/src/
├── index.ts                          # 131 lines — MCP server entry + backward-compatible exports
├── azure-devops-client.ts            # 177 lines — HTTP client with PAT auth
├── types.ts                          # 23 lines — ServiceContext interface (lazy getters)
├── models/
│   ├── index.ts                      # Barrel export
│   └── api-types.ts                  # 132 lines — All TypeScript interfaces
├── services/
│   ├── index.ts                      # Barrel export
│   ├── wiki-service.ts               # 475 lines — Wiki operations
│   ├── work-item-service.ts          # 392 lines — Work item CRUD + WIQL
│   ├── pull-request-service.ts       # 575 lines — PR operations
│   ├── build-service.ts              # 249 lines — Build troubleshooting
│   ├── variable-group-service.ts     # 74 lines — Variable group access
│   ├── sync-service.ts               # 588 lines — Wraps sync/ utilities + work-item-service
│   └── configuration-service.ts      # 26 lines — Config/project info (reads process.env)
├── tools/
│   ├── index.ts                      # 36 lines — registerAllTools() (39 base + 7 PR write)
│   ├── wiki-tools.ts                 # 203 lines — 9 wiki tools
│   ├── work-item-tools.ts            # 278 lines — 10 work item tools
│   ├── pull-request-tools.ts         # 303 lines — 6 read + 7 write PR tools
│   ├── build-tools.ts                # 73 lines — 3 build tools
│   ├── variable-group-tools.ts       # 42 lines — 2 variable group tools
│   ├── sync-tools.ts                 # 208 lines — 8 sync tools
│   └── configuration-tools.ts        # 40 lines — 1 config tool
├── prompts/
│   ├── index.ts                      # 111 lines — registerAllPrompts() (4 prompts)
│   └── templates.ts                  # 140 lines — 4 prompt template formatters
├── tool-examples.ts                  # 191 lines — Unchanged
└── sync/                             # ~1,900 lines — Unchanged (already modular)
    ├── index.ts
    ├── file-utils.ts
    ├── git-utils.ts
    ├── html-converter.ts
    ├── html-detection.ts
    ├── markdown-serializer.ts
    └── task-serializer.ts
```

**Deferred from beta.1 (planned for later beta):**
```
├── cli.ts                            # CLI entry (commander)
├── cli/
│   ├── context.ts                    # createCliContext()
│   ├── output.ts                     # outputResult() with .mcp-ado-cache/
│   └── commands/                     # CLI command files
└── __tests__/                        # Integration tests
```

### 3.3 Implementation Steps

#### Step 1: Create the client layer (`azure-devops-client.ts`) ✅ DONE

Extracted HTTP client logic from `AzureDevOpsService` → `azure-devops-client.ts` (177 lines):
- PAT-based authentication header construction
- Generic `get<T>()`, `post<T>()`, `patch<T>()`, `put<T>()`, `del<T>()` methods
- `requestRaw<T>()` for wiki ETag handling (returns full axios response)
- Base URL construction from `AZUREDEVOPS_ORGANIZATION`
- API version handling
- Read-only accessors: `organization`, `apiVersion`, `config`

#### Step 2: Define ServiceContext (`types.ts`) ✅ DONE

Created `types.ts` (23 lines) with lazy getter pattern instead of factory methods:

```typescript
export interface ServiceContext {
  readonly client: AzureDevOpsClient;
  readonly wiki: WikiService;
  readonly workItem: WorkItemService;
  readonly pullRequest: PullRequestService;
  readonly build: BuildService;
  readonly variableGroup: VariableGroupService;
  readonly sync: SyncService;
  readonly configuration: ConfigurationService;
}
```

Also created `models/api-types.ts` (132 lines) with all TypeScript interfaces.

#### Step 3: Extract services from `AzureDevOpsService.ts` ✅ DONE

Split the 2,342-line monolith into 7 domain-specific service classes:

| Service | Lines | Notes |
|---------|-------|-------|
| `wiki-service.ts` | 475 | 11 public + 6 private, uses `requestRaw()` for ETag |
| `work-item-service.ts` | 392 | 12 public, uses `marked`, `getAllLargeTextFields` |
| `pull-request-service.ts` | 575 | 15 public + 2 private |
| `build-service.ts` | 249 | 3 public + 1 private (`filterLogContent`) |
| `variable-group-service.ts` | 74 | 2 public |
| `sync-service.ts` | 588 | Wraps sync/ utilities + work-item-service calls |
| `configuration-service.ts` | 26 | Reads process.env directly (no constructor args) |

**Key detail:** `SyncService` constructor takes only `WorkItemService` (not client + workItemService). `ConfigurationService` takes no constructor args.

#### Step 4: Extract tool registrations from `index.ts` ✅ DONE

Split into 7 tool files, 39 base + 7 conditional PR write = 46 total tools:

| File | Tools | Lines |
|------|-------|-------|
| `configuration-tools.ts` | 1 | 40 |
| `wiki-tools.ts` | 9 | 203 |
| `work-item-tools.ts` | 10 | 278 |
| `pull-request-tools.ts` | 6+7 | 303 |
| `build-tools.ts` | 3 | 73 |
| `variable-group-tools.ts` | 2 | 42 |
| `sync-tools.ts` | 8 | 208 |

All tool IDs, parameter schemas, and response formats remain identical.

#### Step 5: Extract prompts ✅ DONE

Created `prompts/templates.ts` (140 lines) with 4 formatter functions and `prompts/index.ts` (111 lines) with `registerAllPrompts()`.

#### Step 6: Rewrite `index.ts` (MCP entry) ✅ DONE

Reduced from 2,623 lines to 131 lines. Uses `createServiceContext()` with `??=` lazy getters. Maintains `registerAzureDevOpsTools(server)` export for meta package backward compatibility. Re-exports `AzureDevOpsClient` and `AzureDevOpsConfig` for backward compatibility.

Old `AzureDevOpsService.ts` (2,342 lines) deleted.

#### Step 7–13: CLI and integration tests — DEFERRED

CLI (`cli.ts`, `cli/` directory) deferred to a later beta. The MCP server binary (`mcp-ado`) works unchanged. Integration tests also deferred — MCP local tester + user validation provides sufficient coverage for beta.

#### Step 14: Beta publish and test ✅ DONE

1. ~~Bump to `28.0.0-beta.1`~~ ✅
2. ~~Publish with `--tag beta`~~ ✅ (published 2026-02-20)
3. User tests MCP server in daily workflow — **IN PROGRESS**
4. ~~User tests CLI commands~~ — Deferred (CLI not yet implemented)
5. Iterate on any issues (beta.2, beta.3, etc.) — **PENDING**

### 3.4 Rollback Plan

If Stage 1 fails:
- The old `index.ts` and `AzureDevOpsService.ts` are in git history
- No other packages are affected
- Can revert to v27 at any time

### 3.5 Success Criteria

- [x] All 39 base MCP tools work identically (same IDs, same params, same responses) — verified via `mcp-local-tester`
- [x] All 4 prompts registered and working
- [ ] CLI commands work for core operations — **DEFERRED** to later beta
- [x] No file exceeds 500 lines (1,000 hard limit) — largest file is `sync-service.ts` at 588 lines
- [x] Beta release workflow succeeds — published `28.0.0-beta.1` on 2026-02-20
- [ ] User validates in daily workflow for at least 2 working days — **IN PROGRESS**

---

## 4. Stage 2 — Core Package Upgrades

**Package:** `@mcp-consultant-tools/core`

The core package is small (3 files) but needs updates to support the CLI pattern across all packages.

### 4.1 Changes Required

1. **Add shared CLI utilities** to core:
   - `outputResult()` base implementation (packages can extend)
   - `createCliContext()` helper pattern
   - `loadEnvForCli()` — env loading for CLI (without stdout suppression since CLI uses stdout)

2. **Add `commander` as peer dependency** (or optional dependency)

3. **Export new utilities** from barrel file

### 4.2 What Stays the Same

- `createMcpServer()` — unchanged
- `createEnvLoader()` — unchanged
- `createErrorResponse()` / `createSuccessResponse()` — unchanged
- `auditLogger` — unchanged

---

## 5. Stage 3 — Standalone Packages

> **Batch A Status: ✅ COMPLETE** — 5 packages refactored to modular architecture, published as `28.0.0-beta.2` on 2026-02-20. CLI deferred.

After Stage 1 proves the pattern works, upgrade remaining standalone packages (those that don't share a core with other packages).

### Upgrade Order (by complexity, simplest first)

| # | Package | Current Tools | Complexity | Status |
|---|---------|---------------|------------|--------|
| 1 | `figma` | 4 tools | Very low | ✅ Batch A — `28.0.0-beta.2` |
| 2 | `azure-b2c` | 11 tools | Low | ✅ Batch A — `28.0.0-beta.2` |
| 3 | `service-bus` | 8 tools | Low | ✅ Batch A — `28.0.0-beta.2` |
| 4 | `rest-api` | 6 tools | Low | ✅ Batch A — `28.0.0-beta.2` |
| 5 | `teams` | 7 tools | Low | ✅ Batch A — `28.0.0-beta.2` |
| 6 | `application-insights` | 10 tools | Low | ✅ Batch B — `28.0.0-beta.3` |
| 7 | `log-analytics` | 13 tools | Low-Med | ✅ Batch B — `28.0.0-beta.3` |
| 8 | `azure-sql` | 12 tools | Low-Med | ✅ Batch B — `28.0.0-beta.3` |
| 9 | `azure-data-factory` | 23 tools | Low-Med | ✅ Batch B — `28.0.0-beta.3` |
| 10 | `azure-management` | 26 tools | Low | ✅ Batch B — `28.0.0-beta.3` |
| 11 | `sharepoint` | 16-22 tools | Medium | ✅ Batch C — `28.0.0-beta.4` |
| 12 | `github-enterprise` | 22 tools | Medium | ✅ Batch C — `28.0.0-beta.4` |
| 13 | `azure-devops-admin` | ~20 tools | Medium | ✅ Batch C — `28.0.0-beta.4` |
| 14 | `azure-storage` | 47 tools | High | ✅ Batch C — `28.0.0-beta.4` |

### Per-Package Upgrade Steps (Template)

For each package, repeat the pattern established in Stage 1:

1. **Analyze** current `index.ts` and service file sizes
2. **Extract** client layer (if not already separated)
3. **Define** `ServiceContext` in `types.ts`
4. **Split** services into domain-specific classes
5. **Extract** tool registrations into `tools/` directory
6. **Extract** prompts into `prompts/` directory (if applicable)
7. **Add** CLI entry (`cli.ts`) and commands (`cli/commands/`)
8. **Update** `package.json` with CLI binary
9. **Test** MCP server (mcp-local-tester) and CLI
10. **Update** package CLAUDE.md and documentation

### Parallelization

Multiple packages can be upgraded simultaneously since they're independent. Recommended batches:

- **Batch A** (quick wins): `figma`, `azure-b2c`, `service-bus`, `rest-api`, `teams` — ✅ **COMPLETE** (published as `28.0.0-beta.2` on 2026-02-20, CLI deferred)
- **Batch B** (medium): `application-insights`, `log-analytics`, `azure-sql`, `azure-data-factory`, `azure-management` — ✅ **COMPLETE** (published as `28.0.0-beta.3` on 2026-02-20, CLI deferred)
- **Batch C** (larger): `sharepoint`, `github-enterprise`, `azure-devops-admin`, `azure-storage` — ✅ **COMPLETE** (refactored on 2026-02-20, CLI deferred)

---

## 6. Stage 4 — PowerPlatform Packages (Shared Core)

**Packages:**
- `@mcp-consultant-tools/powerplatform-core` (shared services/auth)
- `@mcp-consultant-tools/powerplatform` (read-only, 41 tools)
- `@mcp-consultant-tools/powerplatform-customization` (schema changes, 59 tools)
- `@mcp-consultant-tools/powerplatform-data` (data CRUD, 8 tools)

### 6.1 Special Considerations

These packages share `powerplatform-core` which already has a well-structured service layer (45 files across `auth/`, `client/`, `services/`, `utils/`). The upgrade here is primarily about:

1. **powerplatform-core** — Already well-structured. May need minor adjustments to export a `ServiceContext` type that all 3 consumer packages share.

2. **Each PP package** — Needs:
   - Tool registrations extracted to `tools/` directory
   - Prompts extracted to `prompts/` directory
   - CLI entry point added
   - CLI commands added (calling into powerplatform-core services)

### 6.2 Shared CLI Client

Since all 3 PP packages share the same auth and client from `powerplatform-core`, the CLI context can reuse the same client initialization. Consider adding a shared `createPowerPlatformCliContext()` to `powerplatform-core`.

### 6.3 CLI Binary Names

| Package | MCP Binary (existing) | CLI Binary (new) |
|---------|----------------------|------------------|
| `powerplatform` | `mcp-pp` | `mcp-pp-cli` |
| `powerplatform-customization` | `mcp-pp-custom` | `mcp-pp-custom-cli` |
| `powerplatform-data` | `mcp-pp-data` | `mcp-pp-data-cli` |

### 6.4 Upgrade Order

1. `powerplatform-core` — Add ServiceContext type, shared CLI context
2. `powerplatform-data` — Smallest (8 tools), upgrade first
3. `powerplatform` — Read-only (41 tools), upgrade second
4. `powerplatform-customization` — Largest (59 tools), upgrade last

---

## 7. Stage 5 — Meta Package & Publish Script

### 7.1 Meta Package

The `mcp-consultant-tools` meta package aggregates all integrations. Updates needed:

1. **Import and register** all CLI commands from all packages (optional — meta CLI may not be needed if individual CLIs exist)
2. **Update dependencies** to include `commander` if meta gets a CLI
3. **Decision point:** Does the meta package need its own CLI, or is it MCP-only?
   - **Recommendation:** Meta stays MCP-only. Users who want CLI use the individual package CLIs.

### 7.2 Publish Script Updates

Update `scripts/publish-all.sh`:

1. **Add missing packages** to the `PACKAGES` array:
   ```bash
   PACKAGES=(
     "core"
     "powerplatform-core"          # NEW — must come before PP packages
     "application-insights"
     "azure-b2c"                   # NEW
     "azure-data-factory"          # NEW
     "azure-devops"
     "azure-devops-admin"          # NEW
     "azure-management"            # NEW
     "azure-sql"
     "azure-storage"               # NEW
     "figma"
     "github-enterprise"
     "log-analytics"
     "powerplatform"
     "powerplatform-customization"
     "powerplatform-data"
     "rest-api"                    # NEW
     "service-bus"
     "sharepoint"
     "teams"                       # NEW
     "meta"
   )
   ```

2. **Update verification loop** to include all packages

3. **Add CLI build verification** — check that `build/cli.js` exists for packages that have CLI

---

## 8. Stage 6 — Slash Commands & Release Workflow Upgrades

### 8.1 Release Workflow Beta (`/release_workflow_beta`)

**File:** `.claude/commands/release_workflow_beta.md`

#### Changes:

1. **Update package list** in pre-publish validation to include all packages (currently hardcoded to 13, should be dynamic or list all ~20)

2. **Add CLI build verification step:**
   ```bash
   # Verify CLI builds exist for packages with CLI
   for pkg in azure-devops application-insights ...; do
     [ -f "packages/$pkg/build/cli.js" ] && echo "✅ $pkg CLI" || echo "⚠️  $pkg CLI - MISSING"
   done
   ```

3. **Add CLI test step** (post-publish):
   ```bash
   # Quick smoke test of CLI
   npx --package=@mcp-consultant-tools/azure-devops@beta mcp-ado-cli config
   ```

4. **Update handoff section** to mention both MCP and CLI testing:
   ```
   ### To test MCP:
   npx --package=@mcp-consultant-tools/{PACKAGE}@beta mcp-{abbrev}

   ### To test CLI:
   npx --package=@mcp-consultant-tools/{PACKAGE}@beta mcp-{abbrev}-cli --help
   ```

### 8.2 Release Workflow Production (`/release_workflow`)

**File:** `.claude/commands/release_workflow.md`

#### Changes:

1. **Same package list updates** as beta workflow
2. **CLI verification** in pre-publish validation
3. **Update merge checklist** to verify CLI binaries are in build output

### 8.3 Beta Release Agent

**File:** `.claude/agents/beta-release.md`

#### Changes:

1. **Update build verification** to check CLI builds
2. **Update package list** in Phase 3 (pre-publish validation)
3. **Add CLI smoke test** in Phase 7 (handoff)

### 8.4 Release Notes Commit Push

**File:** `.claude/commands/releasenotes-commit-push.md` and `.claude/agents/releasenotes-commit-push.md`

#### Changes:

1. **No structural changes needed** — this workflow is package-agnostic
2. Minor: Update any hardcoded package counts in comments

### 8.5 Publish-All Script

**File:** `scripts/publish-all.sh`

#### Changes (detailed in Stage 5):

1. Add all missing packages to `PACKAGES` array
2. Update banner version number
3. Add CLI build verification
4. Update "Next steps" output

### 8.6 New Slash Command: `/test-cli`

**File:** `.claude/commands/test-cli.md` (NEW)

A new command to smoke-test CLI binaries after build:

```
TEST CLI BINARIES

For each package with a CLI binary:
1. Build the package
2. Run `node packages/{name}/build/cli.js --help`
3. Verify it prints usage information without errors
4. Report results
```

### 8.7 MCP Local Tester Agent Updates

**File:** `.claude/agents/mcp-local-tester.md`

#### Changes:

1. Continue testing MCP server as before (no changes to MCP testing)
2. Optionally add a CLI test mode for verifying CLI commands work

---

## 9. Stage 7 — Documentation Updates

### 9.1 Per-Package Documentation

For EVERY package that gets upgraded, update these files:

| File | What to Update |
|------|----------------|
| `packages/{name}/CLAUDE.md` | Add CLI section, update file structure, add CLI binary name |
| `packages/{name}/README.md` | Add CLI usage section, update quick start |
| `packages/{name}/.env.example` | No changes (env vars shared between MCP and CLI) |
| `docs/documentation/{NAME}.md` | Add CLI quick start section alongside MCP config |
| `docs/technical/{NAME}_TECHNICAL.md` | Update architecture section to show Service-Tool-Prompt-CLI layers |

### 9.2 Root-Level Documentation

| File | What to Update |
|------|----------------|
| `CLAUDE.md` | Update Package to Binary Mapping table (add CLI binaries), update architecture section, add CLI section |
| `README.md` | Add CLI usage section, update tool counts, add CLI install instructions |
| `docs/documentation/RELEASE_PROCESS.md` | Add CLI verification steps to release process |

### 9.3 Documentation Template for CLI Section

Each package's user-facing docs (`docs/documentation/{NAME}.md`) should add:

```markdown
## CLI Usage

### Installation

```bash
# Install globally
npm install -g @mcp-consultant-tools/{name}

# Or run directly with npx
npx --package=@mcp-consultant-tools/{name} mcp-{abbrev}-cli
```

### Commands

```bash
# Show help
mcp-{abbrev}-cli --help

# Example: [most common operation]
mcp-{abbrev}-cli [command] [args]
```

### Output Caching

CLI commands save full JSON responses to `.mcp-{abbrev}-cache/` for later reference.
Add `.mcp-{abbrev}-cache/` to your `.gitignore`.
```

### 9.4 CLAUDE.md Package Binary Mapping Update

Update the table in root `CLAUDE.md`:

```markdown
| Package | MCP Binary | CLI Binary |
|---------|-----------|------------|
| `@mcp-consultant-tools/powerplatform` | `mcp-pp` | `mcp-pp-cli` |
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
| `@mcp-consultant-tools/azure-storage` | `mcp-storage` | `mcp-storage-cli` |
| `@mcp-consultant-tools/azure-data-factory` | `mcp-adf` | `mcp-adf-cli` |
| `@mcp-consultant-tools/rest-api` | `mcp-rest-api` | `mcp-rest-api-cli` |
| `@mcp-consultant-tools/teams` | `mcp-teams` | `mcp-teams-cli` |
| `mcp-consultant-tools` (meta) | `mcp-consultant-tools` | N/A (MCP only) |
```

---

## 10. Package Inventory & Binary Mapping

### Complete Package List (Current State → Target)

| Package | Current Files | Est. Service Split | CLI Priority |
|---------|--------------|-------------------|-------------|
| **core** | 3 files | N/A (utilities) | N/A |
| **powerplatform-core** | 45 files | Already split | N/A (library) |
| **azure-devops** | 10 files, 2 oversized | 6 services | HIGH (daily use) |
| **azure-devops-admin** | ~8 files | 4-5 services | MEDIUM |
| **powerplatform** | ~8 files | Uses PP-core | MEDIUM |
| **powerplatform-customization** | ~10 files | Uses PP-core | MEDIUM |
| **powerplatform-data** | ~5 files | Uses PP-core | LOW (8 tools) |
| **application-insights** | ~5 files | 2-3 services | MEDIUM |
| **log-analytics** | ~6 files | 2-3 services | MEDIUM |
| **azure-sql** | ~5 files | 2 services | MEDIUM |
| **service-bus** | ~5 files | 2 services | LOW |
| **sharepoint** | ~8 files | 3-4 services | MEDIUM |
| **github-enterprise** | ~8 files | 3-4 services | MEDIUM |
| **azure-b2c** | ~5 files | 2 services | LOW |
| **azure-storage** | ~10 files | 5-6 services | LOW (last) |
| **azure-data-factory** | ~5 files | 2 services | LOW |
| **azure-management** | ~3 files | 1-2 services | LOW |
| **rest-api** | ~3 files | 1 service | LOW |
| **teams** | ~3 files | 1-2 services | LOW |
| **figma** | ~3 files | 1 service | LOW |
| **meta** | ~3 files | N/A (aggregator) | N/A |

### New Dependencies

All packages will add:
```json
"dependencies": {
  "commander": "^14.0.3"
}
```

---

## 11. Risk Mitigation

### Risk 1: Breaking MCP Tool Behavior

**Mitigation:**
- Tool IDs and parameter schemas must remain identical
- Run `mcp-local-tester` agent after every package upgrade
- User validates pilot (azure-devops) for 2+ working days before proceeding

### Risk 2: Breaking the Release Pipeline

**Mitigation:**
- Ship v27 to production BEFORE starting any upgrades
- First beta of v28 includes ONLY the azure-devops upgrade
- Verify `/release_workflow_beta` works for that single package before upgrading others
- Keep `publish-all.sh` backward-compatible (new packages are additive)

### Risk 3: Oversized Refactoring Scope

**Mitigation:**
- Stage 1 (pilot) proves the pattern on one package
- Remaining packages follow a proven template
- Batch upgrades to control scope
- Each batch gets its own beta release cycle

### Risk 4: CLI Introduces Bugs in MCP Layer

**Mitigation:**
- CLI and MCP share ServiceContext but have separate entry points
- CLI code is purely additive — it doesn't modify any existing MCP code
- CLI uses the same service methods that MCP tools use (tested code)

### Risk 5: Monorepo Build Breakage

**Mitigation:**
- TypeScript project references (`tsconfig.json` `references` field) ensure correct build order
- `npm run build` from root must pass after each package upgrade
- Test builds frequently during upgrades

---

## 12. Definition of Done

### Per-Package Checklist

- [ ] File structure follows the adapted architecture document
- [ ] No file exceeds 500 lines (with 1,000 hard limit)
- [ ] ServiceContext defined in `types.ts`
- [ ] Services extracted into `services/` directory
- [ ] Tools extracted into `tools/` directory with `registerAllTools()`
- [ ] Prompts extracted into `prompts/` directory with `registerAllPrompts()` (if applicable)
- [ ] CLI entry point at `cli.ts` with `commander`
- [ ] CLI commands in `cli/commands/` with `registerAllCommands()`
- [ ] CLI output helper in `cli/output.ts` with cache directory
- [ ] Barrel exports in each subdirectory
- [ ] `package.json` updated with CLI binary
- [ ] `.gitignore` updated with cache directory
- [ ] All MCP tools pass via `mcp-local-tester`
- [ ] CLI `--help` works
- [ ] Package `CLAUDE.md` updated
- [ ] `docs/documentation/{NAME}.md` updated with CLI section
- [ ] `docs/technical/{NAME}_TECHNICAL.md` updated with new architecture

### Overall Completion Checklist

- [ ] All 20 packages upgraded (or explicitly excluded with justification)
- [ ] Root `CLAUDE.md` updated with new binary mapping table
- [ ] Root `README.md` updated with CLI information
- [ ] `publish-all.sh` updated with complete package list
- [ ] `/release_workflow_beta` updated with CLI verification
- [ ] `/release_workflow` updated with CLI verification
- [ ] Beta release agent updated
- [ ] `/test-cli` command created
- [ ] v28.0.0 published to production
- [ ] Release notes document all changes

---

## Timeline Summary

| Stage | Scope | Dependencies | Status |
|-------|-------|-------------|--------|
| **Prereq** | Ship v27 to production | None | ✅ DONE |
| **Stage 1** | Pilot: azure-devops | v27 shipped | ✅ DONE — MCP refactoring complete, published `28.0.0-beta.1`. CLI deferred. |
| **Stage 2** | Core package CLI utilities | Stage 1 validated | Not started (deferred — CLI not yet needed) |
| **Stage 3A** | Batch A: figma, teams, rest-api, service-bus, azure-b2c | Stage 1 | ✅ DONE — MCP refactoring complete, published `28.0.0-beta.2`. CLI deferred. |
| **Stage 3B** | Batch B: app-insights, log-analytics, azure-sql, azure-data-factory, azure-management | Stage 3A | ✅ DONE — MCP refactoring complete. CLI deferred. Testing outstanding. |
| **Stage 3C** | Batch C: sharepoint, github-enterprise, azure-devops-admin, azure-storage | Stage 3A | ✅ DONE — MCP refactoring complete. CLI deferred. |
| **Stage 4** | 3 PowerPlatform consumer packages | Stage 3 | ✅ DONE — powerplatform (46 tools, 12 prompts), powerplatform-customization (70 tools), powerplatform-data (10 tools) refactored. CLI deferred. |
| **Stage 5** | Meta package + publish script | Stages 3 & 4 | ✅ DONE — Added 3 missing imports (azure-devops-admin, azure-storage, rest-api). All 18 packages registered. |
| **Stage 6** | Slash commands + release workflows | Stage 5 | ✅ DONE — Updated publish-all.sh (21 packages), release workflow beta/prod, and beta-release agent build loops. |
| **Stage 7** | Documentation sweep | All stages | ✅ DONE — Updated CLAUDE.md architecture diagram + binary mapping, README.md package count + tool counts + missing packages. |

**Note:** CLI support (Stage 2 and CLI portions of all stages) has been deferred. The current focus is MCP server modular refactoring only. CLI can be added in a future release cycle.

Stages 3B/3C and 4 can run in parallel. Stage 7 documentation happens incrementally with each package upgrade but gets a final sweep at the end.
