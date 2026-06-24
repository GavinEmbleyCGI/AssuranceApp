# Figma

<!-- Agent: For complete tool reference, parameters, examples, troubleshooting,
     and implementation details, see docs/technical/FIGMA_TECHNICAL.md -->

**Package:** `@mcp-consultant-tools/figma`

MCP server that extracts design data from Figma files and FigJam boards, transforming complex Figma API responses into simplified, AI-friendly JSON format.

## Configuration

### Recommended: with 1Password

Credentials are resolved at runtime via biometric authentication — no secrets stored in config files. Requires the [1Password desktop app](https://1password.com/downloads) with CLI integration enabled (Settings > Developer > "Integrate with 1Password CLI"). See [1Password Secret Resolution](1PASSWORD_SECRET_RESOLUTION.md) for full setup guide.

```json
{
  "mcpServers": {
    "figma": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/figma@beta", "mcp-figma"],
      "env": {
        "FIGMA_API_KEY": "op://Work/Figma-API-Key/credential",
        "FIGMA_USE_OAUTH": "false",
        "MCP_CONTEXT_SAFE_RESPONSE": "true",
        "MCP_RESPONSE_SIZE_THRESHOLD": "1000"
      }
    }
  }
}
```

### Alternative: with local credentials

```json
{
  "mcpServers": {
    "figma": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/figma", "mcp-figma"],
      "env": {
        // Required (choose ONE)
        "FIGMA_API_KEY": "your-personal-access-token",
        // "FIGMA_OAUTH_TOKEN": "your-oauth-token",
        // Optional (defaults shown)
        "FIGMA_USE_OAUTH": "false",
        // Context window management (recommended for Figma - responses are 20-200KB)
        "MCP_CONTEXT_SAFE_RESPONSE": "true",
        "MCP_RESPONSE_SIZE_THRESHOLD": "1000"
      }
    }
  }
}
```

## Notable Behavior

- **Context-safe responses:** When `MCP_CONTEXT_SAFE_RESPONSE=true`, large responses (over the threshold in bytes) are saved to `.context/.mcp-figma-cache/` and a summary with the file path is returned instead. Each tool also accepts `returnFullResponse: true` to force full inline data.
- **Optimization defaults:** `get-figma-data` applies several optimizations by default (style stripping, table conversion, connector simplification, component simplification). These can be individually disabled per call.
- **FigJam sticky color categorization:** `get-figma-semantic` classifies sticky notes by HSL hue into fixed categories (blocker, tbd, assurance-investigation, done, info, note). Use `stickyColorOverrides` to remap specific hex colors to different categories.
- **ADO story extraction:** `extract-ado-stories` filters out placeholder components (those with "ADO xxxxx" in the name) by default. Set `includePlaceholders: true` to include them.
