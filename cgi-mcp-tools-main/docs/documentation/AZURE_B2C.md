# Azure AD B2C

<!-- Agent: For complete tool reference, parameters, examples, troubleshooting,
     and implementation details, see docs/technical/AZURE_B2C_TECHNICAL.md -->

**Package:** `@mcp-consultant-tools/azure-b2c`

MCP server for Azure Active Directory B2C user management via Microsoft Graph API. Provides read and write operations for users and groups, with separate feature flags for each write operation category.

## Configuration

### Recommended: with 1Password

Credentials are resolved at runtime via biometric authentication — no secrets stored in config files. Requires the [1Password desktop app](https://1password.com/downloads) with CLI integration enabled (Settings > Developer > "Integrate with 1Password CLI"). See [1Password Secret Resolution](1PASSWORD_SECRET_RESOLUTION.md) for full setup guide.

```json
{
  "mcpServers": {
    "azure-b2c": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/azure-b2c@beta", "mcp-azure-b2c"],
      "env": {
        "AZURE_B2C_TENANT_ID": "op://Work/AzureB2C-App-Registration/tenantid",
        "AZURE_B2C_CLIENT_ID": "op://Work/AzureB2C-App-Registration/username",
        "AZURE_B2C_CLIENT_SECRET": "op://Work/AzureB2C-App-Registration/password",
        "AZURE_B2C_ENABLE_PASSWORD_RESET": "false",
        "AZURE_B2C_ENABLE_USER_CREATE": "false",
        "AZURE_B2C_ENABLE_USER_UPDATE": "false",
        "AZURE_B2C_ENABLE_USER_DELETE": "false",
        "AZURE_B2C_MAX_RESULTS": "100"
      }
    }
  }
}
```

### Alternative: with local credentials

```json
{
  "mcpServers": {
    "azure-b2c": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/azure-b2c", "mcp-azure-b2c"],
      "env": {
        "AZURE_B2C_TENANT_ID": "contoso.onmicrosoft.com",
        "AZURE_B2C_CLIENT_ID": "12345678-1234-1234-1234-123456789012",
        "AZURE_B2C_CLIENT_SECRET": "your-client-secret",
        "AZURE_B2C_ENABLE_PASSWORD_RESET": "false",
        "AZURE_B2C_ENABLE_USER_CREATE": "false",
        "AZURE_B2C_ENABLE_USER_UPDATE": "false",
        "AZURE_B2C_ENABLE_USER_DELETE": "false",
        "AZURE_B2C_MAX_RESULTS": "100"
      }
    }
  }
}
```

**App registration requires:**
- `User.ReadWrite.All` (or `User.Read.All` for read-only)
- `Directory.ReadWrite.All` for group operations
- **User Administrator** directory role for password reset operations

## Prompts

| Prompt | Description |
|--------|-------------|
| `b2c-user-overview` | Fetches a user's profile and group memberships in one call, formatted as structured markdown |
| `b2c-tenant-summary` | Returns user and group counts, broken down by enabled/disabled and local/federated account types |

## Notable Behavior

- All write operations are **disabled by default**. Each category (password, create, update, delete) has its own flag — enable only what you need.
- Password operations (`b2c-reset-user-password`, `b2c-force-pwd-change`) only work for **local accounts** (email/password sign-in). They fail silently for social or federated accounts.
- `b2c-delete-user` requires both `AZURE_B2C_ENABLE_USER_DELETE=true` and `confirmDeletion: true` in the tool call. Deletion is irreversible.
- `b2c-list-users` and `b2c-get-user` accept `includeAllFields=true` to return all Graph API fields, including `extension_*` custom attributes (e.g., `CrmContactId`, `MemberId`).
