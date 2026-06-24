# Azure Service Bus

<!-- Agent: For complete tool reference, parameters, examples, troubleshooting,
     and implementation details, see docs/technical/SERVICE_BUS_TECHNICAL.md -->

**Package:** `@mcp-consultant-tools/service-bus`

Read-only inspection of Azure Service Bus queues and dead letter queues for troubleshooting, monitoring, and message investigation across single or multiple namespaces.

## Configuration

### Recommended: with 1Password

Credentials are resolved at runtime via biometric authentication — no secrets stored in config files. Requires the [1Password desktop app](https://1password.com/downloads) with CLI integration enabled (Settings > Developer > "Integrate with 1Password CLI"). See [1Password Secret Resolution](1PASSWORD_SECRET_RESOLUTION.md) for full setup guide.

```json
{
  "mcpServers": {
    "service-bus": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/service-bus@beta", "mcp-sb"],
      "env": {
        "SERVICEBUS_NAMESPACE": "your-namespace.servicebus.windows.net",
        "SERVICEBUS_TENANT_ID": "op://Work/ServiceBus-App-Registration/tenantid",
        "SERVICEBUS_CLIENT_ID": "op://Work/ServiceBus-App-Registration/username",
        "SERVICEBUS_CLIENT_SECRET": "op://Work/ServiceBus-App-Registration/password",
        "SERVICEBUS_CONNECTION_STRING": "op://Work/ServiceBus-ConnectionString/password",
        "SERVICEBUS_SANITIZE_MESSAGES": "false",
        "SERVICEBUS_MAX_PEEK_MESSAGES": "100",
        "SERVICEBUS_MAX_SEARCH_MESSAGES": "500",
        "SERVICEBUS_PEEK_TIMEOUT": "30000",
        "SERVICEBUS_RETRY_MAX_ATTEMPTS": "3",
        "SERVICEBUS_RETRY_DELAY": "1000",
        "SERVICEBUS_CACHE_QUEUE_LIST_TTL": "300"
      }
    }
  }
}
```

### Alternative: with local credentials

```json
{
  "mcpServers": {
    "service-bus": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/service-bus", "mcp-sb"],
      "env": {
        // Required: choose ONE namespace option
        "SERVICEBUS_NAMESPACE": "your-namespace.servicebus.windows.net",
        // "SERVICEBUS_RESOURCES": "[{\"id\":\"prod\",\"name\":\"Production\",\"namespace\":\"prod.servicebus.windows.net\",\"active\":true}]",
        // Required for Entra ID auth (default)
        "SERVICEBUS_TENANT_ID": "your-tenant-id",
        "SERVICEBUS_CLIENT_ID": "your-client-id",
        "SERVICEBUS_CLIENT_SECRET": "your-client-secret",
        // Alternative: connection string auth
        // "SERVICEBUS_AUTH_METHOD": "connection-string",
        // "SERVICEBUS_CONNECTION_STRING": "Endpoint=sb://...",
        // Optional (defaults shown)
        "SERVICEBUS_SANITIZE_MESSAGES": "false",
        "SERVICEBUS_MAX_PEEK_MESSAGES": "100",
        "SERVICEBUS_MAX_SEARCH_MESSAGES": "500",
        "SERVICEBUS_PEEK_TIMEOUT": "30000",
        "SERVICEBUS_RETRY_MAX_ATTEMPTS": "3",
        "SERVICEBUS_RETRY_DELAY": "1000",
        "SERVICEBUS_CACHE_QUEUE_LIST_TTL": "300"
      }
    }
  }
}
```

## Prompts

| Prompt | Description |
|--------|-------------|
| `sb-namespace-overview` | Comprehensive namespace overview with all queues and health metrics |
| `sb-queue-health` | Detailed health report for a specific queue with recommendations |
| `sb-deadletter-analysis` | DLQ investigation with pattern detection and actionable recommendations |
| `sb-message-inspection` | Detailed single message inspection with cross-service troubleshooting suggestions |

## Notable Behavior

- All message operations use `peekMessages()` only — messages are never consumed, removed, or modified. This makes all tools safe to run in production.
- Queue lists are cached for 5 minutes (configurable via `SERVICEBUS_CACHE_QUEUE_LIST_TTL`). Use `sb-list-queues` again after the TTL to see fresh counts.
- `SERVICEBUS_SANITIZE_MESSAGES=true` redacts message bodies and application properties matching sensitive patterns before returning results. Disabled by default.
- Multi-namespace mode (`SERVICEBUS_RESOURCES` JSON array) supports an `active` flag per namespace — set `"active": false` to disable a namespace without removing its config.
