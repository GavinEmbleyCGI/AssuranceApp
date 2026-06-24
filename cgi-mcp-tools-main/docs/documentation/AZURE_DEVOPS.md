# Azure DevOps

<!-- Agent: For complete tool reference, parameters, examples, troubleshooting,
     and implementation details, see docs/technical/AZURE_DEVOPS_TECHNICAL.md -->

**Package:** `@mcp-consultant-tools/azure-devops`

MCP server for Azure DevOps providing wiki access, work item management, pull requests, build troubleshooting, local file sync, and checklist management. Read-only by default; write operations require explicit feature flags.

> **Admin Tools:** For pipelines, service connections, agent pools, and environments, see `@mcp-consultant-tools/azure-devops-admin`.

## Configuration

### Recommended: with 1Password

Credentials are resolved at runtime via biometric authentication — no secrets stored in config files. Requires the [1Password desktop app](https://1password.com/downloads) with CLI integration enabled (Settings > Developer > "Integrate with 1Password CLI"). See [1Password Secret Resolution](1PASSWORD_SECRET_RESOLUTION.md) for full setup guide.

```json
{
  "mcpServers": {
    "azure-devops": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/azure-devops@beta", "mcp-ado"],
      "env": {
        "AZUREDEVOPS_ORGANIZATION": "your-org",
        "AZUREDEVOPS_PROJECTS": "Project1,Project2",
        "AZUREDEVOPS_PAT": "op://Work/AzureDevOps-PAT/password",
        "AZUREDEVOPS_TENANT_ID": "",
        "AZUREDEVOPS_CLIENT_ID": "",
        "AZUREDEVOPS_CLIENT_SECRET": "",
        "AZUREDEVOPS_API_VERSION": "7.1",
        "AZUREDEVOPS_ENABLE_WORK_ITEM_WRITE": "false",
        "AZUREDEVOPS_ENABLE_WORK_ITEM_DELETE": "false",
        "AZUREDEVOPS_ENABLE_WIKI_WRITE": "false",
        "AZUREDEVOPS_ENABLE_WIKI_DELETE": "false",
        "AZUREDEVOPS_ENABLE_PR_WRITE": "false",
        "AZUREDEVOPS_COMMENT_FORMAT": "markdown",
        "AZUREDEVOPS_SYNC_FOLDER": "docs/user-stories",
        "AZUREDEVOPS_SYNC_AUTO_COMMIT": "false"
      }
    }
  }
}
```

### Alternative: with local credentials

```json
{
  "mcpServers": {
    "azure-devops": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/azure-devops", "mcp-ado"],
      "env": {
        "AZUREDEVOPS_ORGANIZATION": "your-org",
        "AZUREDEVOPS_PROJECTS": "Project1,Project2",
        "_auth_note": "Authentication: use AZUREDEVOPS_PAT (simple) or TENANT_ID + CLIENT_ID + CLIENT_SECRET (Entra ID app registration)",
        "AZUREDEVOPS_PAT": "your-personal-access-token",
        "AZUREDEVOPS_TENANT_ID": "",
        "AZUREDEVOPS_CLIENT_ID": "",
        "AZUREDEVOPS_CLIENT_SECRET": "",
        "AZUREDEVOPS_API_VERSION": "7.1",
        "AZUREDEVOPS_ENABLE_WORK_ITEM_WRITE": "false",
        "AZUREDEVOPS_ENABLE_WORK_ITEM_DELETE": "false",
        "AZUREDEVOPS_ENABLE_WIKI_WRITE": "false",
        "AZUREDEVOPS_ENABLE_WIKI_DELETE": "false",
        "AZUREDEVOPS_ENABLE_PR_WRITE": "false",
        "AZUREDEVOPS_COMMENT_FORMAT": "markdown",
        "AZUREDEVOPS_SYNC_FOLDER": "docs/user-stories",
        "AZUREDEVOPS_SYNC_AUTO_COMMIT": "false"
      }
    }
  }
}
```

### Agent Prompt: Set Up Azure DevOps MCP Server with 1Password

Copy and paste this prompt to have an agent configure the full Azure DevOps MCP server with 1Password secret resolution:

```
Configure the Azure DevOps MCP server in my .mcp.json file (create the file if it doesn't exist).

Package: @mcp-consultant-tools/azure-devops@beta
Binary: mcp-ado

Reference documentation for all env vars and defaults:
https://github.com/klemensms/mcp-consultant-tools/blob/main/docs/documentation/AZURE_DEVOPS.md

Use 1Password for the PAT instead of hardcoding it.
1Password item name for my PAT: {REPLACE WITH YOUR 1PASSWORD ITEM NAME}
1Password vault (optional — only needed if item name is not unique): {VAULT NAME OR DELETE THIS LINE}

Steps:
1. Look up the item in 1Password to find the vault and field name:
   op item get "{ITEM_NAME}" --format json
   (If multiple items match, use --vault to disambiguate)
2. Build the op:// reference for AZUREDEVOPS_PAT using: op://vault/item/field
3. Fetch the reference documentation above to get all available env vars
4. Configure .mcp.json with:
   - Organization: {REPLACE WITH YOUR ORG}
   - Projects: {REPLACE WITH YOUR PROJECTS, or * for all}
   - All env vars from the documentation, using sensible defaults
   - op:// reference for the PAT
5. Show me the final configuration for review before saving
```

## Prompts

| Prompt | Description |
|--------|-------------|
| `wiki-search-results` | Search wiki pages and get formatted results with content snippets |
| `wiki-page-content` | Get a formatted wiki page with navigation context |
| `work-item-summary` | Get a comprehensive summary of a work item including comments |
| `work-items-query-report` | Execute a WIQL query and get results grouped by state/type |

## Notable Behavior

- **Authentication modes:** Two options are supported. PAT: set `AZUREDEVOPS_PAT`. Entra ID: set `AZUREDEVOPS_TENANT_ID`, `AZUREDEVOPS_CLIENT_ID`, and `AZUREDEVOPS_CLIENT_SECRET` together. Entra ID takes priority if both are configured. Setting only 1 or 2 of the 3 Entra ID variables throws a clear configuration error.
- **Write flag scope:** Each domain has its own flag (`AZUREDEVOPS_ENABLE_WORK_ITEM_WRITE`, `AZUREDEVOPS_ENABLE_WIKI_WRITE`, `AZUREDEVOPS_ENABLE_PR_WRITE`). Enable only what you need.
- **Comment format:** `AZUREDEVOPS_COMMENT_FORMAT=html` auto-converts markdown to HTML for legacy organizations that do not support the markdown preview.
- **Local file sync:** The sync tools (`sync-work-item-to-file`, `sync-work-item-from-file`, etc.) write to `AZUREDEVOPS_SYNC_FOLDER` (default: `docs/user-stories`). This achieves 10-50x token reduction compared to API calls for editing workflows.
- **Checklist extension:** Checklist tools require the `mohitbagra/workitem-checklist` Azure DevOps extension to be installed in the organization.
