# Microsoft Teams

<!-- Agent: For complete tool reference, parameters, examples, troubleshooting,
     and implementation details, see docs/technical/TEAMS_TECHNICAL.md -->

**Package:** `@mcp-consultant-tools/teams`

Send messages and Adaptive Cards to Microsoft Teams channels via the Microsoft Graph API. Supports both interactive (device-code) and automated (client-credentials) authentication.

## Configuration

### Recommended: with 1Password

Credentials are resolved at runtime via biometric authentication — no secrets stored in config files. Requires the [1Password desktop app](https://1password.com/downloads) with CLI integration enabled (Settings > Developer > "Integrate with 1Password CLI"). See [1Password Secret Resolution](1PASSWORD_SECRET_RESOLUTION.md) for full setup guide.

```json
{
  "mcpServers": {
    "teams": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/teams@beta", "mcp-teams"],
      "env": {
        "TEAMS_TENANT_ID": "op://Work/Teams-App-Registration/tenantid",
        "TEAMS_CLIENT_ID": "op://Work/Teams-App-Registration/username",
        "TEAMS_AUTH_MODE": "device-code",
        "TEAMS_CLIENT_SECRET": "op://Work/Teams-App-Registration/password",
        "TEAMS_DEFAULT_TEAM_ID": "",
        "TEAMS_DEFAULT_CHANNEL_ID": ""
      }
    }
  }
}
```

### Alternative: with local credentials

```json
{
  "mcpServers": {
    "teams": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/teams", "mcp-teams"],
      "env": {
        "TEAMS_TENANT_ID": "your-azure-tenant-id",
        "TEAMS_CLIENT_ID": "your-app-client-id",
        "TEAMS_AUTH_MODE": "device-code",
        "TEAMS_CLIENT_SECRET": "",
        "TEAMS_DEFAULT_TEAM_ID": "",
        "TEAMS_DEFAULT_CHANNEL_ID": ""
      }
    }
  }
}
```

**For automation (client-credentials mode):**

```json
{
  "mcpServers": {
    "teams": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/teams", "mcp-teams"],
      "env": {
        "TEAMS_AUTH_MODE": "client-credentials",
        "TEAMS_TENANT_ID": "your-azure-tenant-id",
        "TEAMS_CLIENT_ID": "your-app-client-id",
        "TEAMS_CLIENT_SECRET": "your-client-secret",
        "TEAMS_DEFAULT_TEAM_ID": "optional-default-team-guid",
        "TEAMS_DEFAULT_CHANNEL_ID": "optional-default-channel-guid"
      }
    }
  }
}
```

## Notable Behavior

- **`TEAMS_CLIENT_ID` is always required** — both device-code and client-credentials modes require your own Azure AD app registration.
- **Device-code flow:** Call the `authenticate` tool first to get a URL and one-time code, complete sign-in in a browser. The token is cached at `~/.mcp-consultant-tools/teams-auth.json` for reuse across sessions.
- **Default team/channel:** Set `TEAMS_DEFAULT_TEAM_ID` and `TEAMS_DEFAULT_CHANNEL_ID` to avoid passing IDs on every tool call.
- **Adaptive Card templates:** `send-adaptive-card` supports three built-in templates (`release-announcement`, `beta-release`, `hotfix`) designed for release workflow announcements.
