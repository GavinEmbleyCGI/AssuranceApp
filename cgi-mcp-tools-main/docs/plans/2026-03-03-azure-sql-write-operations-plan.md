# Azure SQL Write Operations Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add 8 new tools to the Azure SQL MCP server for view management (CREATE OR ALTER, DROP), stored procedure management (CREATE OR ALTER, DROP, EXECUTE), and record CRUD (INSERT, UPDATE, DELETE), all protected by granular feature flags.

**Architecture:** New `WriteService` class handles all write operations. Feature flags on `ServiceContext` gate each operation type. New tool files (`view-tools.ts`, `sproc-tools.ts`, `crud-tools.ts`) and corresponding CLI command files. Existing read-only tools are untouched.

**Tech Stack:** TypeScript, mssql, Zod, MCP SDK, Commander.js

**Design doc:** `docs/plans/2026-03-03-azure-sql-write-operations-design.md`

---

### Task 1: Update ServiceContext with Feature Flag Guards

**Files:**
- Modify: `packages/azure-sql/src/types.ts`

**Step 1: Add WriteService import and guard methods to ServiceContext interface**

```typescript
// packages/azure-sql/src/types.ts
import type { ConnectionService } from './services/connection-service.js';
import type { QueryService } from './services/query-service.js';
import type { WriteService } from './services/write-service.js';

export interface ServiceContext {
  readonly connection: ConnectionService;
  readonly query: QueryService;
  readonly write: WriteService;
  checkViewManageEnabled(): void;
  checkViewDropEnabled(): void;
  checkSprocManageEnabled(): void;
  checkSprocDropEnabled(): void;
  checkSprocExecuteEnabled(): void;
  checkInsertEnabled(): void;
  checkUpdateEnabled(): void;
  checkDeleteEnabled(): void;
}
```

**Step 2: Build to verify types compile (will fail until WriteService exists)**

This is expected to fail — WriteService doesn't exist yet. Just save the file.

**Step 3: Commit**

```bash
git add packages/azure-sql/src/types.ts
git commit -m "feat(azure-sql): add WriteService and feature flag guards to ServiceContext"
```

---

### Task 2: Create WriteService — View Management Methods

**Files:**
- Create: `packages/azure-sql/src/services/write-service.ts`
- Modify: `packages/azure-sql/src/services/index.ts`

**Step 1: Create `write-service.ts` with identifier validation and view methods**

```typescript
// packages/azure-sql/src/services/write-service.ts
import { auditLogger } from '@mcp-consultant-tools/core';
import type { ConnectionService } from './connection-service.js';

/** Regex for safe SQL identifiers — prevents injection via object names */
const IDENTIFIER_REGEX = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

function validateIdentifier(name: string, label: string): void {
  if (!IDENTIFIER_REGEX.test(name)) {
    throw new Error(
      `Invalid ${label}: '${name}'. Must match pattern: letters, digits, underscores only, starting with a letter or underscore.`
    );
  }
}

export interface WriteResult {
  success: boolean;
  message: string;
  objectName?: string;
  rowsAffected?: number;
}

export class WriteService {
  constructor(private readonly connectionService: ConnectionService) {}

  /**
   * CREATE OR ALTER a view.
   */
  async manageView(
    serverId: string,
    database: string,
    schemaName: string,
    viewName: string,
    selectBody: string
  ): Promise<WriteResult> {
    validateIdentifier(schemaName, 'schema name');
    validateIdentifier(viewName, 'view name');

    const timer = auditLogger.startTimer();
    const sql = `CREATE OR ALTER VIEW [${schemaName}].[${viewName}] AS\n${selectBody}`;

    try {
      const pool = await this.connectionService.getPool(serverId, database);
      await pool.request().query(sql);

      auditLogger.log({
        operation: 'manage-view',
        operationType: 'CREATE',
        componentType: 'View',
        componentName: `${serverId}/${database}/${schemaName}.${viewName}`,
        parameters: { definition: selectBody.substring(0, 500) },
        success: true,
        executionTimeMs: timer(),
      });

      return {
        success: true,
        message: `View [${schemaName}].[${viewName}] created or updated successfully.`,
        objectName: `${schemaName}.${viewName}`,
      };
    } catch (error: any) {
      auditLogger.log({
        operation: 'manage-view',
        operationType: 'CREATE',
        componentType: 'View',
        componentName: `${serverId}/${database}/${schemaName}.${viewName}`,
        success: false,
        error: error.message,
        executionTimeMs: timer(),
      });
      throw new Error(
        `Failed to create/alter view [${schemaName}].[${viewName}]: ${this.connectionService.sanitizeErrorMessage(error.message)}`
      );
    }
  }

  /**
   * DROP a view (with IF EXISTS safety).
   */
  async dropView(
    serverId: string,
    database: string,
    schemaName: string,
    viewName: string
  ): Promise<WriteResult> {
    validateIdentifier(schemaName, 'schema name');
    validateIdentifier(viewName, 'view name');

    const timer = auditLogger.startTimer();
    const sql = `DROP VIEW IF EXISTS [${schemaName}].[${viewName}]`;

    try {
      const pool = await this.connectionService.getPool(serverId, database);
      await pool.request().query(sql);

      auditLogger.log({
        operation: 'drop-view',
        operationType: 'DELETE',
        componentType: 'View',
        componentName: `${serverId}/${database}/${schemaName}.${viewName}`,
        success: true,
        executionTimeMs: timer(),
      });

      return {
        success: true,
        message: `View [${schemaName}].[${viewName}] dropped successfully.`,
        objectName: `${schemaName}.${viewName}`,
      };
    } catch (error: any) {
      auditLogger.log({
        operation: 'drop-view',
        operationType: 'DELETE',
        componentType: 'View',
        componentName: `${serverId}/${database}/${schemaName}.${viewName}`,
        success: false,
        error: error.message,
        executionTimeMs: timer(),
      });
      throw new Error(
        `Failed to drop view [${schemaName}].[${viewName}]: ${this.connectionService.sanitizeErrorMessage(error.message)}`
      );
    }
  }
}
```

**Step 2: Add WriteService to the services barrel export**

In `packages/azure-sql/src/services/index.ts`, add:

```typescript
export { WriteService } from './write-service.js';
```

**Step 3: Build**

```bash
npm run build --workspace=packages/azure-sql
```

Expected: May still fail because `types.ts` references WriteService but context-factory doesn't return it yet. That's fine.

**Step 4: Commit**

```bash
git add packages/azure-sql/src/services/write-service.ts packages/azure-sql/src/services/index.ts
git commit -m "feat(azure-sql): add WriteService with view management methods"
```

---

### Task 3: Add Stored Procedure Methods to WriteService

**Files:**
- Modify: `packages/azure-sql/src/services/write-service.ts`

**Step 1: Add manageSproc, dropSproc, and executeSproc methods**

Append these methods to the `WriteService` class in `write-service.ts`:

```typescript
  /**
   * CREATE OR ALTER a stored procedure.
   */
  async manageSproc(
    serverId: string,
    database: string,
    schemaName: string,
    sprocName: string,
    definition: string
  ): Promise<WriteResult> {
    validateIdentifier(schemaName, 'schema name');
    validateIdentifier(sprocName, 'procedure name');

    const timer = auditLogger.startTimer();
    const sql = `CREATE OR ALTER PROCEDURE [${schemaName}].[${sprocName}]\n${definition}`;

    try {
      const pool = await this.connectionService.getPool(serverId, database);
      await pool.request().query(sql);

      auditLogger.log({
        operation: 'manage-sproc',
        operationType: 'CREATE',
        componentType: 'StoredProcedure',
        componentName: `${serverId}/${database}/${schemaName}.${sprocName}`,
        parameters: { definition: definition.substring(0, 500) },
        success: true,
        executionTimeMs: timer(),
      });

      return {
        success: true,
        message: `Stored procedure [${schemaName}].[${sprocName}] created or updated successfully.`,
        objectName: `${schemaName}.${sprocName}`,
      };
    } catch (error: any) {
      auditLogger.log({
        operation: 'manage-sproc',
        operationType: 'CREATE',
        componentType: 'StoredProcedure',
        componentName: `${serverId}/${database}/${schemaName}.${sprocName}`,
        success: false,
        error: error.message,
        executionTimeMs: timer(),
      });
      throw new Error(
        `Failed to create/alter procedure [${schemaName}].[${sprocName}]: ${this.connectionService.sanitizeErrorMessage(error.message)}`
      );
    }
  }

  /**
   * DROP a stored procedure (with IF EXISTS safety).
   */
  async dropSproc(
    serverId: string,
    database: string,
    schemaName: string,
    sprocName: string
  ): Promise<WriteResult> {
    validateIdentifier(schemaName, 'schema name');
    validateIdentifier(sprocName, 'procedure name');

    const timer = auditLogger.startTimer();
    const sql = `DROP PROCEDURE IF EXISTS [${schemaName}].[${sprocName}]`;

    try {
      const pool = await this.connectionService.getPool(serverId, database);
      await pool.request().query(sql);

      auditLogger.log({
        operation: 'drop-sproc',
        operationType: 'DELETE',
        componentType: 'StoredProcedure',
        componentName: `${serverId}/${database}/${schemaName}.${sprocName}`,
        success: true,
        executionTimeMs: timer(),
      });

      return {
        success: true,
        message: `Stored procedure [${schemaName}].[${sprocName}] dropped successfully.`,
        objectName: `${schemaName}.${sprocName}`,
      };
    } catch (error: any) {
      auditLogger.log({
        operation: 'drop-sproc',
        operationType: 'DELETE',
        componentType: 'StoredProcedure',
        componentName: `${serverId}/${database}/${schemaName}.${sprocName}`,
        success: false,
        error: error.message,
        executionTimeMs: timer(),
      });
      throw new Error(
        `Failed to drop procedure [${schemaName}].[${sprocName}]: ${this.connectionService.sanitizeErrorMessage(error.message)}`
      );
    }
  }

  /**
   * Execute a stored procedure with optional parameters.
   * Uses mssql's request.execute() for safe parameterized execution.
   */
  async executeSproc(
    serverId: string,
    database: string,
    schemaName: string,
    sprocName: string,
    parameters?: Record<string, any>
  ): Promise<{ rows: any[]; rowCount: number; returnValue: number }> {
    validateIdentifier(schemaName, 'schema name');
    validateIdentifier(sprocName, 'procedure name');

    const timer = auditLogger.startTimer();
    const qualifiedName = `${schemaName}.${sprocName}`;

    try {
      const pool = await this.connectionService.getPool(serverId, database);
      const request = pool.request();

      if (parameters) {
        for (const [key, value] of Object.entries(parameters)) {
          request.input(key, value);
        }
      }

      const result = await request.execute(qualifiedName);
      const rows = result.recordset || [];

      auditLogger.log({
        operation: 'execute-sproc',
        operationType: 'READ',
        componentType: 'StoredProcedure',
        componentName: `${serverId}/${database}/${qualifiedName}`,
        parameters: {
          parameterCount: parameters ? Object.keys(parameters).length : 0,
          rowCount: rows.length,
        },
        success: true,
        executionTimeMs: timer(),
      });

      return {
        rows,
        rowCount: rows.length,
        returnValue: result.returnValue,
      };
    } catch (error: any) {
      auditLogger.log({
        operation: 'execute-sproc',
        operationType: 'READ',
        componentType: 'StoredProcedure',
        componentName: `${serverId}/${database}/${qualifiedName}`,
        success: false,
        error: error.message,
        executionTimeMs: timer(),
      });
      throw new Error(
        `Failed to execute procedure [${qualifiedName}]: ${this.connectionService.sanitizeErrorMessage(error.message)}`
      );
    }
  }
```

**Step 2: Build**

```bash
npm run build --workspace=packages/azure-sql
```

**Step 3: Commit**

```bash
git add packages/azure-sql/src/services/write-service.ts
git commit -m "feat(azure-sql): add stored procedure management and execution to WriteService"
```

---

### Task 4: Add Record CRUD Methods to WriteService

**Files:**
- Modify: `packages/azure-sql/src/services/write-service.ts`

**Step 1: Add private helper for SQL statement validation, then INSERT/UPDATE/DELETE methods**

Add a private helper method and the three CRUD methods to `WriteService`:

```typescript
  /**
   * Strip SQL comments and normalize whitespace (same approach as executeSelectQuery).
   */
  private cleanSql(query: string): string {
    return query
      .replace(/--.*$/gm, '')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Validate that a DML query does not contain DDL or dangerous patterns.
   * Allows the specified statementType (INSERT, UPDATE, DELETE) but blocks schema changes.
   */
  private validateDmlQuery(query: string, statementType: 'INSERT' | 'UPDATE' | 'DELETE'): void {
    const clean = this.cleanSql(query).toLowerCase();

    if (!clean.startsWith(statementType.toLowerCase())) {
      throw new Error(`Query must start with ${statementType}. Got: "${clean.substring(0, 50)}..."`);
    }

    const dangerousPatterns = [
      { pattern: /\b(drop|create|alter|truncate)\b/i, name: 'schema modifications' },
      { pattern: /\b(exec|execute|sp_executesql)\b/i, name: 'command execution' },
      { pattern: /\b(xp_|sp_)\w+/i, name: 'system stored procedures' },
      { pattern: /\b(grant|revoke|deny)\b/i, name: 'permission changes' },
      { pattern: /\b(openquery|openrowset|opendatasource)\b/i, name: 'linked server queries' },
    ];

    for (const { pattern, name } of dangerousPatterns) {
      if (pattern.test(clean)) {
        throw new Error(`Query contains forbidden pattern (${name}). Only ${statementType} statements are allowed.`);
      }
    }
  }

  /**
   * Execute an INSERT statement.
   */
  async executeInsert(
    serverId: string,
    database: string,
    query: string
  ): Promise<WriteResult> {
    this.validateDmlQuery(query, 'INSERT');

    const timer = auditLogger.startTimer();

    try {
      const pool = await this.connectionService.getPool(serverId, database);
      const result = await pool.request().query(query);

      auditLogger.log({
        operation: 'execute-insert',
        operationType: 'CREATE',
        componentType: 'Record',
        componentName: `${serverId}/${database}`,
        parameters: { query: query.substring(0, 500), rowsAffected: result.rowsAffected?.[0] },
        success: true,
        executionTimeMs: timer(),
      });

      return {
        success: true,
        message: `INSERT completed. ${result.rowsAffected?.[0] ?? 0} row(s) affected.`,
        rowsAffected: result.rowsAffected?.[0] ?? 0,
      };
    } catch (error: any) {
      auditLogger.log({
        operation: 'execute-insert',
        operationType: 'CREATE',
        componentType: 'Record',
        componentName: `${serverId}/${database}`,
        success: false,
        error: error.message,
        parameters: { query: query.substring(0, 500) },
        executionTimeMs: timer(),
      });
      throw new Error(
        `INSERT failed: ${this.connectionService.sanitizeErrorMessage(error.message)}`
      );
    }
  }

  /**
   * Execute an UPDATE statement.
   */
  async executeUpdate(
    serverId: string,
    database: string,
    query: string
  ): Promise<WriteResult> {
    this.validateDmlQuery(query, 'UPDATE');

    const timer = auditLogger.startTimer();

    try {
      const pool = await this.connectionService.getPool(serverId, database);
      const result = await pool.request().query(query);

      auditLogger.log({
        operation: 'execute-update',
        operationType: 'UPDATE',
        componentType: 'Record',
        componentName: `${serverId}/${database}`,
        parameters: { query: query.substring(0, 500), rowsAffected: result.rowsAffected?.[0] },
        success: true,
        executionTimeMs: timer(),
      });

      return {
        success: true,
        message: `UPDATE completed. ${result.rowsAffected?.[0] ?? 0} row(s) affected.`,
        rowsAffected: result.rowsAffected?.[0] ?? 0,
      };
    } catch (error: any) {
      auditLogger.log({
        operation: 'execute-update',
        operationType: 'UPDATE',
        componentType: 'Record',
        componentName: `${serverId}/${database}`,
        success: false,
        error: error.message,
        parameters: { query: query.substring(0, 500) },
        executionTimeMs: timer(),
      });
      throw new Error(
        `UPDATE failed: ${this.connectionService.sanitizeErrorMessage(error.message)}`
      );
    }
  }

  /**
   * Execute a DELETE statement. Requires WHERE clause for safety.
   */
  async executeDelete(
    serverId: string,
    database: string,
    query: string
  ): Promise<WriteResult> {
    this.validateDmlQuery(query, 'DELETE');

    // Safety: require WHERE clause to prevent accidental full-table deletes
    const clean = this.cleanSql(query).toLowerCase();
    if (!clean.includes('where')) {
      throw new Error(
        'DELETE without WHERE clause is not allowed. Add a WHERE clause to target specific rows. ' +
        'If you truly need to delete all rows, use "WHERE 1=1" as explicit confirmation.'
      );
    }

    const timer = auditLogger.startTimer();

    try {
      const pool = await this.connectionService.getPool(serverId, database);
      const result = await pool.request().query(query);

      auditLogger.log({
        operation: 'execute-delete',
        operationType: 'DELETE',
        componentType: 'Record',
        componentName: `${serverId}/${database}`,
        parameters: { query: query.substring(0, 500), rowsAffected: result.rowsAffected?.[0] },
        success: true,
        executionTimeMs: timer(),
      });

      return {
        success: true,
        message: `DELETE completed. ${result.rowsAffected?.[0] ?? 0} row(s) affected.`,
        rowsAffected: result.rowsAffected?.[0] ?? 0,
      };
    } catch (error: any) {
      auditLogger.log({
        operation: 'execute-delete',
        operationType: 'DELETE',
        componentType: 'Record',
        componentName: `${serverId}/${database}`,
        success: false,
        error: error.message,
        parameters: { query: query.substring(0, 500) },
        executionTimeMs: timer(),
      });
      throw new Error(
        `DELETE failed: ${this.connectionService.sanitizeErrorMessage(error.message)}`
      );
    }
  }
```

**Step 2: Build**

```bash
npm run build --workspace=packages/azure-sql
```

**Step 3: Commit**

```bash
git add packages/azure-sql/src/services/write-service.ts
git commit -m "feat(azure-sql): add INSERT/UPDATE/DELETE record CRUD to WriteService"
```

---

### Task 5: Wire WriteService into Context Factories

**Files:**
- Modify: `packages/azure-sql/src/context-factory.ts`
- Modify: `packages/azure-sql/src/index.ts`

**Step 1: Update `context-factory.ts`**

Add WriteService import, lazy getter, and 8 guard functions. The full file should look like:

```typescript
import { ConnectionService } from './services/connection-service.js';
import { QueryService } from './services/query-service.js';
import { WriteService } from './services/write-service.js';
import type { AzureSqlConfig } from './services/connection-service.js';
import type { ServiceContext } from './types.js';

export function createServiceContext(): ServiceContext {
  let connection: ConnectionService | null = null;
  let query: QueryService | null = null;
  let write: WriteService | null = null;

  function getConnection(): ConnectionService {
    // ... existing connection setup logic (unchanged)
  }

  return {
    get connection() { return getConnection(); },
    get query() { return query ??= new QueryService(getConnection()); },
    get write() { return write ??= new WriteService(getConnection()); },
    checkViewManageEnabled() {
      if (process.env.SQL_ENABLE_VIEW_MANAGE !== 'true') {
        throw new Error('View management is disabled. Set SQL_ENABLE_VIEW_MANAGE=true to enable CREATE OR ALTER VIEW.');
      }
    },
    checkViewDropEnabled() {
      if (process.env.SQL_ENABLE_VIEW_DROP !== 'true') {
        throw new Error('View drop is disabled. Set SQL_ENABLE_VIEW_DROP=true to enable DROP VIEW.');
      }
    },
    checkSprocManageEnabled() {
      if (process.env.SQL_ENABLE_SPROC_MANAGE !== 'true') {
        throw new Error('Stored procedure management is disabled. Set SQL_ENABLE_SPROC_MANAGE=true to enable CREATE OR ALTER PROCEDURE.');
      }
    },
    checkSprocDropEnabled() {
      if (process.env.SQL_ENABLE_SPROC_DROP !== 'true') {
        throw new Error('Stored procedure drop is disabled. Set SQL_ENABLE_SPROC_DROP=true to enable DROP PROCEDURE.');
      }
    },
    checkSprocExecuteEnabled() {
      if (process.env.SQL_ENABLE_SPROC_EXECUTE !== 'true') {
        throw new Error('Stored procedure execution is disabled. Set SQL_ENABLE_SPROC_EXECUTE=true to enable EXEC.');
      }
    },
    checkInsertEnabled() {
      if (process.env.SQL_ENABLE_INSERT !== 'true') {
        throw new Error('INSERT operations are disabled. Set SQL_ENABLE_INSERT=true to enable.');
      }
    },
    checkUpdateEnabled() {
      if (process.env.SQL_ENABLE_UPDATE !== 'true') {
        throw new Error('UPDATE operations are disabled. Set SQL_ENABLE_UPDATE=true to enable.');
      }
    },
    checkDeleteEnabled() {
      if (process.env.SQL_ENABLE_DELETE !== 'true') {
        throw new Error('DELETE operations are disabled. Set SQL_ENABLE_DELETE=true to enable.');
      }
    },
  };
}
```

**Step 2: Apply the same changes to `index.ts`**

In `packages/azure-sql/src/index.ts`, mirror the exact same changes to the `createServiceContext()` function:
- Add `WriteService` import
- Add `let write: WriteService | null = null;`
- Add `get write()` lazy getter
- Add all 8 `check*Enabled()` guard functions

Also add the WriteService to the backward-compatible exports:

```typescript
export { WriteService } from './services/write-service.js';
```

**Step 3: Build and verify**

```bash
npm run build --workspace=packages/azure-sql
```

Expected: SUCCESS — all types now align.

**Step 4: Commit**

```bash
git add packages/azure-sql/src/context-factory.ts packages/azure-sql/src/index.ts
git commit -m "feat(azure-sql): wire WriteService and feature flag guards into context factories"
```

---

### Task 6: Add Tool Examples for Write Operations

**Files:**
- Modify: `packages/azure-sql/src/tool-examples.ts`

**Step 1: Add example arrays for new tools**

Append to `packages/azure-sql/src/tool-examples.ts`:

```typescript
export const VIEW_BODY_EXAMPLES = [
  { label: 'Simple view', value: 'SELECT Id, Name, Email FROM dbo.Users WHERE IsActive = 1' },
  { label: 'Join view', value: 'SELECT o.Id, o.OrderDate, c.Name AS CustomerName FROM dbo.Orders o JOIN dbo.Customers c ON o.CustomerId = c.Id' },
];

export const SPROC_DEFINITION_EXAMPLES = [
  { label: 'Simple query proc', value: '@Status INT\nAS\nBEGIN\n  SELECT * FROM dbo.Orders WHERE StatusId = @Status;\nEND' },
  { label: 'Insert proc', value: '@Name NVARCHAR(100), @Email NVARCHAR(200)\nAS\nBEGIN\n  INSERT INTO dbo.Users (Name, Email) VALUES (@Name, @Email);\nEND' },
];

export const SPROC_PARAMS_EXAMPLES = [
  { label: 'Single parameter', value: '{"Status": 1}' },
  { label: 'Multiple parameters', value: '{"Name": "John Doe", "Email": "john@example.com"}' },
];

export const INSERT_QUERY_EXAMPLES = [
  { label: 'Single row insert', value: "INSERT INTO dbo.Users (Name, Email) VALUES ('Jane Doe', 'jane@example.com')" },
  { label: 'Multi-row insert', value: "INSERT INTO dbo.AuditLog (Action, Timestamp) VALUES ('Login', GETDATE()), ('Logout', GETDATE())" },
];

export const UPDATE_QUERY_EXAMPLES = [
  { label: 'Update by ID', value: "UPDATE dbo.Users SET Email = 'new@example.com' WHERE Id = 42" },
  { label: 'Update with condition', value: "UPDATE dbo.Orders SET Status = 'Shipped' WHERE OrderDate < '2025-01-01' AND Status = 'Pending'" },
];

export const DELETE_QUERY_EXAMPLES = [
  { label: 'Delete by ID', value: "DELETE FROM dbo.AuditLog WHERE Id = 123" },
  { label: 'Delete by condition', value: "DELETE FROM dbo.Sessions WHERE ExpiresAt < GETDATE()" },
];
```

**Step 2: Build**

```bash
npm run build --workspace=packages/azure-sql
```

**Step 3: Commit**

```bash
git add packages/azure-sql/src/tool-examples.ts
git commit -m "feat(azure-sql): add tool examples for write operations"
```

---

### Task 7: Create View MCP Tools

**Files:**
- Create: `packages/azure-sql/src/tools/view-tools.ts`
- Modify: `packages/azure-sql/src/tools/index.ts`

**Step 1: Create `view-tools.ts`**

```typescript
// packages/azure-sql/src/tools/view-tools.ts
import { z } from 'zod';
import type { ServiceContext } from '../types.js';
import { descWithExamples, VIEW_BODY_EXAMPLES, SCHEMA_NAME_EXAMPLES } from '../tool-examples.js';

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
  return defaultsUsed.length > 0 ? `\n\nℹ️ Used defaults: ${defaultsUsed.join(', ')}` : '';
}

export function registerViewTools(server: any, ctx: ServiceContext): void {
  server.tool(
    "sql-manage-view",
    "Create or update a SQL view using CREATE OR ALTER VIEW. Requires SQL_ENABLE_VIEW_MANAGE=true.",
    {
      schemaName: z.string().describe(descWithExamples("Schema name", SCHEMA_NAME_EXAMPLES)),
      viewName: z.string().describe("View name (e.g., 'vw_ActiveUsers')"),
      selectBody: z.string().describe(descWithExamples("The SELECT statement that defines the view body (without CREATE VIEW wrapper)", VIEW_BODY_EXAMPLES)),
      serverId: z.string().optional().describe("⚠️ OMIT to use default server. DO NOT GUESS."),
      database: z.string().optional().describe("⚠️ OMIT to use default database. DO NOT GUESS."),
    },
    async ({ schemaName, viewName, selectBody, serverId, database }: {
      schemaName: string; viewName: string; selectBody: string;
      serverId?: string; database?: string;
    }) => {
      try {
        ctx.checkViewManageEnabled();
        const resolvedServerId = ctx.connection.resolveServerId(serverId);
        const resolvedDatabase = ctx.connection.resolveDatabase(resolvedServerId, database);
        const result = await ctx.write.manageView(resolvedServerId, resolvedDatabase, schemaName, viewName, selectBody);
        const defaultsMsg = buildDefaultsUsedMessage(serverId, resolvedServerId, database, resolvedDatabase);
        return {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) + defaultsMsg }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error managing view: ${error.message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    "sql-drop-view",
    "Drop a SQL view using DROP VIEW IF EXISTS. Requires SQL_ENABLE_VIEW_DROP=true.",
    {
      schemaName: z.string().describe(descWithExamples("Schema name", SCHEMA_NAME_EXAMPLES)),
      viewName: z.string().describe("View name to drop"),
      serverId: z.string().optional().describe("⚠️ OMIT to use default server. DO NOT GUESS."),
      database: z.string().optional().describe("⚠️ OMIT to use default database. DO NOT GUESS."),
    },
    async ({ schemaName, viewName, serverId, database }: {
      schemaName: string; viewName: string;
      serverId?: string; database?: string;
    }) => {
      try {
        ctx.checkViewDropEnabled();
        const resolvedServerId = ctx.connection.resolveServerId(serverId);
        const resolvedDatabase = ctx.connection.resolveDatabase(resolvedServerId, database);
        const result = await ctx.write.dropView(resolvedServerId, resolvedDatabase, schemaName, viewName);
        const defaultsMsg = buildDefaultsUsedMessage(serverId, resolvedServerId, database, resolvedDatabase);
        return {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) + defaultsMsg }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error dropping view: ${error.message}` }],
          isError: true,
        };
      }
    }
  );
}
```

**Step 2: Register in `tools/index.ts`**

Add import and call to `registerAllTools`:

```typescript
import { registerViewTools } from './view-tools.js';

export function registerAllTools(server: any, ctx: ServiceContext): void {
  registerConnectionTools(server, ctx);
  registerQueryTools(server, ctx);
  registerViewTools(server, ctx);
}

export { registerViewTools } from './view-tools.js';
```

**Step 3: Build**

```bash
npm run build --workspace=packages/azure-sql
```

Expected: SUCCESS

**Step 4: Commit**

```bash
git add packages/azure-sql/src/tools/view-tools.ts packages/azure-sql/src/tools/index.ts
git commit -m "feat(azure-sql): add sql-manage-view and sql-drop-view MCP tools"
```

---

### Task 8: Create Stored Procedure MCP Tools

**Files:**
- Create: `packages/azure-sql/src/tools/sproc-tools.ts`
- Modify: `packages/azure-sql/src/tools/index.ts`

**Step 1: Create `sproc-tools.ts`**

```typescript
// packages/azure-sql/src/tools/sproc-tools.ts
import { z } from 'zod';
import type { ServiceContext } from '../types.js';
import { descWithExamples, SPROC_DEFINITION_EXAMPLES, SPROC_PARAMS_EXAMPLES, SCHEMA_NAME_EXAMPLES } from '../tool-examples.js';

function buildDefaultsUsedMessage(
  providedServerId: string | undefined,
  resolvedServerId: string,
  providedDatabase?: string | undefined,
  resolvedDatabase?: string
): string {
  const defaultsUsed: string[] = [];
  if (!providedServerId) defaultsUsed.push(`server='${resolvedServerId}'`);
  if (resolvedDatabase !== undefined && !providedDatabase) defaultsUsed.push(`database='${resolvedDatabase}'`);
  return defaultsUsed.length > 0 ? `\n\nℹ️ Used defaults: ${defaultsUsed.join(', ')}` : '';
}

export function registerSprocTools(server: any, ctx: ServiceContext): void {
  server.tool(
    "sql-manage-sproc",
    "Create or update a stored procedure using CREATE OR ALTER PROCEDURE. Requires SQL_ENABLE_SPROC_MANAGE=true.",
    {
      schemaName: z.string().describe(descWithExamples("Schema name", SCHEMA_NAME_EXAMPLES)),
      sprocName: z.string().describe("Stored procedure name (e.g., 'usp_GetActiveUsers')"),
      definition: z.string().describe(descWithExamples(
        "Full procedure body including parameter declarations and AS BEGIN...END block (without CREATE PROCEDURE wrapper)",
        SPROC_DEFINITION_EXAMPLES
      )),
      serverId: z.string().optional().describe("⚠️ OMIT to use default server. DO NOT GUESS."),
      database: z.string().optional().describe("⚠️ OMIT to use default database. DO NOT GUESS."),
    },
    async ({ schemaName, sprocName, definition, serverId, database }: {
      schemaName: string; sprocName: string; definition: string;
      serverId?: string; database?: string;
    }) => {
      try {
        ctx.checkSprocManageEnabled();
        const resolvedServerId = ctx.connection.resolveServerId(serverId);
        const resolvedDatabase = ctx.connection.resolveDatabase(resolvedServerId, database);
        const result = await ctx.write.manageSproc(resolvedServerId, resolvedDatabase, schemaName, sprocName, definition);
        const defaultsMsg = buildDefaultsUsedMessage(serverId, resolvedServerId, database, resolvedDatabase);
        return {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) + defaultsMsg }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error managing stored procedure: ${error.message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    "sql-drop-sproc",
    "Drop a stored procedure using DROP PROCEDURE IF EXISTS. Requires SQL_ENABLE_SPROC_DROP=true.",
    {
      schemaName: z.string().describe(descWithExamples("Schema name", SCHEMA_NAME_EXAMPLES)),
      sprocName: z.string().describe("Stored procedure name to drop"),
      serverId: z.string().optional().describe("⚠️ OMIT to use default server. DO NOT GUESS."),
      database: z.string().optional().describe("⚠️ OMIT to use default database. DO NOT GUESS."),
    },
    async ({ schemaName, sprocName, serverId, database }: {
      schemaName: string; sprocName: string;
      serverId?: string; database?: string;
    }) => {
      try {
        ctx.checkSprocDropEnabled();
        const resolvedServerId = ctx.connection.resolveServerId(serverId);
        const resolvedDatabase = ctx.connection.resolveDatabase(resolvedServerId, database);
        const result = await ctx.write.dropSproc(resolvedServerId, resolvedDatabase, schemaName, sprocName);
        const defaultsMsg = buildDefaultsUsedMessage(serverId, resolvedServerId, database, resolvedDatabase);
        return {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) + defaultsMsg }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error dropping stored procedure: ${error.message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    "sql-execute-sproc",
    "Execute a stored procedure with optional parameters. Returns result set(s). Requires SQL_ENABLE_SPROC_EXECUTE=true.",
    {
      schemaName: z.string().describe(descWithExamples("Schema name", SCHEMA_NAME_EXAMPLES)),
      sprocName: z.string().describe("Stored procedure name to execute"),
      parameters: z.string().optional().describe(descWithExamples(
        "JSON object of parameter name-value pairs (omit @ prefix from parameter names)",
        SPROC_PARAMS_EXAMPLES
      )),
      serverId: z.string().optional().describe("⚠️ OMIT to use default server. DO NOT GUESS."),
      database: z.string().optional().describe("⚠️ OMIT to use default database. DO NOT GUESS."),
    },
    async ({ schemaName, sprocName, parameters, serverId, database }: {
      schemaName: string; sprocName: string; parameters?: string;
      serverId?: string; database?: string;
    }) => {
      try {
        ctx.checkSprocExecuteEnabled();
        const resolvedServerId = ctx.connection.resolveServerId(serverId);
        const resolvedDatabase = ctx.connection.resolveDatabase(resolvedServerId, database);

        let parsedParams: Record<string, any> | undefined;
        if (parameters) {
          try {
            parsedParams = JSON.parse(parameters);
          } catch {
            throw new Error(`Invalid JSON for parameters: ${parameters}`);
          }
        }

        const result = await ctx.write.executeSproc(resolvedServerId, resolvedDatabase, schemaName, sprocName, parsedParams);
        const defaultsMsg = buildDefaultsUsedMessage(serverId, resolvedServerId, database, resolvedDatabase);
        return {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) + defaultsMsg }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error executing stored procedure: ${error.message}` }],
          isError: true,
        };
      }
    }
  );
}
```

**Step 2: Register in `tools/index.ts`**

Add import and call:

```typescript
import { registerSprocTools } from './sproc-tools.js';

// In registerAllTools:
registerSprocTools(server, ctx);

// Add barrel export:
export { registerSprocTools } from './sproc-tools.js';
```

**Step 3: Build**

```bash
npm run build --workspace=packages/azure-sql
```

**Step 4: Commit**

```bash
git add packages/azure-sql/src/tools/sproc-tools.ts packages/azure-sql/src/tools/index.ts
git commit -m "feat(azure-sql): add sql-manage-sproc, sql-drop-sproc, sql-execute-sproc MCP tools"
```

---

### Task 9: Create Record CRUD MCP Tools

**Files:**
- Create: `packages/azure-sql/src/tools/crud-tools.ts`
- Modify: `packages/azure-sql/src/tools/index.ts`

**Step 1: Create `crud-tools.ts`**

```typescript
// packages/azure-sql/src/tools/crud-tools.ts
import { z } from 'zod';
import type { ServiceContext } from '../types.js';
import { descWithExamples, INSERT_QUERY_EXAMPLES, UPDATE_QUERY_EXAMPLES, DELETE_QUERY_EXAMPLES } from '../tool-examples.js';

function buildDefaultsUsedMessage(
  providedServerId: string | undefined,
  resolvedServerId: string,
  providedDatabase?: string | undefined,
  resolvedDatabase?: string
): string {
  const defaultsUsed: string[] = [];
  if (!providedServerId) defaultsUsed.push(`server='${resolvedServerId}'`);
  if (resolvedDatabase !== undefined && !providedDatabase) defaultsUsed.push(`database='${resolvedDatabase}'`);
  return defaultsUsed.length > 0 ? `\n\nℹ️ Used defaults: ${defaultsUsed.join(', ')}` : '';
}

export function registerCrudTools(server: any, ctx: ServiceContext): void {
  server.tool(
    "sql-insert-records",
    "Execute an INSERT statement against Azure SQL Database. Requires SQL_ENABLE_INSERT=true.",
    {
      query: z.string().describe(descWithExamples("INSERT SQL statement", INSERT_QUERY_EXAMPLES)),
      serverId: z.string().optional().describe("⚠️ OMIT to use default server. DO NOT GUESS."),
      database: z.string().optional().describe("⚠️ OMIT to use default database. DO NOT GUESS."),
    },
    async ({ query, serverId, database }: { query: string; serverId?: string; database?: string }) => {
      try {
        ctx.checkInsertEnabled();
        const resolvedServerId = ctx.connection.resolveServerId(serverId);
        const resolvedDatabase = ctx.connection.resolveDatabase(resolvedServerId, database);
        const result = await ctx.write.executeInsert(resolvedServerId, resolvedDatabase, query);
        const defaultsMsg = buildDefaultsUsedMessage(serverId, resolvedServerId, database, resolvedDatabase);
        return {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) + defaultsMsg }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error executing INSERT: ${error.message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    "sql-update-records",
    "Execute an UPDATE statement against Azure SQL Database. Requires SQL_ENABLE_UPDATE=true.",
    {
      query: z.string().describe(descWithExamples("UPDATE SQL statement", UPDATE_QUERY_EXAMPLES)),
      serverId: z.string().optional().describe("⚠️ OMIT to use default server. DO NOT GUESS."),
      database: z.string().optional().describe("⚠️ OMIT to use default database. DO NOT GUESS."),
    },
    async ({ query, serverId, database }: { query: string; serverId?: string; database?: string }) => {
      try {
        ctx.checkUpdateEnabled();
        const resolvedServerId = ctx.connection.resolveServerId(serverId);
        const resolvedDatabase = ctx.connection.resolveDatabase(resolvedServerId, database);
        const result = await ctx.write.executeUpdate(resolvedServerId, resolvedDatabase, query);
        const defaultsMsg = buildDefaultsUsedMessage(serverId, resolvedServerId, database, resolvedDatabase);
        return {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) + defaultsMsg }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error executing UPDATE: ${error.message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    "sql-delete-records",
    "Execute a DELETE statement against Azure SQL Database. WHERE clause is required for safety. Requires SQL_ENABLE_DELETE=true.",
    {
      query: z.string().describe(descWithExamples("DELETE SQL statement (WHERE clause required)", DELETE_QUERY_EXAMPLES)),
      serverId: z.string().optional().describe("⚠️ OMIT to use default server. DO NOT GUESS."),
      database: z.string().optional().describe("⚠️ OMIT to use default database. DO NOT GUESS."),
    },
    async ({ query, serverId, database }: { query: string; serverId?: string; database?: string }) => {
      try {
        ctx.checkDeleteEnabled();
        const resolvedServerId = ctx.connection.resolveServerId(serverId);
        const resolvedDatabase = ctx.connection.resolveDatabase(resolvedServerId, database);
        const result = await ctx.write.executeDelete(resolvedServerId, resolvedDatabase, query);
        const defaultsMsg = buildDefaultsUsedMessage(serverId, resolvedServerId, database, resolvedDatabase);
        return {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) + defaultsMsg }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error executing DELETE: ${error.message}` }],
          isError: true,
        };
      }
    }
  );
}
```

**Step 2: Register in `tools/index.ts`**

Add import and call:

```typescript
import { registerCrudTools } from './crud-tools.js';

// In registerAllTools:
registerCrudTools(server, ctx);

// Add barrel export:
export { registerCrudTools } from './crud-tools.js';
```

**Step 3: Build**

```bash
npm run build --workspace=packages/azure-sql
```

**Step 4: Commit**

```bash
git add packages/azure-sql/src/tools/crud-tools.ts packages/azure-sql/src/tools/index.ts
git commit -m "feat(azure-sql): add sql-insert-records, sql-update-records, sql-delete-records MCP tools"
```

---

### Task 10: Create CLI Commands for View Operations

**Files:**
- Create: `packages/azure-sql/src/cli/commands/view-commands.ts`
- Modify: `packages/azure-sql/src/cli/commands/index.ts`

**Step 1: Create `view-commands.ts`**

```typescript
// packages/azure-sql/src/cli/commands/view-commands.ts
import type { Command } from 'commander';
import { getGlobalFlags, handleCliError } from '@mcp-consultant-tools/core';
import type { ServiceContext } from '../../types.js';
import { outputResult } from '../output.js';

export function registerViewCommands(program: Command, ctx: ServiceContext): void {
  const view = program.command('view').description('View management operations');

  view
    .command('manage')
    .description('Create or update a view (CREATE OR ALTER VIEW)')
    .argument('<schemaName>', "Schema name (e.g., 'dbo')")
    .argument('<viewName>', 'View name')
    .argument('<selectBody>', 'SELECT statement defining the view')
    .option('-s, --server-id <id>', 'Server ID (omit for default)')
    .option('-d, --database <name>', 'Database name (omit for default)')
    .action(async (schemaName: string, viewName: string, selectBody: string, opts: any) => {
      try {
        ctx.checkViewManageEnabled();
        const resolvedServerId = ctx.connection.resolveServerId(opts.serverId);
        const resolvedDatabase = ctx.connection.resolveDatabase(resolvedServerId, opts.database);
        const result = await ctx.write.manageView(resolvedServerId, resolvedDatabase, schemaName, viewName, selectBody);
        outputResult(
          { fileName: `sql-view-manage-${schemaName}-${viewName}`, data: result, summary: result.message },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'manage view'); }
    });

  view
    .command('drop')
    .description('Drop a view (DROP VIEW IF EXISTS)')
    .argument('<schemaName>', "Schema name (e.g., 'dbo')")
    .argument('<viewName>', 'View name to drop')
    .option('-s, --server-id <id>', 'Server ID (omit for default)')
    .option('-d, --database <name>', 'Database name (omit for default)')
    .action(async (schemaName: string, viewName: string, opts: any) => {
      try {
        ctx.checkViewDropEnabled();
        const resolvedServerId = ctx.connection.resolveServerId(opts.serverId);
        const resolvedDatabase = ctx.connection.resolveDatabase(resolvedServerId, opts.database);
        const result = await ctx.write.dropView(resolvedServerId, resolvedDatabase, schemaName, viewName);
        outputResult(
          { fileName: `sql-view-drop-${schemaName}-${viewName}`, data: result, summary: result.message },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'drop view'); }
    });
}
```

**Step 2: Register in `cli/commands/index.ts`**

Add import and call:

```typescript
import { registerViewCommands } from './view-commands.js';

// In registerAllCommands:
registerViewCommands(program, ctx);

export { registerViewCommands } from './view-commands.js';
```

**Step 3: Build and verify CLI help**

```bash
npm run build --workspace=packages/azure-sql
node packages/azure-sql/build/cli.js view --help
```

**Step 4: Commit**

```bash
git add packages/azure-sql/src/cli/commands/view-commands.ts packages/azure-sql/src/cli/commands/index.ts
git commit -m "feat(azure-sql): add view CLI commands"
```

---

### Task 11: Create CLI Commands for Stored Procedure Operations

**Files:**
- Create: `packages/azure-sql/src/cli/commands/sproc-commands.ts`
- Modify: `packages/azure-sql/src/cli/commands/index.ts`

**Step 1: Create `sproc-commands.ts`**

```typescript
// packages/azure-sql/src/cli/commands/sproc-commands.ts
import type { Command } from 'commander';
import { getGlobalFlags, handleCliError } from '@mcp-consultant-tools/core';
import type { ServiceContext } from '../../types.js';
import { outputResult } from '../output.js';

export function registerSprocCommands(program: Command, ctx: ServiceContext): void {
  const sproc = program.command('sproc').description('Stored procedure management operations');

  sproc
    .command('manage')
    .description('Create or update a stored procedure (CREATE OR ALTER PROCEDURE)')
    .argument('<schemaName>', "Schema name (e.g., 'dbo')")
    .argument('<sprocName>', 'Stored procedure name')
    .argument('<definition>', 'Full procedure body including parameters and AS BEGIN...END')
    .option('-s, --server-id <id>', 'Server ID (omit for default)')
    .option('-d, --database <name>', 'Database name (omit for default)')
    .action(async (schemaName: string, sprocName: string, definition: string, opts: any) => {
      try {
        ctx.checkSprocManageEnabled();
        const resolvedServerId = ctx.connection.resolveServerId(opts.serverId);
        const resolvedDatabase = ctx.connection.resolveDatabase(resolvedServerId, opts.database);
        const result = await ctx.write.manageSproc(resolvedServerId, resolvedDatabase, schemaName, sprocName, definition);
        outputResult(
          { fileName: `sql-sproc-manage-${schemaName}-${sprocName}`, data: result, summary: result.message },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'manage stored procedure'); }
    });

  sproc
    .command('drop')
    .description('Drop a stored procedure (DROP PROCEDURE IF EXISTS)')
    .argument('<schemaName>', "Schema name (e.g., 'dbo')")
    .argument('<sprocName>', 'Stored procedure name to drop')
    .option('-s, --server-id <id>', 'Server ID (omit for default)')
    .option('-d, --database <name>', 'Database name (omit for default)')
    .action(async (schemaName: string, sprocName: string, opts: any) => {
      try {
        ctx.checkSprocDropEnabled();
        const resolvedServerId = ctx.connection.resolveServerId(opts.serverId);
        const resolvedDatabase = ctx.connection.resolveDatabase(resolvedServerId, opts.database);
        const result = await ctx.write.dropSproc(resolvedServerId, resolvedDatabase, schemaName, sprocName);
        outputResult(
          { fileName: `sql-sproc-drop-${schemaName}-${sprocName}`, data: result, summary: result.message },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'drop stored procedure'); }
    });

  sproc
    .command('execute')
    .description('Execute a stored procedure with optional parameters')
    .argument('<schemaName>', "Schema name (e.g., 'dbo')")
    .argument('<sprocName>', 'Stored procedure name to execute')
    .option('-p, --parameters <json>', 'JSON object of parameter name-value pairs')
    .option('-s, --server-id <id>', 'Server ID (omit for default)')
    .option('-d, --database <name>', 'Database name (omit for default)')
    .action(async (schemaName: string, sprocName: string, opts: any) => {
      try {
        ctx.checkSprocExecuteEnabled();
        const resolvedServerId = ctx.connection.resolveServerId(opts.serverId);
        const resolvedDatabase = ctx.connection.resolveDatabase(resolvedServerId, opts.database);

        let parsedParams: Record<string, any> | undefined;
        if (opts.parameters) {
          try {
            parsedParams = JSON.parse(opts.parameters);
          } catch {
            throw new Error(`Invalid JSON for parameters: ${opts.parameters}`);
          }
        }

        const result = await ctx.write.executeSproc(resolvedServerId, resolvedDatabase, schemaName, sprocName, parsedParams);
        outputResult(
          { fileName: `sql-sproc-exec-${schemaName}-${sprocName}`, data: result, summary: `Executed ${schemaName}.${sprocName}: ${result.rowCount} row(s) returned` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'execute stored procedure'); }
    });
}
```

**Step 2: Register in `cli/commands/index.ts`**

```typescript
import { registerSprocCommands } from './sproc-commands.js';

// In registerAllCommands:
registerSprocCommands(program, ctx);

export { registerSprocCommands } from './sproc-commands.js';
```

**Step 3: Build and verify**

```bash
npm run build --workspace=packages/azure-sql
node packages/azure-sql/build/cli.js sproc --help
```

**Step 4: Commit**

```bash
git add packages/azure-sql/src/cli/commands/sproc-commands.ts packages/azure-sql/src/cli/commands/index.ts
git commit -m "feat(azure-sql): add sproc CLI commands"
```

---

### Task 12: Create CLI Commands for Record CRUD

**Files:**
- Create: `packages/azure-sql/src/cli/commands/crud-commands.ts`
- Modify: `packages/azure-sql/src/cli/commands/index.ts`

**Step 1: Create `crud-commands.ts`**

```typescript
// packages/azure-sql/src/cli/commands/crud-commands.ts
import type { Command } from 'commander';
import { getGlobalFlags, handleCliError } from '@mcp-consultant-tools/core';
import type { ServiceContext } from '../../types.js';
import { outputResult } from '../output.js';

export function registerCrudCommands(program: Command, ctx: ServiceContext): void {
  const crud = program.command('crud').description('Record CRUD operations (INSERT, UPDATE, DELETE)');

  crud
    .command('insert')
    .description('Execute an INSERT statement')
    .argument('<query>', 'INSERT SQL statement')
    .option('-s, --server-id <id>', 'Server ID (omit for default)')
    .option('-d, --database <name>', 'Database name (omit for default)')
    .action(async (query: string, opts: any) => {
      try {
        ctx.checkInsertEnabled();
        const resolvedServerId = ctx.connection.resolveServerId(opts.serverId);
        const resolvedDatabase = ctx.connection.resolveDatabase(resolvedServerId, opts.database);
        const result = await ctx.write.executeInsert(resolvedServerId, resolvedDatabase, query);
        outputResult(
          { fileName: 'sql-insert-result', data: result, summary: result.message },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'insert'); }
    });

  crud
    .command('update')
    .description('Execute an UPDATE statement')
    .argument('<query>', 'UPDATE SQL statement')
    .option('-s, --server-id <id>', 'Server ID (omit for default)')
    .option('-d, --database <name>', 'Database name (omit for default)')
    .action(async (query: string, opts: any) => {
      try {
        ctx.checkUpdateEnabled();
        const resolvedServerId = ctx.connection.resolveServerId(opts.serverId);
        const resolvedDatabase = ctx.connection.resolveDatabase(resolvedServerId, opts.database);
        const result = await ctx.write.executeUpdate(resolvedServerId, resolvedDatabase, query);
        outputResult(
          { fileName: 'sql-update-result', data: result, summary: result.message },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'update'); }
    });

  crud
    .command('delete')
    .description('Execute a DELETE statement (WHERE clause required)')
    .argument('<query>', 'DELETE SQL statement (must include WHERE clause)')
    .option('-s, --server-id <id>', 'Server ID (omit for default)')
    .option('-d, --database <name>', 'Database name (omit for default)')
    .action(async (query: string, opts: any) => {
      try {
        ctx.checkDeleteEnabled();
        const resolvedServerId = ctx.connection.resolveServerId(opts.serverId);
        const resolvedDatabase = ctx.connection.resolveDatabase(resolvedServerId, opts.database);
        const result = await ctx.write.executeDelete(resolvedServerId, resolvedDatabase, query);
        outputResult(
          { fileName: 'sql-delete-result', data: result, summary: result.message },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'delete'); }
    });
}
```

**Step 2: Register in `cli/commands/index.ts`**

```typescript
import { registerCrudCommands } from './crud-commands.js';

// In registerAllCommands:
registerCrudCommands(program, ctx);

export { registerCrudCommands } from './crud-commands.js';
```

**Step 3: Build and verify**

```bash
npm run build --workspace=packages/azure-sql
node packages/azure-sql/build/cli.js crud --help
```

**Step 4: Commit**

```bash
git add packages/azure-sql/src/cli/commands/crud-commands.ts packages/azure-sql/src/cli/commands/index.ts
git commit -m "feat(azure-sql): add CRUD CLI commands (insert, update, delete)"
```

---

### Task 13: Full Build and CLI Verification

**Files:** None (verification only)

**Step 1: Full monorepo build**

```bash
npm run build
```

Expected: SUCCESS across all packages.

**Step 2: Verify all CLI help outputs**

```bash
node packages/azure-sql/build/cli.js --help
node packages/azure-sql/build/cli.js view --help
node packages/azure-sql/build/cli.js sproc --help
node packages/azure-sql/build/cli.js crud --help
```

**Step 3: Verify existing CLIs still work**

```bash
for pkg in azure-devops azure-devops-admin powerplatform powerplatform-customization powerplatform-data figma application-insights log-analytics azure-sql service-bus sharepoint github-enterprise azure-b2c azure-data-factory azure-management azure-storage rest-api teams; do
  node packages/$pkg/build/cli.js --help > /dev/null 2>&1 && echo "OK: $pkg" || echo "FAIL: $pkg"
done
```

---

### Task 14: Update Documentation

**Files:**
- Modify: `packages/azure-sql/CLAUDE.md`
- Modify: `docs/documentation/AZURE_SQL.md`
- Modify: `docs/technical/AZURE_SQL_TECHNICAL.md`

**Step 1: Update `packages/azure-sql/CLAUDE.md`**

Key changes:
- Update tool count from 11 to 19
- Change "Read-Only" to "Read-Only by default, write operations require feature flags"
- Add feature flags section listing all 8 env vars
- Add new tool names to Key Tools section
- Add CLI commands for view, sproc, and crud

**Step 2: Update `docs/documentation/AZURE_SQL.md`**

Add sections for:
- Feature flags configuration with all 8 env vars
- View management tools (sql-manage-view, sql-drop-view) with usage examples
- Stored procedure tools (sql-manage-sproc, sql-drop-sproc, sql-execute-sproc) with usage examples
- Record CRUD tools (sql-insert-records, sql-update-records, sql-delete-records) with usage examples
- Safety design (DELETE requires WHERE, identifier validation, audit logging)
- CLI usage for all new commands

**Step 3: Update `docs/technical/AZURE_SQL_TECHNICAL.md`**

Add sections for:
- WriteService architecture
- Feature flag design
- Input validation approach (IDENTIFIER_REGEX, DML validation)
- Audit logging for write operations
- CLI command groups table (add view, sproc, crud groups)

**Step 4: Commit**

```bash
git add packages/azure-sql/CLAUDE.md docs/documentation/AZURE_SQL.md docs/technical/AZURE_SQL_TECHNICAL.md
git commit -m "docs(azure-sql): document write operations, feature flags, and new tools"
```

---

### Task 15: Update Root README Tool Counts

**Files:**
- Modify: `README.md` — Update Azure SQL tool count from 11 to 19

**Step 1: Update tool count in README**

Find the Azure SQL entry and update the tool count.

**Step 2: Commit**

```bash
git add README.md
git commit -m "docs: update Azure SQL tool count to 19"
```
