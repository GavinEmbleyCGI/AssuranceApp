# Log Analytics

<!-- Agent: For complete tool reference, parameters, examples, troubleshooting,
     and implementation details, see docs/technical/LOG_ANALYTICS_TECHNICAL.md -->

**Package:** `@mcp-consultant-tools/log-analytics`

MCP server providing KQL-based access to Azure Log Analytics workspaces, with specialized tools for Azure Functions troubleshooting, cross-table log investigation, and SmartConnectorCloud sync debugging.

## Configuration

### Recommended: with 1Password

Credentials are resolved at runtime via biometric authentication — no secrets stored in config files. Requires the [1Password desktop app](https://1password.com/downloads) with CLI integration enabled (Settings > Developer > "Integrate with 1Password CLI"). See [1Password Secret Resolution](1PASSWORD_SECRET_RESOLUTION.md) for full setup guide.

```json
{
  "mcpServers": {
    "log-analytics": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/log-analytics@beta", "mcp-loganalytics"],
      "env": {
        "LOGANALYTICS_WORKSPACE_ID": "your-workspace-guid",
        "LOGANALYTICS_TENANT_ID": "op://Work/LogAnalytics-App-Registration/tenantid",
        "LOGANALYTICS_CLIENT_ID": "op://Work/LogAnalytics-App-Registration/username",
        "LOGANALYTICS_CLIENT_SECRET": "op://Work/LogAnalytics-App-Registration/password",
        "LOGANALYTICS_AUTH_METHOD": "entra-id"
      }
    }
  }
}
```

### Alternative: with local credentials

```json
{
  "mcpServers": {
    "log-analytics": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/log-analytics", "mcp-loganalytics"],
      "env": {
        // Required: choose ONE of these workspace options
        "LOGANALYTICS_WORKSPACE_ID": "your-workspace-guid",
        // OR multi-workspace: "LOGANALYTICS_RESOURCES": "[{\"id\":\"prod\",\"name\":\"Production\",\"workspaceId\":\"guid\",\"active\":true}]",
        // Required: Entra ID credentials (can reuse APPINSIGHTS_* if already configured)
        "LOGANALYTICS_TENANT_ID": "your-tenant-id",
        "LOGANALYTICS_CLIENT_ID": "your-client-id",
        "LOGANALYTICS_CLIENT_SECRET": "your-client-secret",
        // Optional (defaults shown)
        "LOGANALYTICS_AUTH_METHOD": "entra-id"
      }
    }
  }
}
```

**Shared credentials:** If Application Insights is already configured, `LOGANALYTICS_TENANT_ID/CLIENT_ID/CLIENT_SECRET` automatically fall back to `APPINSIGHTS_TENANT_ID/CLIENT_ID/CLIENT_SECRET`. A single Azure AD app registration covers both integrations.

## Prompts

| Prompt | Description |
|--------|-------------|
| `la-workspace-summary` | Workspace health report: function stats, top errors, recommendations |
| `la-fn-troubleshooting` | Full troubleshooting guide for a specific Azure Function (logs, errors, stats, invocations) |
| `la-fn-performance` | Performance analysis report with invocation statistics |
| `la-logs-report` | Formatted log report with analysis for any table |

## Notable Behavior

- **Retry deduplication:** Investigation tools (`la-investigate-app`, `la-investigate-sync`, `la-get-error-summary`) group by `OperationId` by default, so a message that retried 10 times appears as 1 row with `RetryCount: 10`. Disable with `deduplicateRetries: false`.
- **SCC workspace naming:** `la-investigate-sync` expects workspace IDs matching the pattern `log-{env}-{client}-...` and auto-derives the sync function app name (`func-{env}-{client}-sc-sync-...`). Only relevant for SmartConnectorCloud clients.
- **Column presets:** All query tools accept `columnPreset: "minimal" | "investigation" | "full"` to reduce token consumption. `minimal` (4 columns) reduces output by ~80%. Default is `full` for backwards compatibility.
- **Output format:** All tools accept `outputFormat: "json" | "markdown"`. Investigation tools default to `markdown`; query tools default to `json`.
