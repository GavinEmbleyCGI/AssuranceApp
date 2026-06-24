# Context-Safe Response Rollout — Design

**Date:** 2026-03-04
**Status:** Approved
**Branch:** release/28.0

## Problem

MCP tool responses can be 10-200KB+ (SQL queries, entity metadata, flow definitions, file downloads). These consume 2,500-50,000+ tokens of context window per call, degrading agent performance and exhausting the window in long sessions.

The Figma package already implements context-safe responses via `@mcp-consultant-tools/core`. This design rolls the feature out to all packages with large-response tools, adds a `read-context-cache` tool for MCP clients without file system access (e.g., Claude Desktop), and improves summary quality.

## Design Decisions

### 1. Single Env Var Opt-In

**Before (two vars):**
```
MCP_CONTEXT_SAFE_RESPONSE=true
MCP_RESPONSE_SIZE_THRESHOLD=5000
```

**After (one var):**
```
MCP_RESPONSE_SIZE_THRESHOLD=5000
```

Logic:
- **Not set** → feature disabled (default, no surprises)
- **Set to `0`** → everything goes to file (CLI-like behavior)
- **Set to any number** → responses exceeding that byte count go to file

Backward compat: if `MCP_CONTEXT_SAFE_RESPONSE=true` is set without a threshold, use default 5000. Both vars together still work. The old `MCP_CONTEXT_SAFE_RESPONSE` var is deprecated but honored.

### 2. `read-context-cache` Tool (Core)

A single tool registered by core, available to any package that uses context-safe responses.

**Parameters:**
- `filePath` (required, string) — path to cached file. Validated to be under `.claude/.context/`.
- `searchPattern` (optional, string) — regex to filter matching lines from the file.
- `maxLines` (optional, number, default 200) — cap returned lines to protect context.

**Security:** Rejects paths not under `{cwd}/.claude/.context/`.

**Registration:** Packages call `registerContextCacheTools(server)` from core once during tool registration. Idempotent — safe to call from multiple packages in the meta package (registers only once).

### 3. Structured Summary Format

Upgrade `summaryHint` to support richer return type:

```typescript
// Old (still supported):
summaryHint: (data) => "47 rows returned"

// New:
summaryHint: (data) => ({
  hint: "47 rows returned from query on [dbo].[Users]",
  keyItems: ["Column: Id (int)", "Column: Name (nvarchar)", "Column: Email (nvarchar)"]
})
```

Rendered output:
```
## sql-execute-query result

**Status:** Success
**Details:** 47 rows returned from query on [dbo].[Users]
**Key items:** Column: Id (int), Column: Name (nvarchar), Column: Email (nvarchar)
**Size:** 52,340 bytes (threshold: 5,000 bytes)
**Saved to:** /path/to/.claude/.context/.mcp-sql-cache/sql-execute-query_1709567890.json

Use `read-context-cache` tool or Read/Grep to view the full response.
```

Backward compat: if `summaryHint` returns a plain string, it's used as `hint` with no `keyItems`.

### 4. Package Rollout — Priority Tools

Only tools that routinely produce large output. Write/update/delete tools and small lookups are excluded.

| Package | Tools | Cache Dir |
|---------|-------|-----------|
| **azure-sql** | `sql-execute-query`, `sql-get-table-schema`, `sql-get-obj-def`, `sql-list-tables` | `.mcp-sql-cache` |
| **powerplatform** | `get-entity-attributes`, `get-entity-relationships`, `get-form`, `get-view-fetchxml`, `analyze-flow-complexity`, `get-flow-definition` | `.mcp-pp-cache` |
| **powerplatform-customization** | `get-flow-definition`, `get-flow-runs`, `get-workflow-definition`, `get-business-rule` | `.mcp-pp-custom-cache` |
| **azure-devops** | `query-work-items`, `run-saved-query`, `get-pull-request-threads` | `.mcp-ado-cache` |
| **azure-devops-admin** | `get-pipeline-yaml`, `get-build-timeline`, `list-pipeline-runs` | `.mcp-ado-admin-cache` |
| **log-analytics** | `la-execute-query`, `la-get-recent-events`, `la-investigate-sync` | `.mcp-la-cache` |
| **application-insights** | `ai-execute-query`, `ai-get-metadata` | `.mcp-appins-cache` |
| **sharepoint** | `spo-list-items`, `spo-get-folder-structure`, `spo-search-items`, `spo-download-file` | `.mcp-spo-cache` |
| **azure-storage** | `table-query-entities`, `blob-list-blobs`, `file-list-items` | `.mcp-storage-cache` |
| **github-enterprise** | `ghe-get-file`, `ghe-get-commits` | `.mcp-ghe-cache` |
| **azure-data-factory** | `adf-get-activity-runs`, `adf-query-pipeline-runs` | `.mcp-adf-cache` |

**Total:** ~42 tools across 11 packages (Figma already done).

### 5. Per-Tool Summary Builders

Each adopted tool gets a `summaryHint` function that extracts meaningful identifiers:

- **Query tools** (SQL, WIQL, KQL): row count + column names or top item IDs
- **Schema/metadata tools**: attribute/field count + type breakdown
- **Content retrieval**: file name + size + content type
- **List tools**: item count + top N names/identifiers

### 6. What's NOT Included

- Write/create/update/delete operations — small confirmation responses, valuable inline
- Single-record lookups typically <5KB — threshold handles naturally
- Figma package — already implemented
- `rest-api`, `teams`, `service-bus`, `azure-b2c`, `azure-management` — responses generally small; can be added later if needed

## MCP Config Example

```json
{
  "mcpServers": {
    "azure-sql": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/azure-sql@beta", "mcp-sql"],
      "env": {
        "SQL_SERVER": "myserver.database.windows.net",
        "SQL_DATABASE": "mydb",
        "SQL_USER": "user",
        "SQL_PASSWORD": "pass",
        "MCP_RESPONSE_SIZE_THRESHOLD": "5000"
      }
    }
  }
}
```

## File Changes Summary

### Core package
- `context-safe-response.ts` — simplify to single env var, structured summaryHint, backward compat
- New: `tools/context-cache-tools.ts` — `read-context-cache` tool
- `index.ts` — export new tool registration function

### Per package (×11)
- `tools/{domain}-tools.ts` — wrap priority tools with `withContextSafeParam` + `createContextSafeResponse`
- `tool-examples.ts` — add summaryHint builders (or inline if simple)
- `tools/index.ts` — call `registerContextCacheTools(server)` once
