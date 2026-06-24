# sql-execute-unrestricted Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add a "break glass" unrestricted SQL execution tool that accepts any T-SQL (DDL, DML, EXEC, multi-batch) behind an explicit opt-in flag.

**Architecture:** New `executeUnrestricted()` method on `WriteService`, new `unrestricted-tools.ts` for conditionally-registered MCP tool, new `unrestricted-commands.ts` for CLI. No new services or interfaces — reuses existing `WriteService` and `ConnectionService`.

**Tech Stack:** TypeScript, mssql, Zod, Commander.js, @mcp-consultant-tools/core

**Design doc:** `docs/plans/2026-03-06-sql-execute-unrestricted-design.md`

---

### Task 1: Add `executeUnrestricted()` to WriteService

**Files:**
- Modify: `packages/azure-sql/src/services/write-service.ts`

**Step 1: Add the batch result interface and method**

Add after the `WriteResult` interface (line ~11):

```typescript
export interface UnrestrictedBatchResult {
  batchIndex: number;
  sql: string;
  success: boolean;
  rowsAffected?: number;
  resultSet?: any[];
  error?: string;
}

export interface UnrestrictedResult {
  batches: UnrestrictedBatchResult[];
  totalBatches: number;
  completedBatches: number;
}
```

Add the method at the end of the `WriteService` class (before the closing `}`):

```typescript
  /**
   * Split T-SQL on GO batch separators.
   * Matches lines containing only GO (case-insensitive, optional whitespace).
   */
  private splitBatches(sql: string): string[] {
    return sql
      .split(/^\s*GO\s*$/im)
      .map(batch => batch.trim())
      .filter(batch => batch.length > 0);
  }

  /**
   * Detect the primary operation type from a SQL batch for audit logging.
   */
  private detectOperationType(sql: string): 'READ' | 'CREATE' | 'UPDATE' | 'DELETE' {
    const cleaned = this.cleanSql(sql).toLowerCase();
    if (cleaned.startsWith('select')) return 'READ';
    if (cleaned.startsWith('insert') || cleaned.startsWith('create')) return 'CREATE';
    if (cleaned.startsWith('update') || cleaned.startsWith('alter')) return 'UPDATE';
    if (cleaned.startsWith('delete') || cleaned.startsWith('drop') || cleaned.startsWith('truncate')) return 'DELETE';
    return 'UPDATE'; // default for EXEC, etc.
  }

  /**
   * Execute any T-SQL without restrictions. Supports multi-batch scripts with GO separators.
   * This is the "break glass" method — no validation, no keyword restrictions.
   * The caller (MCP tool / CLI) is responsible for gating behind SQL_ENABLE_UNRESTRICTED.
   */
  async executeUnrestricted(
    serverId: string,
    database: string,
    sql: string,
    timeoutSeconds: number = 120
  ): Promise<UnrestrictedResult> {
    const batches = this.splitBatches(sql);
    const results: UnrestrictedBatchResult[] = [];

    if (batches.length === 0) {
      throw new Error('No SQL batches to execute. The input was empty or contained only GO separators.');
    }

    const cappedTimeout = Math.min(Math.max(timeoutSeconds, 1), 600);
    const pool = await this.connectionService.getPool(serverId, database);

    for (let i = 0; i < batches.length; i++) {
      const batchSql = batches[i];
      const timer = auditLogger.startTimer();
      const opType = this.detectOperationType(batchSql);

      try {
        const request = pool.request();
        request.timeout = cappedTimeout * 1000;
        const result = await request.query(batchSql);

        const batchResult: UnrestrictedBatchResult = {
          batchIndex: i,
          sql: batchSql.substring(0, 200),
          success: true,
          rowsAffected: result.rowsAffected?.reduce((a, b) => a + b, 0) ?? 0,
        };

        // Include result set if there are rows (SELECT-like statements)
        if (result.recordset && result.recordset.length > 0) {
          batchResult.resultSet = result.recordset;
        }

        results.push(batchResult);

        auditLogger.log({
          operation: 'execute-unrestricted',
          operationType: opType,
          componentType: 'Query',
          componentName: `${serverId}/${database}`,
          success: true,
          parameters: {
            batchIndex: i,
            totalBatches: batches.length,
            sql: batchSql.substring(0, 500),
            rowsAffected: batchResult.rowsAffected,
          },
          executionTimeMs: timer(),
        });
      } catch (error: any) {
        const errorMsg = this.connectionService.sanitizeErrorMessage(error.message);

        results.push({
          batchIndex: i,
          sql: batchSql.substring(0, 200),
          success: false,
          error: errorMsg,
        });

        auditLogger.log({
          operation: 'execute-unrestricted',
          operationType: opType,
          componentType: 'Query',
          componentName: `${serverId}/${database}`,
          success: false,
          error: errorMsg,
          parameters: {
            batchIndex: i,
            totalBatches: batches.length,
            sql: batchSql.substring(0, 500),
          },
          executionTimeMs: timer(),
        });

        // Stop on first failure
        break;
      }
    }

    return {
      batches: results,
      totalBatches: batches.length,
      completedBatches: results.filter(r => r.success).length,
    };
  }
```

**Step 2: Build and verify no type errors**

Run: `npm run build --workspace=packages/azure-sql`
Expected: Clean build, no errors.

**Step 3: Commit**

```bash
git add packages/azure-sql/src/services/write-service.ts
git commit -m "feat(azure-sql): add executeUnrestricted method to WriteService

Supports any T-SQL including DDL, EXEC, and multi-batch scripts with GO
separators. Stops on first batch failure. Audit logs each batch."
```

---

### Task 2: Add tool examples

**Files:**
- Modify: `packages/azure-sql/src/tool-examples.ts`

**Step 1: Add unrestricted examples**

Add at the end of the file:

```typescript
export const UNRESTRICTED_SQL_EXAMPLES = [
  { label: 'Disable FK constraints and truncate', value: "EXEC sp_MSforeachtable 'ALTER TABLE ? NOCHECK CONSTRAINT ALL'\nGO\nTRUNCATE TABLE dbo.AuditLog\nGO\nEXEC sp_MSforeachtable 'ALTER TABLE ? WITH CHECK CHECK CONSTRAINT ALL'" },
  { label: 'DDL: add column', value: "ALTER TABLE dbo.Users ADD LastLoginDate DATETIME2 NULL" },
  { label: 'Multi-statement batch', value: "DECLARE @count INT\nSELECT @count = COUNT(*) FROM dbo.Users\nPRINT 'Total users: ' + CAST(@count AS VARCHAR)" },
];
```

**Step 2: Commit**

```bash
git add packages/azure-sql/src/tool-examples.ts
git commit -m "feat(azure-sql): add tool examples for unrestricted SQL execution"
```

---

### Task 3: Create unrestricted-tools.ts (conditionally registered MCP tool)

**Files:**
- Create: `packages/azure-sql/src/tools/unrestricted-tools.ts`
- Modify: `packages/azure-sql/src/tools/index.ts`

**Step 1: Create the tool file**

Create `packages/azure-sql/src/tools/unrestricted-tools.ts`:

```typescript
import { z } from 'zod';
import type { ServiceContext } from '../types.js';
import { descWithExamples, UNRESTRICTED_SQL_EXAMPLES } from '../tool-examples.js';

/**
 * Helper to build "defaults used" message for tool responses.
 */
function buildDefaultsUsedMessage(
  providedServerId: string | undefined,
  resolvedServerId: string,
  providedDatabase?: string | undefined,
  resolvedDatabase?: string
): string {
  const defaultsUsed: string[] = [];
  if (!providedServerId) defaultsUsed.push(`server='${resolvedServerId}'`);
  if (resolvedDatabase !== undefined && !providedDatabase) defaultsUsed.push(`database='${resolvedDatabase}'`);

  if (defaultsUsed.length > 0) {
    return `\n\nℹ️ Used defaults: ${defaultsUsed.join(', ')}`;
  }
  return '';
}

/**
 * Conditionally register the unrestricted SQL execution tool.
 * Only registers when SQL_ENABLE_UNRESTRICTED=true.
 */
export function registerUnrestrictedTools(server: any, ctx: ServiceContext): void {
  if (process.env.SQL_ENABLE_UNRESTRICTED !== 'true') return;

  server.tool(
    "sql-execute-unrestricted",
    "Execute ANY T-SQL without restrictions: DDL, DML, EXEC, multi-batch with GO. " +
    "This is the 'break glass' tool for incident response and environment resets. " +
    "No statement filtering, no keyword restrictions. Uses same credentials as other tools. " +
    "Requires SQL_ENABLE_UNRESTRICTED=true.",
    {
      sql: z.string().describe(
        descWithExamples(
          "Any valid T-SQL. Supports multi-batch scripts separated by GO on its own line. " +
          "Each batch executes sequentially; execution stops on first failure.",
          UNRESTRICTED_SQL_EXAMPLES
        )
      ),
      serverId: z.string().optional().describe("⚠️ OMIT to use default server. DO NOT GUESS."),
      database: z.string().optional().describe("⚠️ OMIT to use default database. DO NOT GUESS."),
      timeout: z.number().optional().describe("Per-batch timeout in seconds. Default: 120, max: 600."),
    },
    async ({ sql, serverId, database, timeout }: { sql: string; serverId?: string; database?: string; timeout?: number }) => {
      try {
        const resolvedServerId = ctx.connection.resolveServerId(serverId);
        const resolvedDatabase = ctx.connection.resolveDatabase(resolvedServerId, database);
        const result = await ctx.write.executeUnrestricted(
          resolvedServerId, resolvedDatabase, sql, timeout ?? 120
        );
        const defaultsMsg = buildDefaultsUsedMessage(serverId, resolvedServerId, database, resolvedDatabase);

        const summary = result.completedBatches === result.totalBatches
          ? `All ${result.totalBatches} batch(es) executed successfully.`
          : `${result.completedBatches}/${result.totalBatches} batch(es) completed. Batch ${result.completedBatches} failed.`;

        return {
          content: [
            {
              type: "text",
              text: summary + '\n\n' + JSON.stringify(result, null, 2) + defaultsMsg,
            },
          ],
        };
      } catch (error: any) {
        return {
          content: [
            {
              type: "text",
              text: `Error executing unrestricted SQL: ${error.message}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
```

**Step 2: Add to tools/index.ts**

Add the import and registration call:

```typescript
import { registerUnrestrictedTools } from './unrestricted-tools.js';
```

Add inside `registerAllTools()`:

```typescript
  registerUnrestrictedTools(server, ctx);
```

Add barrel export:

```typescript
export { registerUnrestrictedTools } from './unrestricted-tools.js';
```

**Step 3: Build and verify**

Run: `npm run build --workspace=packages/azure-sql`
Expected: Clean build, no errors.

**Step 4: Commit**

```bash
git add packages/azure-sql/src/tools/unrestricted-tools.ts packages/azure-sql/src/tools/index.ts
git commit -m "feat(azure-sql): add sql-execute-unrestricted MCP tool

Conditionally registered only when SQL_ENABLE_UNRESTRICTED=true.
Accepts any T-SQL with GO batch support, 120s default / 600s max timeout."
```

---

### Task 4: Create CLI command

**Files:**
- Create: `packages/azure-sql/src/cli/commands/unrestricted-commands.ts`
- Modify: `packages/azure-sql/src/cli/commands/index.ts`

**Step 1: Create the CLI command file**

Create `packages/azure-sql/src/cli/commands/unrestricted-commands.ts`:

```typescript
/**
 * Unrestricted SQL CLI Command - maps to sql-execute-unrestricted MCP tool
 */

import type { Command } from 'commander';
import { getGlobalFlags, handleCliError } from '@mcp-consultant-tools/core';
import type { ServiceContext } from '../../types.js';
import { outputResult } from '../output.js';

export function registerUnrestrictedCommands(program: Command, ctx: ServiceContext): void {
  if (process.env.SQL_ENABLE_UNRESTRICTED !== 'true') return;

  const unrestricted = program.command('unrestricted').description('Execute any T-SQL without restrictions (requires SQL_ENABLE_UNRESTRICTED=true)');

  unrestricted
    .command('execute')
    .description('Execute any T-SQL (DDL, DML, EXEC, multi-batch with GO)')
    .argument('<sql>', 'T-SQL to execute (use GO on its own line to separate batches)')
    .option('-s, --server-id <id>', 'Server ID (omit for default)')
    .option('-d, --database <name>', 'Database name (omit for default)')
    .option('-t, --timeout <seconds>', 'Per-batch timeout in seconds (default: 120, max: 600)', '120')
    .action(async (sql: string, opts: any) => {
      try {
        const resolvedServerId = ctx.connection.resolveServerId(opts.serverId);
        const resolvedDatabase = ctx.connection.resolveDatabase(resolvedServerId, opts.database);
        const result = await ctx.write.executeUnrestricted(
          resolvedServerId, resolvedDatabase, sql, parseInt(opts.timeout)
        );
        const summary = result.completedBatches === result.totalBatches
          ? `All ${result.totalBatches} batch(es) executed successfully.`
          : `${result.completedBatches}/${result.totalBatches} batch(es) completed. Batch ${result.completedBatches} failed.`;
        outputResult(
          { fileName: 'sql-unrestricted', data: result, summary },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'unrestricted execute'); }
    });
}
```

**Step 2: Add to cli/commands/index.ts**

Add the import:

```typescript
import { registerUnrestrictedCommands } from './unrestricted-commands.js';
```

Add inside `registerAllCommands()`:

```typescript
  registerUnrestrictedCommands(program, ctx);
```

Add barrel export:

```typescript
export { registerUnrestrictedCommands } from './unrestricted-commands.js';
```

**Step 3: Build and verify**

Run: `npm run build --workspace=packages/azure-sql`
Expected: Clean build.

Run: `node packages/azure-sql/build/cli.js --help`
Expected: Shows help. The `unrestricted` subcommand should NOT appear (flag is not set).

Run: `SQL_ENABLE_UNRESTRICTED=true node packages/azure-sql/build/cli.js --help`
Expected: Shows help WITH the `unrestricted` subcommand.

**Step 4: Commit**

```bash
git add packages/azure-sql/src/cli/commands/unrestricted-commands.ts packages/azure-sql/src/cli/commands/index.ts
git commit -m "feat(azure-sql): add CLI command for unrestricted SQL execution

Conditionally registered like the MCP tool. Usage:
mcp-sql-cli unrestricted execute 'ALTER TABLE dbo.Users ADD Col INT'"
```

---

### Task 5: Update documentation

**Files:**
- Modify: `packages/azure-sql/CLAUDE.md`
- Modify: `docs/technical/AZURE_SQL_TECHNICAL.md` (if exists)
- Modify: `docs/documentation/azure-sql.md` (if exists, add env var to Quick Start config)

**Step 1: Update package CLAUDE.md**

In `packages/azure-sql/CLAUDE.md`:

Add to the Feature Flags section:

```bash
# Unrestricted execution (break glass)
SQL_ENABLE_UNRESTRICTED=true  # Any T-SQL: DDL, DML, EXEC, multi-batch
```

Add to the Write Operations tool list:

```
- `sql-execute-unrestricted` - Execute any T-SQL without restrictions (conditionally registered, hidden when flag is off)
```

Add to CLI Usage:

```bash
# Unrestricted execution (requires SQL_ENABLE_UNRESTRICTED=true)
mcp-sql-cli unrestricted execute "ALTER TABLE dbo.Users ADD LastLoginDate DATETIME2 NULL"
mcp-sql-cli unrestricted execute "EXEC sp_MSforeachtable 'TRUNCATE TABLE ?'"
```

**Step 2: Update technical doc** (if it exists)

Add the tool to the tool reference, add the env var to configuration.

**Step 3: Update user doc** (if it exists)

Add `SQL_ENABLE_UNRESTRICTED=false` to the Quick Start MCP config JSON.

**Step 4: Commit**

```bash
git add packages/azure-sql/CLAUDE.md docs/
git commit -m "docs(azure-sql): document sql-execute-unrestricted tool and SQL_ENABLE_UNRESTRICTED flag"
```

---

### Task 6: MCP local test

**Step 1: Test the tool via mcp-local-tester agent**

Spawn the mcp-local-tester agent to verify the tool registers correctly when the flag is set, and is hidden when it's not.

Test 1 — Flag OFF: Start MCP server without the flag, list tools, confirm `sql-execute-unrestricted` is NOT in the list.

Test 2 — Flag ON: Start MCP server with `SQL_ENABLE_UNRESTRICTED=true`, list tools, confirm `sql-execute-unrestricted` IS in the list.

**Step 2: If tests pass, inform user to reconnect MCP for final verification**
