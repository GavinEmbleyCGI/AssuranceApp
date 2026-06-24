# Azure SQL Database

<!-- Agent: For complete tool reference, parameters, examples, troubleshooting,
     and implementation details, see docs/technical/AZURE_SQL_TECHNICAL.md -->

**Package:** `@mcp-consultant-tools/azure-sql`

MCP server providing read-only access to Azure SQL Database and SQL Server for schema exploration, data investigation, and ad-hoc querying. Write operations (view management, stored procedure management, and DML) are available behind per-operation feature flags.

## Configuration

### Recommended: with 1Password

Credentials are resolved at runtime via biometric authentication — no secrets stored in config files. Requires the [1Password desktop app](https://1password.com/downloads) with CLI integration enabled (Settings > Developer > "Integrate with 1Password CLI"). See [1Password Secret Resolution](1PASSWORD_SECRET_RESOLUTION.md) for full setup guide.

```json
{
  "mcpServers": {
    "azure-sql": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/azure-sql@beta", "mcp-sql"],
      "env": {
        "AZURE_SQL_SERVERS": "[{\"id\":\"prod\",\"name\":\"Production\",\"server\":\"prod.database.windows.net\",\"port\":1433,\"active\":true,\"databases\":[{\"name\":\"AppDB\",\"active\":true}],\"username\":\"mcp_readonly\",\"password\":\"...\"}]",
        "AZURE_SQL_SERVER": "your-server.database.windows.net",
        "AZURE_SQL_DATABASE": "your-database-name",
        "AZURE_SQL_USERNAME": "your-username",
        "AZURE_SQL_PASSWORD": "op://Work/AzureSQL-Server/password",
        "AZURE_SQL_USE_AZURE_AD": "false",
        "AZURE_SQL_CLIENT_ID": "",
        "AZURE_SQL_CLIENT_SECRET": "op://Work/AzureSQL-App-Registration/password",
        "AZURE_SQL_TENANT_ID": "",
        "AZURE_SQL_PORT": "1433",
        "AZURE_SQL_QUERY_TIMEOUT": "30000",
        "AZURE_SQL_MAX_RESULT_ROWS": "1000",
        "AZURE_SQL_MAX_RESPONSE_SIZE_MB": "10",
        "AZURE_SQL_CONNECTION_TIMEOUT": "15000",
        "AZURE_SQL_POOL_MIN": "0",
        "AZURE_SQL_POOL_MAX": "10",
        "SQL_ENABLE_VIEW_MANAGE": "false",
        "SQL_ENABLE_VIEW_DROP": "false",
        "SQL_ENABLE_SPROC_MANAGE": "false",
        "SQL_ENABLE_SPROC_DROP": "false",
        "SQL_ENABLE_SPROC_EXECUTE": "false",
        "SQL_ENABLE_INSERT": "false",
        "SQL_ENABLE_UPDATE": "false",
        "SQL_ENABLE_DELETE": "false",
        "SQL_ENABLE_UNRESTRICTED": "false"
      }
    }
  }
}
```

### Alternative: with local credentials

```json
{
  "mcpServers": {
    "azure-sql": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/azure-sql", "mcp-sql"],
      "env": {
        // Required — choose ONE option:
        // Option A: Multi-server (recommended)
        "AZURE_SQL_SERVERS": "[{\"id\":\"prod\",\"name\":\"Production\",\"server\":\"prod.database.windows.net\",\"port\":1433,\"active\":true,\"databases\":[{\"name\":\"AppDB\",\"active\":true}],\"username\":\"mcp_readonly\",\"password\":\"...\"}]",
        // Option B: Single server (legacy)
        "AZURE_SQL_SERVER": "your-server.database.windows.net",
        "AZURE_SQL_DATABASE": "your-database-name",
        "AZURE_SQL_USERNAME": "your-username",
        "AZURE_SQL_PASSWORD": "your-password",
        // Azure AD auth (alternative to username/password)
        "AZURE_SQL_USE_AZURE_AD": "false",
        "AZURE_SQL_CLIENT_ID": "",
        "AZURE_SQL_CLIENT_SECRET": "",
        "AZURE_SQL_TENANT_ID": "",
        // Optional (defaults shown)
        "AZURE_SQL_PORT": "1433",
        "AZURE_SQL_QUERY_TIMEOUT": "30000",
        "AZURE_SQL_MAX_RESULT_ROWS": "1000",
        "AZURE_SQL_MAX_RESPONSE_SIZE_MB": "10",
        "AZURE_SQL_CONNECTION_TIMEOUT": "15000",
        "AZURE_SQL_POOL_MIN": "0",
        "AZURE_SQL_POOL_MAX": "10",
        // Write operations — all disabled by default
        "SQL_ENABLE_VIEW_MANAGE": "false",
        "SQL_ENABLE_VIEW_DROP": "false",
        "SQL_ENABLE_SPROC_MANAGE": "false",
        "SQL_ENABLE_SPROC_DROP": "false",
        "SQL_ENABLE_SPROC_EXECUTE": "false",
        "SQL_ENABLE_INSERT": "false",
        "SQL_ENABLE_UPDATE": "false",
        "SQL_ENABLE_DELETE": "false",
        // Break-glass: conditionally registered — tool is HIDDEN when false
        "SQL_ENABLE_UNRESTRICTED": "false"
      }
    }
  }
}
```

## Prompts

| Prompt | Description |
|--------|-------------|
| `sql-database-overview` | Comprehensive overview of all database objects (tables, views, procedures, triggers, functions) |
| `sql-table-details` | Detailed table report including columns, indexes, and foreign key relationships |
| `sql-query-results` | Execute a SELECT query and return formatted results as a markdown table |

## Notable Behavior

- **Multi-server configuration** (`AZURE_SQL_SERVERS` JSON array) is the recommended approach for production. It supports multiple servers with per-server credentials, multiple databases per server, and database discovery mode (empty `databases[]` array queries `sys.databases`).
- **`sql-execute-query` is read-only.** Only SELECT statements are accepted; write keywords are blocked at validation time.
- **DELETE requires a WHERE clause.** `sql-delete-records` will reject any DELETE statement without a WHERE clause to prevent accidental full-table deletion.
- **Each write tool is independently gated.** Enabling `SQL_ENABLE_INSERT` does not enable `SQL_ENABLE_DELETE`; each flag controls its own tool.
- **`sql-execute-unrestricted` is conditionally registered.** Unlike other write tools (which are always visible but throw when called with the flag off), this tool does not appear in the MCP tool list at all unless `SQL_ENABLE_UNRESTRICTED=true`. Use it as a break-glass for incident response or environment resets — it accepts any T-SQL including DDL, multi-statement batches, and `GO` separators.
