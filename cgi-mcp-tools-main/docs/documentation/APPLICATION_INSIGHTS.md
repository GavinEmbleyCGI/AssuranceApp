# Application Insights

<!-- Agent: For complete tool reference, parameters, examples, troubleshooting,
     and implementation details, see docs/technical/APPLICATION_INSIGHTS_TECHNICAL.md -->

**Package:** `@mcp-consultant-tools/application-insights`

MCP server for Azure Application Insights providing 10 tools and 5 prompts for querying telemetry data — exceptions, performance metrics, dependencies, traces, and availability results. Read-only, production-safe.

## Configuration

### Recommended: with 1Password

Credentials are resolved at runtime via biometric authentication — no secrets stored in config files. Requires the [1Password desktop app](https://1password.com/downloads) with CLI integration enabled (Settings > Developer > "Integrate with 1Password CLI"). See [1Password Secret Resolution](1PASSWORD_SECRET_RESOLUTION.md) for full setup guide.

```json
{
  "mcpServers": {
    "application-insights": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/application-insights@beta", "mcp-appins"],
      "env": {
        "APPINSIGHTS_RESOURCES": "[{\"id\":\"prod-api\",\"name\":\"Production API\",\"appId\":\"your-app-id\",\"active\":true}]",
        "APPINSIGHTS_APP_ID": "your-app-id",
        "APPINSIGHTS_TENANT_ID": "op://Work/AppInsights-App-Registration/tenantid",
        "APPINSIGHTS_CLIENT_ID": "op://Work/AppInsights-App-Registration/username",
        "APPINSIGHTS_CLIENT_SECRET": "op://Work/AppInsights-App-Registration/password",
        "APPINSIGHTS_API_KEY": "op://Work/AppInsights-API-Key/credential",
        "APPINSIGHTS_AUTH_METHOD": "entra-id"
      }
    }
  }
}
```

### Alternative: with local credentials

```json
{
  "mcpServers": {
    "application-insights": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/application-insights", "mcp-appins"],
      "env": {
        // Required: choose ONE resource configuration option
        // Option A: Multiple resources (recommended)
        "APPINSIGHTS_RESOURCES": "[{\"id\":\"prod-api\",\"name\":\"Production API\",\"appId\":\"your-app-id\",\"active\":true}]",
        // Option B: Single resource fallback
        "APPINSIGHTS_APP_ID": "your-app-id",
        // Required for Entra ID auth (recommended)
        "APPINSIGHTS_TENANT_ID": "your-tenant-id",
        "APPINSIGHTS_CLIENT_ID": "your-client-id",
        "APPINSIGHTS_CLIENT_SECRET": "your-client-secret",
        // Optional for API key auth (alternative to Entra ID)
        "APPINSIGHTS_API_KEY": "your-api-key",
        // Optional (defaults shown)
        "APPINSIGHTS_AUTH_METHOD": "entra-id"
      }
    }
  }
}
```

## Prompts

| Prompt | Description |
|--------|-------------|
| `ai-exception-summary` | Exception summary report with frequency analysis and recommendations |
| `ai-performance-report` | Performance analysis with slowest operations and P95/P99 percentiles |
| `ai-dependency-health` | External dependency health with success rates per target |
| `ai-availability-report` | Availability test results and uptime statistics |
| `ai-troubleshooting-guide` | Comprehensive incident guide combining all telemetry sources |

## Notable Behavior

- **Multi-resource support**: Configure multiple Application Insights resources via `APPINSIGHTS_RESOURCES` JSON array. Each resource has an `active` flag for quick toggling without removing configuration. Use `ai-list-resources` to see configured resources and their IDs.
- **Auth method choice**: Entra ID gives 60 req/min with no daily cap. API key is limited to 15 req/min and 1,500 req/day — use Entra ID for production.
- **Timespans**: All time-range parameters use ISO 8601 duration format (`PT1H`, `PT12H`, `P1D`, `P7D`).
- **Trace severity levels**: `ai-get-traces` filters by numeric severity (0=Verbose, 1=Info, 2=Warning, 3=Error, 4=Critical, default: 2).
