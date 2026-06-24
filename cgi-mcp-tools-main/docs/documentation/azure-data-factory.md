# Azure Data Factory

<!-- Agent: For complete tool reference, parameters, examples, troubleshooting,
     and implementation details, see docs/technical/AZURE_DATA_FACTORY_TECHNICAL.md -->

**Package:** `@mcp-consultant-tools/azure-data-factory`

MCP server for Azure Data Factory providing pipeline execution, monitoring, and error debugging across one or multiple factories.

## Configuration

### Recommended: with 1Password

Credentials are resolved at runtime via biometric authentication — no secrets stored in config files. Requires the [1Password desktop app](https://1password.com/downloads) with CLI integration enabled (Settings > Developer > "Integrate with 1Password CLI"). See [1Password Secret Resolution](1PASSWORD_SECRET_RESOLUTION.md) for full setup guide.

```json
{
  "mcpServers": {
    "azure-data-factory": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/azure-data-factory@beta", "mcp-adf"],
      "env": {
        "AZURE_DATA_FACTORY_SUBSCRIPTION_ID": "your-subscription-id",
        "AZURE_DATA_FACTORY_RESOURCE_GROUP": "your-resource-group",
        "AZURE_DATA_FACTORY_NAME": "your-factory-name",
        "AZURE_TENANT_ID": "op://Work/ADF-App-Registration/tenantid",
        "AZURE_CLIENT_ID": "op://Work/ADF-App-Registration/username",
        "AZURE_CLIENT_SECRET": "op://Work/ADF-App-Registration/password",
        "AZURE_DATA_FACTORY_ENABLE_WRITE": "false",
        "AZURE_DATA_FACTORY_ENABLE_TRIGGER_CONTROL": "false"
      }
    }
  }
}
```

### Alternative: with local credentials

```json
{
  "mcpServers": {
    "azure-data-factory": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/azure-data-factory", "mcp-adf"],
      "env": {
        // Required (single factory mode)
        "AZURE_DATA_FACTORY_SUBSCRIPTION_ID": "your-subscription-id",
        "AZURE_DATA_FACTORY_RESOURCE_GROUP": "your-resource-group",
        "AZURE_DATA_FACTORY_NAME": "your-factory-name",
        "AZURE_TENANT_ID": "your-tenant-id",
        "AZURE_CLIENT_ID": "your-client-id",
        "AZURE_CLIENT_SECRET": "your-client-secret",
        // Feature flags (disabled by default)
        "AZURE_DATA_FACTORY_ENABLE_WRITE": "false",
        "AZURE_DATA_FACTORY_ENABLE_TRIGGER_CONTROL": "false"
      }
    }
  }
}
```

For managing multiple factories, replace the single-factory vars with `AZURE_DATA_FACTORIES` (JSON array). See the technical doc for the full schema.

## Notable Behavior

- **Read-only by default.** Pipeline execution, cancellation, and rerun require `AZURE_DATA_FACTORY_ENABLE_WRITE=true`. Trigger start/stop requires a separate `AZURE_DATA_FACTORY_ENABLE_TRIGGER_CONTROL=true` flag.
- **Linked service credentials are always redacted.** `adf-list-linked-services` automatically replaces connection strings, passwords, keys, and tokens with `[REDACTED]`.
- **Rerun from failure.** `adf-rerun-pipeline` looks up the original run automatically — pass the failed `runId`, not the pipeline name.
- **No debug mode via API.** All pipeline runs execute the published version only; unpublished/debug runs are not supported through the REST API.
