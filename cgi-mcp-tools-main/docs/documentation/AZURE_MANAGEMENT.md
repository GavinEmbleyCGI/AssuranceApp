# Azure Management

<!-- Agent: For complete tool reference, parameters, examples, troubleshooting,
     and implementation details, see docs/technical/AZURE_MANAGEMENT_TECHNICAL.md -->

**Package:** `@mcp-consultant-tools/azure-management`

Read-only MCP server for Azure Resource Manager (ARM) API, providing discovery and inspection of Azure infrastructure including Function Apps, App Services, Key Vaults, Storage, SQL, Monitoring, and Networking.

## Configuration

### Recommended: with 1Password

Credentials are resolved at runtime via biometric authentication — no secrets stored in config files. Requires the [1Password desktop app](https://1password.com/downloads) with CLI integration enabled (Settings > Developer > "Integrate with 1Password CLI"). See [1Password Secret Resolution](1PASSWORD_SECRET_RESOLUTION.md) for full setup guide.

```json
{
  "mcpServers": {
    "azure-management": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/azure-management@beta", "mcp-azure-mgmt"],
      "env": {
        "AZURE_TENANT_ID": "op://Work/Azure-App-Registration/tenantid",
        "AZURE_CLIENT_ID": "op://Work/Azure-App-Registration/username",
        "AZURE_CLIENT_SECRET": "op://Work/Azure-App-Registration/password",
        "AZURE_SUBSCRIPTION_ID": "your-subscription-id",
        "AZURE_RESOURCE_GROUP": "",
        "AZURE_REDACT_SECRETS": "true"
      }
    }
  }
}
```

### Alternative: with local credentials

```json
{
  "mcpServers": {
    "azure-management": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/azure-management", "mcp-azure-mgmt"],
      "env": {
        // Required
        "AZURE_TENANT_ID": "your-tenant-id",
        "AZURE_CLIENT_ID": "your-client-id",
        "AZURE_CLIENT_SECRET": "your-client-secret",
        "AZURE_SUBSCRIPTION_ID": "your-subscription-id",
        // Optional (defaults shown)
        "AZURE_RESOURCE_GROUP": "",
        "AZURE_REDACT_SECRETS": "true"
      }
    }
  }
}
```

## Prompts

| Prompt | Description |
|--------|-------------|
| `azure-resource-discovery` | Guide through discovering and understanding resources in a subscription |
| `function-app-troubleshooting` | Diagnose issues with a specific Function App |
| `alert-investigation` | Investigate alert rules, action groups, and smart detectors |
| `infrastructure-overview` | Generate a comprehensive infrastructure summary report |

## Notable Behavior

- **Read-only:** No tools modify, create, or delete resources — safe for production subscriptions.
- **Secret redaction:** Connection strings and keys in app settings are redacted by default (`AZURE_REDACT_SECRETS=true`). Set to `false` to expose raw values.
- **`get-function-keys` and `list-key-vault-secrets` require elevated permissions** beyond the base Reader role — these will fail with permission errors if the service principal only has Reader access.
- **`get-resource` filters nulls by default** to reduce response size; pass `includeAllProperties=true` to get the full ARM payload.
