# PowerPlatform Data

<!-- Agent: For complete tool reference, parameters, examples, troubleshooting,
     and implementation details, see docs/technical/POWERPLATFORM_TECHNICAL.md -->

**Package:** `@mcp-consultant-tools/powerplatform-data`

MCP server for Dataverse record operations: query records, get records, create, update, delete, execute actions, and manage record associations. Write operations are disabled by default and require explicit feature flags. Not production-safe without proper access controls and approval workflows.

## Configuration

### Recommended: with 1Password

Credentials are resolved at runtime via biometric authentication — no secrets stored in config files. Requires the [1Password desktop app](https://1password.com/downloads) with CLI integration enabled (Settings > Developer > "Integrate with 1Password CLI"). See [1Password Secret Resolution](1PASSWORD_SECRET_RESOLUTION.md) for full setup guide.

```json
{
  "mcpServers": {
    "powerplatform-data": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/powerplatform-data@beta", "mcp-pp-data"],
      "env": {
        "POWERPLATFORM_URL": "https://yourenvironment.crm.dynamics.com",
        "POWERPLATFORM_CLIENT_ID": "op://Work/PP-App-Registration/username",
        "POWERPLATFORM_TENANT_ID": "op://Work/PP-App-Registration/tenantid",
        "POWERPLATFORM_CLIENT_SECRET": "op://Work/PP-App-Registration/password",
        "POWERPLATFORM_ENABLE_CREATE": "false",
        "POWERPLATFORM_ENABLE_UPDATE": "false",
        "POWERPLATFORM_ENABLE_DELETE": "false",
        "POWERPLATFORM_ENABLE_ACTIONS": "false"
      }
    }
  }
}
```

### Alternative: with local credentials

```json
{
  "mcpServers": {
    "powerplatform-data": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/powerplatform-data", "mcp-pp-data"],
      "env": {
        "POWERPLATFORM_URL": "https://yourenvironment.crm.dynamics.com",
        "POWERPLATFORM_CLIENT_ID": "your-client-id",
        "POWERPLATFORM_TENANT_ID": "your-tenant-id",
        "POWERPLATFORM_CLIENT_SECRET": "your-client-secret",
        "POWERPLATFORM_ENABLE_CREATE": "false",
        "POWERPLATFORM_ENABLE_UPDATE": "false",
        "POWERPLATFORM_ENABLE_DELETE": "false",
        "POWERPLATFORM_ENABLE_ACTIONS": "false"
      }
    }
  }
}
```

**Authentication:** Same as the read-only package. Omit `POWERPLATFORM_CLIENT_SECRET` for interactive (SSO) auth.

## Feature Flags

All write operations are **disabled by default**. Enable only the operations you need:

| Flag | Default | Enables |
|------|---------|---------|
| `POWERPLATFORM_ENABLE_CREATE` | `false` | `create-record`, `associate-records` |
| `POWERPLATFORM_ENABLE_UPDATE` | `false` | `update-record` |
| `POWERPLATFORM_ENABLE_DELETE` | `false` | `delete-record`, `disassociate-records` |
| `POWERPLATFORM_ENABLE_ACTIONS` | `false` | `execute-action` |

Read-only tools (`query-records`, `get-record`, `get-entity-metadata`, `get-lookup-target`, `get-flow-runs`, `get-flow-run-details`) are always available regardless of flags.

## Notable Behavior

- **`delete-record` requires double confirmation:** Both `POWERPLATFORM_ENABLE_DELETE=true` and the `confirm: true` parameter must be set. Deletion is permanent and cannot be undone.
- **`associate-records` uses `ENABLE_CREATE`:** For N:N relationships, use `associate-records` instead of `create-record` — intersect entities do not support the Create message directly (error `0x80040800`).
- **Lookup fields use `@odata.bind` syntax:** `"parentaccountid@odata.bind": "/accounts(<guid>)"`. Use `get-lookup-target` to discover the correct plural entity name and syntax for a given lookup field.
- **`get-entity-metadata` returns `EntitySetName`:** Required to know the correct plural entity name for all data tools (e.g., `accounts`, `contacts`). Use this before performing CRUD operations on unfamiliar entities.
- **All write operations are audit-logged:** Create, update, delete, and action executions are logged with timestamps, parameters, and execution time.

## Related Packages

- [POWERPLATFORM.md](POWERPLATFORM.md) - Read-only metadata, validation, and audit tools
- [POWERPLATFORM_CUSTOMIZATION.md](POWERPLATFORM_CUSTOMIZATION.md) - Schema modifications
