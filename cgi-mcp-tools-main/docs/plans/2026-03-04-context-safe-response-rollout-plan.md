# Context-Safe Response Rollout — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Roll out context-safe responses (write large MCP responses to file) across all packages with large-output tools, add a `read-context-cache` tool, and improve summary quality.

**Architecture:** Modify core helper to use single env var opt-in, add structured summaries, create a `read-context-cache` tool in core, then adopt the pattern in 11 packages (~40 tools total). Each package wraps its priority tools with `withContextSafeParam` + `createContextSafeResponse`.

**Tech Stack:** TypeScript, Zod, MCP SDK, Node.js fs

**Design doc:** `docs/plans/2026-03-04-context-safe-response-rollout-design.md`

---

### Task 1: Core — Simplify config to single env var

**Files:**
- Modify: `packages/core/src/helpers/context-safe-response.ts:17-46`

**Step 1: Update `ContextSafeConfig` and `getContextSafeConfig`**

Replace lines 17-46 with:

```typescript
export interface ContextSafeConfig {
  enabled: boolean;
  threshold: number;
  cacheDir: string;
}

export interface SummaryResult {
  hint: string;
  keyItems?: string[];
}

export type SummaryHint = (data: any) => string | SummaryResult;

/**
 * Read context-safe configuration from environment variables.
 * Called once per tool registration function (not per invocation).
 *
 * Single env var opt-in:
 * - MCP_RESPONSE_SIZE_THRESHOLD not set → disabled
 * - MCP_RESPONSE_SIZE_THRESHOLD=0 → all responses go to file
 * - MCP_RESPONSE_SIZE_THRESHOLD=5000 → responses >5KB go to file
 *
 * Backward compat: MCP_CONTEXT_SAFE_RESPONSE=true without threshold → uses 5000
 */
export function getContextSafeConfig(cacheDir: string): ContextSafeConfig {
  const thresholdEnv = process.env.MCP_RESPONSE_SIZE_THRESHOLD;
  const legacyEnabled = process.env.MCP_CONTEXT_SAFE_RESPONSE === "true";

  let enabled: boolean;
  let threshold: number;

  if (thresholdEnv !== undefined && thresholdEnv !== "") {
    // New single-var approach: presence of threshold enables the feature
    enabled = true;
    threshold = parseInt(thresholdEnv, 10);
    if (isNaN(threshold) || threshold < 0) threshold = 5000;
  } else if (legacyEnabled) {
    // Backward compat: old flag without threshold → default 5000
    enabled = true;
    threshold = 5000;
  } else {
    enabled = false;
    threshold = 5000;
  }

  return { enabled, threshold, cacheDir };
}
```

**Step 2: Update `ContextSafeResponseOptions` and summary rendering**

Replace the `ContextSafeResponseOptions` interface (line 23-29) and the summary block in `createContextSafeResponse` (lines 115-127):

```typescript
export interface ContextSafeResponseOptions {
  toolName: string;
  data: any;
  config: ContextSafeConfig;
  returnFullResponse?: boolean;
  summaryHint?: SummaryHint;
}
```

In `createContextSafeResponse`, replace the summary block (lines 115-127) with:

```typescript
    // Build summary
    const rawHint = summaryHint ? summaryHint(data) : "Data extracted successfully";
    const parsed: SummaryResult = typeof rawHint === "string"
      ? { hint: rawHint }
      : rawHint;

    const formattedSize = byteSize.toLocaleString("en-US");
    const formattedThreshold = config.threshold.toLocaleString("en-US");

    let summary =
      `## ${toolName} result\n\n` +
      `**Status:** Success\n` +
      `**Details:** ${parsed.hint}\n`;

    if (parsed.keyItems && parsed.keyItems.length > 0) {
      summary += `**Key items:** ${parsed.keyItems.join(", ")}\n`;
    }

    summary +=
      `**Size:** ${formattedSize} bytes (threshold: ${formattedThreshold} bytes)\n` +
      `**Saved to:** ${filePath}\n\n` +
      `Use \`read-context-cache\` tool, or Read/Grep to view the full response.`;
```

**Step 3: Build and verify**

Run: `npm run build --workspace=packages/core`
Expected: Clean build, no errors.

**Step 4: Commit**

```bash
git add packages/core/src/helpers/context-safe-response.ts
git commit -m "feat(core): simplify context-safe config to single env var with structured summaries"
```

---

### Task 2: Core — Create `read-context-cache` tool

**Files:**
- Create: `packages/core/src/tools/context-cache-tools.ts`
- Modify: `packages/core/src/index.ts`

**Step 1: Create the tools directory and file**

Create `packages/core/src/tools/context-cache-tools.ts`:

```typescript
/**
 * read-context-cache tool — reads cached MCP responses from disk.
 * Registered once by any package using context-safe responses.
 * Safe to call from multiple packages (idempotent).
 */

import { z } from "zod";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

let registered = false;

/**
 * Register the read-context-cache tool on the given MCP server.
 * Idempotent — calling multiple times is safe (registers only once).
 */
export function registerContextCacheTools(server: any): void {
  if (registered) return;
  registered = true;

  server.tool(
    "read-context-cache",
    "Read a cached MCP response that was saved to disk by a context-safe tool. " +
    "Use this to retrieve full details from a previous tool call that returned a summary with a file path. " +
    "Optionally filter lines with a regex pattern to find specific data without loading the entire file.",
    {
      filePath: z.string().describe(
        "Absolute path to the cached response file (from the 'Saved to' field in a previous tool result)"
      ),
      searchPattern: z.string().optional().describe(
        "Optional regex pattern to filter matching lines (e.g., 'Bug' to find bug-related entries, " +
        "'\"state\":\"Active\"' to find active items). Returns only lines that match."
      ),
      maxLines: z.number().optional().describe(
        "Maximum number of lines to return (default: 200). Use to limit context consumption."
      ),
    },
    async ({
      filePath,
      searchPattern,
      maxLines = 200,
    }: {
      filePath: string;
      searchPattern?: string;
      maxLines?: number;
    }) => {
      try {
        // Security: validate path is under .claude/.context/
        const cwd = process.cwd();
        const contextDir = resolve(cwd, ".claude", ".context");
        const resolved = resolve(filePath);

        if (!resolved.startsWith(contextDir)) {
          return {
            content: [{
              type: "text" as const,
              text: `Error: Path must be under ${contextDir}. Got: ${resolved}`,
            }],
            isError: true,
          };
        }

        const content = readFileSync(resolved, "utf-8");
        let lines = content.split("\n");

        // Apply search filter if provided
        if (searchPattern) {
          const regex = new RegExp(searchPattern, "i");
          lines = lines.filter((line) => regex.test(line));
        }

        // Apply line limit
        const totalLines = lines.length;
        const truncated = lines.length > maxLines;
        if (truncated) {
          lines = lines.slice(0, maxLines);
        }

        let result = lines.join("\n");
        if (truncated) {
          result += `\n\n--- Truncated: showing ${maxLines} of ${totalLines} lines. Increase maxLines or narrow searchPattern. ---`;
        }

        return {
          content: [{ type: "text" as const, text: result }],
        };
      } catch (error: any) {
        return {
          content: [{
            type: "text" as const,
            text: `Error reading cached file: ${error.message}`,
          }],
          isError: true,
        };
      }
    }
  );
}
```

**Step 2: Export from core index.ts**

Add to `packages/core/src/index.ts`:

```typescript
export * from './tools/context-cache-tools.js';
```

**Step 3: Build and verify**

Run: `npm run build --workspace=packages/core`
Expected: Clean build.

**Step 4: Commit**

```bash
git add packages/core/src/tools/context-cache-tools.ts packages/core/src/index.ts
git commit -m "feat(core): add read-context-cache tool for cached MCP responses"
```

---

### Task 3: Azure SQL — Adopt context-safe responses

**Files:**
- Modify: `packages/azure-sql/src/tools/query-tools.ts`
- Modify: `packages/azure-sql/src/tools/index.ts`

**Priority tools:** `sql-execute-query`, `sql-get-table-schema`, `sql-get-obj-def`, `sql-list-tables`

**Step 1: Add imports to `query-tools.ts`**

Add at top of `packages/azure-sql/src/tools/query-tools.ts`:

```typescript
import {
  createContextSafeResponse,
  getContextSafeConfig,
  withContextSafeParam,
} from "@mcp-consultant-tools/core";
```

Inside `registerQueryTools`, add as first line:

```typescript
const csConfig = getContextSafeConfig('.mcp-sql-cache');
```

**Step 2: Wrap `sql-execute-query`**

Change the schema from `{ serverId, database, query }` to `withContextSafeParam({ serverId, database, query })`.

Add `returnFullResponse` to the destructured params.

Replace the success return with:

```typescript
return createContextSafeResponse({
  toolName: 'sql-execute-query',
  data: result,
  config: csConfig,
  returnFullResponse,
  summaryHint: (d) => {
    const rows = Array.isArray(d) ? d.length : d?.recordset?.length ?? 0;
    const cols = Array.isArray(d) && d.length > 0
      ? Object.keys(d[0]).slice(0, 5).join(", ")
      : "unknown";
    return {
      hint: `${rows} rows returned`,
      keyItems: cols !== "unknown" ? [`Columns: ${cols}`] : undefined,
    };
  },
});
```

**Step 3: Wrap `sql-get-table-schema`**

Same pattern — wrap schema with `withContextSafeParam`, replace return with `createContextSafeResponse`:

```typescript
summaryHint: (d) => {
  const colCount = d?.columns?.length ?? 0;
  const idxCount = d?.indexes?.length ?? 0;
  return {
    hint: `Schema for ${tableName}: ${colCount} columns, ${idxCount} indexes`,
    keyItems: d?.columns?.slice(0, 5).map((c: any) => `${c.name} (${c.type})`) ?? [],
  };
},
```

**Step 4: Wrap `sql-get-obj-def` and `sql-list-tables`**

Same pattern for each. Summary hints:

`sql-get-obj-def`:
```typescript
summaryHint: (d) => ({
  hint: `Definition for ${objectName} (${d?.type ?? 'object'})`,
})
```

`sql-list-tables`:
```typescript
summaryHint: (d) => {
  const count = Array.isArray(d) ? d.length : 0;
  return {
    hint: `${count} tables found`,
    keyItems: Array.isArray(d) ? d.slice(0, 5).map((t: any) => t.name ?? t.TABLE_NAME ?? String(t)) : [],
  };
},
```

**Step 5: Register cache reader in `tools/index.ts`**

Add to `packages/azure-sql/src/tools/index.ts`:

```typescript
import { registerContextCacheTools } from '@mcp-consultant-tools/core';
```

Add inside `registerAllTools`:

```typescript
registerContextCacheTools(server);
```

**Step 6: Build and verify**

Run: `npm run build --workspace=packages/core && npm run build --workspace=packages/azure-sql`
Expected: Clean build.

**Step 7: Commit**

```bash
git add packages/azure-sql/src/tools/query-tools.ts packages/azure-sql/src/tools/index.ts
git commit -m "feat(azure-sql): adopt context-safe responses for query and schema tools"
```

---

### Task 4: PowerPlatform (read-only) — Adopt context-safe responses

**Files:**
- Modify: `packages/powerplatform/src/tools/metadata-tools.ts`
- Modify: `packages/powerplatform/src/tools/flow-tools.ts`
- Modify: `packages/powerplatform/src/tools/form-view-tools.ts`
- Modify: `packages/powerplatform/src/tools/integration-tools.ts`
- Modify: `packages/powerplatform/src/tools/index.ts`

**Priority tools:**
- `metadata-tools.ts`: `get-entity-attributes`, `get-entity-relationships`
- `flow-tools.ts`: `get-flow-definition`, `get-flow-runs`, `get-workflow-definition`, `get-business-rule`
- `form-view-tools.ts`: `get-form`, `get-view-fetchxml`
- `integration-tools.ts`: `analyze-flow-complexity`

**Pattern:** Same as Task 3. For each tools file:
1. Import `createContextSafeResponse`, `getContextSafeConfig`, `withContextSafeParam` from core
2. Add `const csConfig = getContextSafeConfig('.mcp-pp-cache');` as first line in register function
3. Wrap each priority tool's schema with `withContextSafeParam`
4. Replace success return with `createContextSafeResponse`

**Summary hints:**

`get-entity-attributes`:
```typescript
summaryHint: (d) => ({
  hint: `${d?.returnedCount ?? 0} attributes for '${entityName}' (${d?.totalBeforeFilter ?? '?'} total)`,
  keyItems: d?.attributes?.slice(0, 5).map((a: any) => `${a.LogicalName} (${a.AttributeTypeName?.Value ?? a.AttributeType})`) ?? [],
})
```

`get-entity-relationships`:
```typescript
summaryHint: (d) => ({
  hint: `Relationships for '${entityName}': ${d?.oneToMany?.length ?? 0} 1:N, ${d?.manyToOne?.length ?? 0} N:1, ${d?.manyToMany?.length ?? 0} N:N`,
})
```

`get-flow-definition`:
```typescript
summaryHint: (d) => ({
  hint: `Flow definition: ${d?.properties?.displayName ?? d?.name ?? 'unnamed'}`,
})
```

`get-form`:
```typescript
summaryHint: (d) => ({
  hint: `Form retrieved for '${entityName}'`,
})
```

`get-view-fetchxml`:
```typescript
summaryHint: (d) => ({
  hint: `FetchXML view definition retrieved`,
})
```

`get-flow-runs`:
```typescript
summaryHint: (d) => {
  const count = Array.isArray(d) ? d.length : 0;
  return { hint: `${count} flow runs returned`, keyItems: Array.isArray(d) ? d.slice(0, 3).map((r: any) => `${r.name ?? r.id}: ${r.properties?.status ?? 'unknown'}`) : [] };
}
```

`get-workflow-definition`:
```typescript
summaryHint: (d) => ({ hint: `Workflow definition retrieved: ${d?.name ?? 'unnamed'}` })
```

`get-business-rule`:
```typescript
summaryHint: (d) => ({ hint: `Business rule retrieved: ${d?.name ?? 'unnamed'}` })
```

`analyze-flow-complexity`:
```typescript
summaryHint: (d) => {
  const count = Array.isArray(d?.flows) ? d.flows.length : 0;
  return { hint: `${count} flows analyzed for complexity` };
}
```

Add `registerContextCacheTools(server)` to `tools/index.ts`.

**Build:** `npm run build --workspace=packages/core && npm run build --workspace=packages/powerplatform`

**Commit:** `git commit -m "feat(powerplatform): adopt context-safe responses for metadata, flow, form, and workflow tools"`

---

### Task 5: PowerPlatform-Customization — Adopt context-safe responses

**Files:**
- Modify: `packages/powerplatform-customization/src/tools/flow-tools.ts`
- Modify: `packages/powerplatform-customization/src/tools/index.ts`

**Priority tools:** `get-flow-runs`, `cancel-flow-run`, `update-flow-definition`

> **Note:** `get-flow-definition`, `get-workflow-definition`, and `get-business-rule` live in the
> read-only `powerplatform` package (Task 4), not here. PP-Customization has its own `get-flow-runs`
> and write operations for flows/workflows.

Cache dir: `.mcp-pp-custom-cache`

**Summary hints:**

`get-flow-runs`:
```typescript
summaryHint: (d) => {
  const count = Array.isArray(d) ? d.length : 0;
  return { hint: `${count} flow runs returned`, keyItems: Array.isArray(d) ? d.slice(0, 3).map((r: any) => `${r.name ?? r.id}: ${r.properties?.status ?? 'unknown'}`) : [] };
}
```

`update-flow-definition`:
```typescript
summaryHint: (d) => ({ hint: `Flow definition updated: ${d?.name ?? 'unnamed'}` })
```

Same import/wrap/register pattern. Build and commit:
`git commit -m "feat(powerplatform-customization): adopt context-safe responses for flow tools"`

---

### Task 6: Azure DevOps — Adopt context-safe responses

**Files:**
- Modify: `packages/azure-devops/src/tools/` (work-item-tools.ts, pull-request-tools.ts)
- Modify: `packages/azure-devops/src/tools/index.ts`

**Priority tools:** `query-work-items`, `run-saved-query`, `get-pull-request-threads`

Cache dir: `.mcp-ado-cache`

**Summary hints:**

`query-work-items`:
```typescript
summaryHint: (d) => {
  const items = Array.isArray(d?.workItems) ? d.workItems : Array.isArray(d) ? d : [];
  return {
    hint: `${items.length} work items matched query`,
    keyItems: items.slice(0, 5).map((wi: any) => `#${wi.id} (${wi.fields?.['System.WorkItemType'] ?? '?'}, ${wi.fields?.['System.State'] ?? '?'})`),
  };
}
```

`run-saved-query`:
```typescript
summaryHint: (d) => {
  const items = Array.isArray(d?.workItems) ? d.workItems : Array.isArray(d) ? d : [];
  return { hint: `${items.length} items from saved query` };
}
```

`get-pull-request-threads`:
```typescript
summaryHint: (d) => {
  const threads = Array.isArray(d) ? d.length : d?.count ?? 0;
  return { hint: `${threads} PR comment threads` };
}
```

Build and commit: `git commit -m "feat(azure-devops): adopt context-safe responses for query and PR thread tools"`

---

### Task 7: Azure DevOps Admin — Adopt context-safe responses

**Files:**
- Modify: `packages/azure-devops-admin/src/tools/pipeline-tools.ts`
- Modify: `packages/azure-devops-admin/src/tools/index.ts`

**Priority tools:** `get-pipeline-yaml`, `get-build-timeline`, `list-pipeline-runs`

Cache dir: `.mcp-ado-admin-cache`

**Summary hints:**

`get-pipeline-yaml`:
```typescript
summaryHint: () => ({ hint: `Pipeline YAML definition retrieved` })
```

`get-build-timeline`:
```typescript
summaryHint: (d) => {
  const records = Array.isArray(d?.records) ? d.records.length : 0;
  return { hint: `Build timeline: ${records} records (jobs/tasks)` };
}
```

`list-pipeline-runs`:
```typescript
summaryHint: (d) => {
  const count = Array.isArray(d) ? d.length : d?.count ?? 0;
  return { hint: `${count} pipeline runs returned` };
}
```

Build and commit: `git commit -m "feat(azure-devops-admin): adopt context-safe responses for pipeline and build tools"`

---

### Task 8: Log Analytics — Adopt context-safe responses

**Files:**
- Modify: `packages/log-analytics/src/tools/` (query-tools.ts or equivalent)
- Modify: `packages/log-analytics/src/tools/index.ts`

**Priority tools:** `la-execute-query`, `la-get-recent-events`, `la-investigate-sync`

Cache dir: `.mcp-la-cache`

**Summary hints:**

`la-execute-query`:
```typescript
summaryHint: (d) => {
  const rows = Array.isArray(d?.tables?.[0]?.rows) ? d.tables[0].rows.length : Array.isArray(d) ? d.length : 0;
  return { hint: `${rows} rows returned from KQL query` };
}
```

`la-get-recent-events`:
```typescript
summaryHint: (d) => {
  const count = Array.isArray(d) ? d.length : 0;
  return { hint: `${count} recent events retrieved` };
}
```

`la-investigate-sync`:
```typescript
summaryHint: (d) => ({ hint: `Sync investigation complete` })
```

Build and commit: `git commit -m "feat(log-analytics): adopt context-safe responses for query tools"`

---

### Task 9: Application Insights — Adopt context-safe responses

**Files:**
- Modify: `packages/application-insights/src/tools/` (query-tools.ts or equivalent)
- Modify: `packages/application-insights/src/tools/index.ts`

**Priority tools:** `ai-execute-query`, `ai-get-metadata`

Cache dir: `.mcp-appins-cache`

**Summary hints:**

`ai-execute-query`:
```typescript
summaryHint: (d) => {
  const rows = Array.isArray(d?.tables?.[0]?.rows) ? d.tables[0].rows.length : Array.isArray(d) ? d.length : 0;
  return { hint: `${rows} rows returned from KQL query` };
}
```

`ai-get-metadata`:
```typescript
summaryHint: (d) => {
  const tables = Array.isArray(d?.tables) ? d.tables.length : 0;
  return { hint: `Application Insights schema: ${tables} tables` };
}
```

Build and commit: `git commit -m "feat(application-insights): adopt context-safe responses for query and metadata tools"`

---

### Task 10: SharePoint — Adopt context-safe responses

**Files:**
- Modify: `packages/sharepoint/src/tools/` (drive-tools.ts, search-tools.ts or equivalent)
- Modify: `packages/sharepoint/src/tools/index.ts`

**Priority tools:** `spo-list-items`, `spo-get-folder-structure`, `spo-search-items`, `spo-download-file`

Cache dir: `.mcp-spo-cache`

**Summary hints:**

`spo-list-items`:
```typescript
summaryHint: (d) => {
  const count = Array.isArray(d?.value) ? d.value.length : Array.isArray(d) ? d.length : 0;
  return {
    hint: `${count} items listed`,
    keyItems: (Array.isArray(d?.value) ? d.value : Array.isArray(d) ? d : []).slice(0, 5).map((i: any) => i.name ?? i.Name ?? String(i)),
  };
}
```

`spo-get-folder-structure`:
```typescript
summaryHint: () => ({ hint: `Folder structure retrieved` })
```

`spo-search-items`:
```typescript
summaryHint: (d) => {
  const count = Array.isArray(d?.value) ? d.value.length : 0;
  return { hint: `${count} search results` };
}
```

`spo-download-file`:
```typescript
summaryHint: (d) => ({ hint: `File downloaded (binary content cached)` })
```

Build and commit: `git commit -m "feat(sharepoint): adopt context-safe responses for list, search, and download tools"`

---

### Task 11: Azure Storage — Adopt context-safe responses

**Files:**
- Modify: `packages/azure-storage/src/tools/` (table-tools.ts, blob-tools.ts, file-tools.ts)
- Modify: `packages/azure-storage/src/tools/index.ts`

**Priority tools:** `table-query-entities`, `blob-list-blobs`, `file-list-items`

Cache dir: `.mcp-storage-cache`

**Summary hints:**

`table-query-entities`:
```typescript
summaryHint: (d) => {
  const count = Array.isArray(d?.value) ? d.value.length : Array.isArray(d) ? d.length : 0;
  return { hint: `${count} entities returned from table query` };
}
```

`blob-list-blobs`:
```typescript
summaryHint: (d) => {
  const count = Array.isArray(d) ? d.length : 0;
  return { hint: `${count} blobs listed`, keyItems: Array.isArray(d) ? d.slice(0, 5).map((b: any) => b.name) : [] };
}
```

`file-list-items`:
```typescript
summaryHint: (d) => {
  const count = Array.isArray(d) ? d.length : 0;
  return { hint: `${count} file share items listed` };
}
```

Build and commit: `git commit -m "feat(azure-storage): adopt context-safe responses for table, blob, and file list tools"`

---

### Task 12: GitHub Enterprise — Adopt context-safe responses

**Files:**
- Modify: `packages/github-enterprise/src/tools/` (repo-tools.ts or equivalent)
- Modify: `packages/github-enterprise/src/tools/index.ts`

**Priority tools:** `ghe-get-file`, `ghe-get-commits`

Cache dir: `.mcp-ghe-cache`

**Summary hints:**

`ghe-get-file`:
```typescript
summaryHint: (d) => ({ hint: `File content retrieved: ${d?.path ?? d?.name ?? 'unknown'}` })
```

`ghe-get-commits`:
```typescript
summaryHint: (d) => {
  const count = Array.isArray(d) ? d.length : 0;
  return { hint: `${count} commits returned`, keyItems: Array.isArray(d) ? d.slice(0, 3).map((c: any) => `${(c.sha ?? c.oid ?? '').substring(0, 7)}: ${(c.message ?? c.messageHeadline ?? '').substring(0, 50)}`) : [] };
}
```

Build and commit: `git commit -m "feat(github-enterprise): adopt context-safe responses for file and commit tools"`

---

### Task 13: Azure Data Factory — Adopt context-safe responses

**Files:**
- Modify: `packages/azure-data-factory/src/tools/pipeline-tools.ts`
- Modify: `packages/azure-data-factory/src/tools/index.ts`

**Priority tools:** `adf-get-activity-runs`, `adf-query-pipeline-runs`

Cache dir: `.mcp-adf-cache`

**Summary hints:**

`adf-get-activity-runs`:
```typescript
summaryHint: (d) => {
  const count = Array.isArray(d?.value) ? d.value.length : Array.isArray(d) ? d.length : 0;
  return { hint: `${count} activity runs returned` };
}
```

`adf-query-pipeline-runs`:
```typescript
summaryHint: (d) => {
  const count = Array.isArray(d?.value) ? d.value.length : Array.isArray(d) ? d.length : 0;
  return { hint: `${count} pipeline runs returned` };
}
```

Build and commit: `git commit -m "feat(azure-data-factory): adopt context-safe responses for run query tools"`

---

### Task 14: Update Figma to use new single-var config

**Files:**
- Modify: `packages/figma/src/tools/figma-tools.ts` (if needed — verify the core changes are backward-compatible)

**Step 1: Verify Figma still works with updated core**

Build: `npm run build --workspace=packages/core && npm run build --workspace=packages/figma`
Expected: Clean build, no changes needed (backward compat).

**Step 2: Add `registerContextCacheTools` to Figma**

If not already present, add to `packages/figma/src/tools/figma-tools.ts` or its `index.ts`:

```typescript
import { registerContextCacheTools } from '@mcp-consultant-tools/core';
// In registerFigmaTools:
registerContextCacheTools(server);
```

Build and commit: `git commit -m "feat(figma): register read-context-cache tool, verify compat with single-var config"`

---

### Task 15: Update documentation

**Files:**
- Modify: `docs/documentation/` — each integration's user doc: add `MCP_RESPONSE_SIZE_THRESHOLD` to MCP config example
- Modify: `docs/technical/` — each integration's technical doc: document context-safe behavior
- Modify: `CLAUDE.md` — mention the feature in MCP Configuration Examples section
- Modify: `packages/core/CLAUDE.md` — document new exports

**Step 1: Update root CLAUDE.md**

Add to the MCP Configuration Examples section, after the example config:

```markdown
### Context-Safe Responses (Opt-In)

Large MCP responses can be written to disk instead of returned inline. Add to any server's env:

```json
"MCP_RESPONSE_SIZE_THRESHOLD": "5000"
```

- Not set → disabled (default)
- `"0"` → all responses saved to file
- `"5000"` → responses >5KB saved to file

When enabled, large responses are cached to `.claude/.context/.mcp-{pkg}-cache/` and a structured summary is returned. Use the `read-context-cache` tool or Read/Grep to access full data.
```

**Step 2: Update each integration's user doc MCP config**

For each of the 11 packages, add `"MCP_RESPONSE_SIZE_THRESHOLD": "5000"` (commented or with note "optional") to the Quick Start MCP config JSON block.

**Step 3: Commit**

```bash
git add docs/ CLAUDE.md packages/core/CLAUDE.md
git commit -m "docs: document context-safe response feature across all packages"
```

---

### Task 16: Full build verification

**Step 1: Full monorepo build**

Run: `npm run build`
Expected: All packages build cleanly.

**Step 2: Verify all CLIs still work**

```bash
for pkg in azure-devops azure-devops-admin powerplatform powerplatform-customization powerplatform-data figma application-insights log-analytics azure-sql service-bus sharepoint github-enterprise azure-b2c azure-data-factory azure-management azure-storage rest-api teams; do
  node packages/$pkg/build/cli.js --help > /dev/null 2>&1 && echo "OK: $pkg" || echo "FAIL: $pkg"
done
```

Expected: All OK.

**Step 3: Final commit if any fixes needed**

---

## Execution Order & Dependencies

```
Task 1 (core config) → Task 2 (core tool) → Tasks 3-14 (packages, parallelizable) → Task 15 (docs) → Task 16 (verify)
```

Tasks 3-14 are independent of each other and can be executed in parallel or any order, but each depends on Tasks 1-2 being complete.
