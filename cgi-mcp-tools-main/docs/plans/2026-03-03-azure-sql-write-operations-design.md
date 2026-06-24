# Azure SQL Write Operations: Views, Stored Procedures & Record CRUD

**Date:** 2026-03-03
**Package:** `@mcp-consultant-tools/azure-sql`
**Status:** Approved

## Goal

Extend the Azure SQL MCP server with write capabilities for views, stored procedures, and record CRUD (INSERT/UPDATE/DELETE), protected by granular feature flags. Triggers remain excluded.

## Feature Flags (8 flags, all default `false`)

```bash
# Views
SQL_ENABLE_VIEW_MANAGE=false    # CREATE OR ALTER VIEW
SQL_ENABLE_VIEW_DROP=false      # DROP VIEW

# Stored Procedures
SQL_ENABLE_SPROC_MANAGE=false   # CREATE OR ALTER PROCEDURE
SQL_ENABLE_SPROC_DROP=false     # DROP PROCEDURE
SQL_ENABLE_SPROC_EXECUTE=false  # EXEC procedure

# Record CRUD
SQL_ENABLE_INSERT=false         # INSERT statements
SQL_ENABLE_UPDATE=false         # UPDATE statements
SQL_ENABLE_DELETE=false         # DELETE statements (requires WHERE clause)
```

## New Tools (8 total)

| Tool | Flag | Description |
|------|------|-------------|
| `sql-manage-view` | `SQL_ENABLE_VIEW_MANAGE` | CREATE OR ALTER a view. Agent provides name, schema, SELECT body. |
| `sql-drop-view` | `SQL_ENABLE_VIEW_DROP` | DROP a view. Checks existence first via `IF EXISTS`. |
| `sql-manage-sproc` | `SQL_ENABLE_SPROC_MANAGE` | CREATE OR ALTER a stored procedure. Agent provides name, schema, parameters, body. |
| `sql-drop-sproc` | `SQL_ENABLE_SPROC_DROP` | DROP a stored procedure. Checks existence first via `IF EXISTS`. |
| `sql-execute-sproc` | `SQL_ENABLE_SPROC_EXECUTE` | Execute a stored procedure with optional typed parameters. Returns result set. |
| `sql-insert-records` | `SQL_ENABLE_INSERT` | Execute an INSERT statement. Freeform SQL. |
| `sql-update-records` | `SQL_ENABLE_UPDATE` | Execute an UPDATE statement. Freeform SQL. |
| `sql-delete-records` | `SQL_ENABLE_DELETE` | Execute a DELETE statement. Freeform SQL. WHERE clause required. |

**Existing tools unchanged:** All 11 read-only tools remain exactly as they are.

## Architecture

### New Files

| File | Purpose |
|------|---------|
| `services/write-service.ts` | Business logic for view/sproc management and record CRUD |
| `tools/view-tools.ts` | MCP tool registration for view operations |
| `tools/sproc-tools.ts` | MCP tool registration for sproc operations |
| `tools/crud-tools.ts` | MCP tool registration for INSERT/UPDATE/DELETE |
| `cli/commands/view-commands.ts` | CLI commands for view operations |
| `cli/commands/sproc-commands.ts` | CLI commands for sproc operations |
| `cli/commands/crud-commands.ts` | CLI commands for record CRUD |

### Modified Files

| File | Change |
|------|--------|
| `types.ts` | Add `WriteService` getter + 8 `check*Enabled()` methods |
| `context-factory.ts` | Wire `WriteService` lazy getter + guard functions |
| `index.ts` | Same changes as context-factory |
| `tools/index.ts` | Register `view-tools.ts`, `sproc-tools.ts`, and `crud-tools.ts` |
| `cli/commands/index.ts` | Register view, sproc, and crud command files |
| `tool-examples.ts` | Add examples for view/sproc definitions, CRUD queries |
| `.env.example` | Add 8 new env vars |

### ServiceContext Changes

```typescript
export interface ServiceContext {
  readonly connection: ConnectionService;
  readonly query: QueryService;
  readonly write: WriteService;           // NEW
  checkViewManageEnabled(): void;         // NEW
  checkViewDropEnabled(): void;           // NEW
  checkSprocManageEnabled(): void;        // NEW
  checkSprocDropEnabled(): void;          // NEW
  checkSprocExecuteEnabled(): void;       // NEW
  checkInsertEnabled(): void;             // NEW
  checkUpdateEnabled(): void;             // NEW
  checkDeleteEnabled(): void;             // NEW
}
```

## WriteService Design

### View Management

`manageView(serverId, database, schema, viewName, selectBody)`:
- Constructs: `CREATE OR ALTER VIEW [schema].[viewName] AS <selectBody>`
- Schema/name validated via regex `^[a-zA-Z_][a-zA-Z0-9_]*$`
- The SELECT body is provided by the agent as-is (DDL doesn't support parameterized definition bodies)
- Audit logged with operationType `'CREATE'`

`dropView(serverId, database, schema, viewName)`:
- Constructs: `DROP VIEW IF EXISTS [schema].[viewName]`
- Schema/name validated via regex
- Audit logged with operationType `'DELETE'`

### Stored Procedure Management

`manageSproc(serverId, database, schema, sprocName, definition)`:
- Constructs: `CREATE OR ALTER PROCEDURE [schema].[sprocName] <definition>`
- Definition includes parameter declarations and body (everything after the procedure name)
- Schema/name validated via regex
- Audit logged with operationType `'CREATE'`

`dropSproc(serverId, database, schema, sprocName)`:
- Constructs: `DROP PROCEDURE IF EXISTS [schema].[sprocName]`
- Schema/name validated via regex
- Audit logged with operationType `'DELETE'`

`executeSproc(serverId, database, schema, sprocName, parameters?)`:
- Uses `mssql` library's `request.execute()` method (not raw SQL string building)
- Parameters passed as typed inputs via `request.input(name, value)`
- Returns result set(s) with same row/size limits as SELECT queries
- Audit logged with operationType `'READ'` (since it returns data)

### Record CRUD

`executeInsert(serverId, database, query)`:
- Validates query starts with `INSERT` (after comment stripping)
- Blocks dangerous patterns: DROP, CREATE, ALTER, TRUNCATE, GRANT, REVOKE, DENY, xp_, sp_, OPENQUERY, OPENROWSET
- Returns `{ rowsAffected }` from mssql result
- Audit logged with operationType `'CREATE'`

`executeUpdate(serverId, database, query)`:
- Validates query starts with `UPDATE`
- Same dangerous pattern blocking as INSERT
- Returns `{ rowsAffected }`
- Audit logged with operationType `'UPDATE'`

`executeDelete(serverId, database, query)`:
- Validates query starts with `DELETE`
- **Requires WHERE clause** — rejects queries without `WHERE` to prevent accidental full-table deletes
- Same dangerous pattern blocking
- Returns `{ rowsAffected }`
- Audit logged with operationType `'DELETE'`

### Input Validation

**Object names** (schema, view name, sproc name) validated with:
```typescript
const IDENTIFIER_REGEX = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
```
This prevents SQL injection through identifiers. DDL definition bodies cannot be parameterized (SQL limitation), but structured tool parameters prevent arbitrary SQL injection.

**CRUD queries** validated with:
1. Comment stripping (same as executeSelectQuery)
2. Statement type enforcement (must start with correct keyword)
3. Dangerous pattern blocking (DDL, permission changes, linked server queries)
4. DELETE requires WHERE clause

### Audit Logging

Every write operation is audit-logged:
```typescript
auditLogger.log({
  operation: 'manage-view',
  operationType: 'CREATE',
  componentType: 'View',
  componentName: `${serverId}/${database}/${schema}.${viewName}`,
  parameters: { definition: body.substring(0, 500) },
  success: true,
  executionTimeMs: timer()
});
```

## Tool Parameters

### sql-manage-view
```
schemaName: string (required) - Schema name, e.g. "dbo"
viewName: string (required) - View name
selectBody: string (required) - The SELECT statement that defines the view
serverId?: string - Omit for default
database?: string - Omit for default
```

### sql-drop-view
```
schemaName: string (required) - Schema name
viewName: string (required) - View name
serverId?: string
database?: string
```

### sql-manage-sproc
```
schemaName: string (required) - Schema name
sprocName: string (required) - Procedure name
definition: string (required) - Full procedure body including parameters and AS BEGIN...END
serverId?: string
database?: string
```

### sql-drop-sproc
```
schemaName: string (required) - Schema name
sprocName: string (required) - Procedure name
serverId?: string
database?: string
```

### sql-execute-sproc
```
schemaName: string (required) - Schema name
sprocName: string (required) - Procedure name
parameters?: string (optional) - JSON object of parameter name-value pairs
serverId?: string
database?: string
```

### sql-insert-records
```
query: string (required) - INSERT SQL statement
serverId?: string - Omit for default
database?: string - Omit for default
```

### sql-update-records
```
query: string (required) - UPDATE SQL statement
serverId?: string - Omit for default
database?: string - Omit for default
```

### sql-delete-records
```
query: string (required) - DELETE SQL statement (WHERE clause required)
serverId?: string - Omit for default
database?: string - Omit for default
```

## What Stays the Same

- All 11 existing read-only tools unchanged
- `executeSelectQuery()` validation unchanged (still blocks CREATE/ALTER/DROP/EXEC keywords)
- Connection pooling unchanged
- All 3 existing prompts unchanged
- No triggers support (explicitly excluded)
