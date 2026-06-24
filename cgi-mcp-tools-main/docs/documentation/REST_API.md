# REST API

<!-- Agent: For complete tool reference, parameters, examples, troubleshooting,
     and implementation details, see docs/technical/REST_API_TECHNICAL.md -->

**Package:** `@mcp-consultant-tools/rest-api`

MCP server for making arbitrary HTTP calls to REST APIs with automatic authentication, including OAuth2 client credentials flow for JWT token generation and optional OpenAPI/Swagger-based endpoint discovery.

## Configuration

### Recommended: with 1Password

Credentials are resolved at runtime via biometric authentication — no secrets stored in config files. Requires the [1Password desktop app](https://1password.com/downloads) with CLI integration enabled (Settings > Developer > "Integrate with 1Password CLI"). See [1Password Secret Resolution](1PASSWORD_SECRET_RESOLUTION.md) for full setup guide.

```json
{
  "mcpServers": {
    "rest-api": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/rest-api@beta", "mcp-rest-api"],
      "env": {
        "REST_BASE_URL": "https://your-api.example.com",
        "OAUTH2_TOKEN_URL": "https://login.microsoftonline.com/{tenant-id}/oauth2/v2.0/token",
        "OAUTH2_CLIENT_ID": "op://Work/REST-API-OAuth/username",
        "OAUTH2_CLIENT_SECRET": "op://Work/REST-API-OAuth/password",
        "OAUTH2_SCOPE": "api://your-app-id/.default",
        "OAUTH2_GRANT_TYPE": "client_credentials",
        "OAUTH2_ADDITIONAL_PARAMS": "",
        "AUTH_BEARER": "",
        "AUTH_BASIC_USERNAME": "",
        "AUTH_BASIC_PASSWORD": "",
        "AUTH_APIKEY_HEADER_NAME": "X-Api-Key",
        "AUTH_APIKEY_VALUE": "",
        "REST_OPENAPI_URL": "",
        "REST_RESPONSE_SIZE_LIMIT": "10000",
        "REST_ENABLE_SSL_VERIFY": "true",
        "REST_TIMEOUT": "30000",
        "HEADER_Accept": "application/json"
      }
    }
  }
}
```

### Alternative: with local credentials

```json
{
  "mcpServers": {
    "rest-api": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/rest-api", "mcp-rest-api"],
      "env": {
        // Required
        "REST_BASE_URL": "https://your-api.example.com",
        // OAuth2 client credentials (recommended for Azure/Entra ID)
        "OAUTH2_TOKEN_URL": "https://login.microsoftonline.com/{tenant-id}/oauth2/v2.0/token",
        "OAUTH2_CLIENT_ID": "your-client-id",
        "OAUTH2_CLIENT_SECRET": "your-client-secret",
        "OAUTH2_SCOPE": "api://your-app-id/.default",
        "OAUTH2_GRANT_TYPE": "client_credentials",
        "OAUTH2_ADDITIONAL_PARAMS": "",
        // Alternative: static bearer token (omit if using OAuth2)
        "AUTH_BEARER": "",
        // Alternative: basic auth (omit if using OAuth2)
        "AUTH_BASIC_USERNAME": "",
        "AUTH_BASIC_PASSWORD": "",
        // Alternative: API key (omit if using OAuth2)
        "AUTH_APIKEY_HEADER_NAME": "X-Api-Key",
        "AUTH_APIKEY_VALUE": "",
        // Optional: OpenAPI/Swagger discovery
        "REST_OPENAPI_URL": "",
        // Optional settings (defaults shown)
        "REST_RESPONSE_SIZE_LIMIT": "10000",
        "REST_ENABLE_SSL_VERIFY": "true",
        "REST_TIMEOUT": "30000",
        // Optional: persistent custom headers (prefix with HEADER_)
        "HEADER_Accept": "application/json"
      }
    }
  }
}
```

**Authentication priority:** OAuth2 > Static Bearer > Basic Auth > API Key. Only configure one method.

**Custom headers:** Any environment variable prefixed with `HEADER_` is injected into every request. For example, `HEADER_Accept=application/json` sends `Accept: application/json`.

## Prompts

| Prompt | Description |
|--------|-------------|
| `rest-api-guide` | Overview of available tools, authentication methods, and configuration options |
| `rest-api-troubleshoot` | Troubleshooting guide for authentication failures, connection issues, and response truncation |

## Notable Behavior

- **OAuth2 token caching:** Tokens are acquired automatically on first request and cached in memory. They refresh 5 minutes before expiration. Use `rest-refresh-token` to force an immediate cache clear.
- **Response size limiting:** Responses exceeding `REST_RESPONSE_SIZE_LIMIT` (default 10 KB) are truncated. The response includes truncation metadata indicating original vs. returned size.
- **Auth header redaction:** Authorization headers and API key headers are replaced with `[REDACTED]` in all responses. Only safe headers (`Accept`, `Content-Type`, `Cache-Control`, etc.) are shown.
- **OpenAPI discovery:** Set `REST_OPENAPI_URL` to enable `rest-list-endpoints` and `rest-get-schema` for exploring API structure without prior knowledge.
- **`REST_ENABLE_SSL_VERIFY=false`:** Disables SSL certificate verification. For development with self-signed certificates only — never use in production.
