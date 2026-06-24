# Design: sql-execute-unrestricted Tool

**Date:** 2026-03-06
**Package:** `@mcp-consultant-tools/azure-sql`
**Status:** Approved

## Problem

The azure-sql package enforces strict per-operation restrictions (SELECT-only queries, mandatory WHERE on DELETE, no DDL/EXEC support). This is correct for routine operations, but during incident response or environment resets, operators need to run arbitrary T-SQL (disable FK constraints, truncate tables, run migration scripts) without the 20+ minute redeployment cycle.

## Design

### Tool: `sql-execute-unrestricted`

A single "break glass" tool that accepts any valid T-SQL, including DDL, DML, EXEC, and multi-batch scripts.

### Config Flag

- **`SQL_ENABLE_UNRESTRICTED=true`** (default: `false`)
- Tool is **conditionally registered** — when the flag is off, the tool does not appear in the tool list at all. Agents cannot see it exists.
- This differs from the existing write flags (INSERT, UPDATE, etc.) which are always registered but guard on call. The unrestricted tool warrants stronger hiding since it bypasses all MCP-layer restrictions.

### Parameters

| Parameter | Type | Required | Default | Description |
|-----------|------|----------|---------|-------------|
| `sql` | string | yes | — | Any valid T-SQL (single statement or multi-batch with GO) |
| `serverId` | string | no | default server | Target SQL server |
| `database` | string | no | default database | Target database |
| `timeout` | number | no | 120 | Per-batch timeout in seconds (max 600) |

### GO Batch Splitting

- Split input on lines matching `^\s*GO\s*$` (case-insensitive)
- Execute each batch sequentially against the same connection
- If a batch fails, stop execution and return results from completed batches plus the error
- Plain `GO` only — no `GO N` repeat support

### Return Format

```typescript
{
  content: [{
    type: "text",
    text: JSON.stringify({
      batches: Array<{
        batchIndex: number;
        sql: string;           // first 200 chars for reference
        success: boolean;
        rowsAffected?: number;
        resultSet?: any[];     // for SELECT-like batches
        error?: string;        // if this batch failed
      }>;
      totalBatches: number;
      completedBatches: number;
    })
  }]
}
```

### Security Model

- **Off by default** — tool doesn't exist without the flag
- **Same credentials** — uses the same SQL connection pool, no privilege escalation
- **Audit logged** — every batch logged via `auditLogger.log()` with full SQL text, operationType based on detected statement type
- **Timeout capped** — max 600 seconds per batch
- **Operator responsibility** — no result size limit, no statement filtering. The operator who sets the flag accepts the risk.

### Implementation Location

- **Service method:** `WriteService.executeUnrestricted(sql, options)` — handles GO splitting, sequential execution, result aggregation
- **Tool registration:** New file `tools/unrestricted-tools.ts` with conditional registration
- **CLI command:** New file `cli/commands/unrestricted-commands.ts`
- **No new service class** — WriteService already handles all non-SELECT operations

### Files to Change

1. `services/write-service.ts` — add `executeUnrestricted()` method
2. `tools/unrestricted-tools.ts` — new file, conditional tool registration
3. `tools/index.ts` — add `registerUnrestrictedTools()` to `registerAllTools()`
4. `tool-examples.ts` — add examples for complex multi-batch scenarios
5. `cli/commands/unrestricted-commands.ts` — new file, CLI command
6. `cli/commands/index.ts` — register new command group
7. Docs: technical doc, user doc (env var in Quick Start config), package CLAUDE.md
8. Release notes

### What It Does NOT Change

- Existing tools remain unchanged
- Default security posture unchanged (all write tools still flag-gated)
- No changes to `types.ts`, `index.ts`, or `context-factory.ts` (uses existing WriteService)
