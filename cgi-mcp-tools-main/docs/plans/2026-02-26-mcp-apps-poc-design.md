# MCP Apps PoC — Azure DevOps Work Items

**Date:** 2026-02-26
**Branch:** `feature/mcp-apps-poc` (off `main`)
**Package:** `packages/azure-devops`

---

## Goal

Add MCP Apps support to three Azure DevOps work item tools as a proof of concept. Validate that interactive UIs render inline in Claude Desktop (confirmed support) and the Claude Code VS Code extension (unconfirmed). Zero impact on existing functionality.

## Scope

### Tools getting UI

| Tool | View | structuredContent type |
|------|------|----------------------|
| `get-work-item` | Card view | `work-item-detail` |
| `query-work-items` | Table + pie chart | `work-item-list` |
| `run-saved-query` | Table + pie chart | `work-item-list` |

All three tools share a single `ui://ado/work-items` resource.

### What the view does

- **Single item** → rich card with status badge, field grid, description
- **Item collection** → sortable table + SVG status donut chart with legend
- **Drill-down** → clicking a table row calls `get-work-item` via `app.callServerTool()`, switches to card view
- **Back navigation** → "Back to list" button returns from card to table+chart

### What we're NOT doing

- No unit tests for UI (throwaway PoC)
- No CLI changes
- No other package changes
- No documentation updates beyond this design doc
- No npm publish

---

## Architecture

### Approach

Minimal inline — add MCP Apps directly to the existing `azure-devops` package. Vanilla TypeScript, no framework, no external chart library. Single self-contained HTML file bundled by Vite.

### File layout

```
packages/azure-devops/
  src/
    tools/work-item-tools.ts     # MODIFIED — registerAppTool for 3 tools
    ui/
      work-items-app.html        # Vite entry point
      src/
        main.ts                  # App class init, event handlers, routing
        views/
          card-view.ts           # Single work item → rich card
          list-view.ts           # Multiple work items → table + pie chart
        chart.ts                 # SVG donut chart (no external deps)
        theme.ts                 # Host theme CSS variable application
    index.ts                     # MODIFIED — register ui:// resource
  ui-vite.config.ts              # Vite config for UI bundle
  build/
    ui/
      work-items-app.html        # Bundled output (generated)
```

### Build flow

1. `tsc` compiles server code → `build/` (existing)
2. `vite build --config ui-vite.config.ts` bundles UI → `build/ui/work-items-app.html` (new)
3. Package build script: `"build": "tsc && vite build --config ui-vite.config.ts"`

---

## Server-Side Changes

### New dependency

`@modelcontextprotocol/ext-apps` — provides `registerAppTool`, `registerAppResource`, `RESOURCE_MIME_TYPE` from the `/server` subpath.

### UI resource registration (in index.ts)

```typescript
import { registerAppResource, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";

function registerUiResources(server: McpServer): void {
  const resourceUri = "ui://ado/work-items";
  const htmlPath = path.join(import.meta.dirname, "ui", "work-items-app.html");

  registerAppResource(
    server,
    resourceUri,
    resourceUri,
    { mimeType: RESOURCE_MIME_TYPE },
    async () => ({
      contents: [
        { uri: resourceUri, mimeType: RESOURCE_MIME_TYPE, text: await fs.readFile(htmlPath, "utf-8") },
      ],
    }),
  );
}
```

### Tool modifications (in work-item-tools.ts)

Three tools switch from `server.tool()` to `registerAppTool()`. Handler logic is unchanged. UI metadata and structuredContent are added:

```typescript
// Tool registration:
registerAppTool(server, "query-work-items", {
  title: "Query Work Items",
  description: "...",
  inputSchema: schema,
  _meta: { ui: { resourceUri: "ui://ado/work-items" } },
}, handler);

// Return value adds structuredContent:
return {
  content: [{ type: "text", text: `Found ${items.length} work items:\n\n${JSON.stringify(items, null, 2)}` }],
  structuredContent: { type: "work-item-list", items },
};
```

For `get-work-item`:
```typescript
structuredContent: { type: "work-item-detail", item },
```

### Progressive enhancement

Terminal clients (Claude Code CLI) see no change — they ignore `_meta.ui` and `structuredContent`. The text response works exactly as before.

---

## View Design

### Routing

The view inspects `structuredContent.type` to decide what to render:
- `work-item-detail` → card view
- `work-item-list` → list view (table + chart)

### Card view

- Header: work item type + ID + title
- Status badge colored by state
- Fields grid: assigned to, iteration path, area path, story points, priority, tags
- Description rendered as HTML

### List view

- SVG donut chart (~200px) showing status distribution with legend
- Sortable table: ID, Type, Title, State, Assigned To, Story Points, Priority
- Clickable rows → drill-down via `app.callServerTool({ name: "get-work-item", ... })`
- "Back to list" button on card view

### State colors

| State | Color | Hex |
|-------|-------|-----|
| New | Blue | `#007acc` |
| Active | Green | `#2ea043` |
| Resolved | Amber | `#d29922` |
| Closed | Grey | `#8b949e` |
| Removed | Red | `#f85149` |

### Theming

Uses host CSS custom properties with fallbacks:
```css
body {
  font-family: var(--font-family-sans, system-ui);
  background: var(--color-background-primary, #ffffff);
  color: var(--color-text-primary, #1a1a1a);
}
```

Plus `applyDocumentTheme()` / `applyHostStyleVariables()` from the SDK via `onhostcontextchanged`.

---

## Dependencies

### Runtime (added to package.json dependencies)

| Package | Purpose |
|---------|---------|
| `@modelcontextprotocol/ext-apps` | `registerAppTool`, `registerAppResource`, `RESOURCE_MIME_TYPE` |

### Dev (added to package.json devDependencies)

| Package | Purpose |
|---------|---------|
| `vite` | Bundle UI into single HTML file |
| `vite-plugin-singlefile` | Inline all assets into one HTML |

---

## Testing

### Local testing workflow

1. Build: `npm run build --workspace=packages/azure-devops`
2. Configure Claude Desktop `claude_desktop_config.json`:
   ```json
   {
     "mcpServers": {
       "ado-apps-poc": {
         "command": "node",
         "args": ["/path/to/packages/azure-devops/build/index.js"],
         "env": {
           "AZUREDEVOPS_ORGANIZATION": "your-org",
           "AZUREDEVOPS_PAT": "your-pat",
           "AZUREDEVOPS_PROJECTS": "your-project"
         }
       }
     }
   }
   ```
3. Restart Claude Desktop
4. Ask: "Query work items in [project] where state is Active"
5. Verify: interactive table + pie chart renders inline
6. Click a row → verify card view renders
7. Click "Back to list" → verify return to table

### Claude Code VS Code extension test

Same MCP server config in extension settings. Document whether iframe renders or not.

### Success criteria

- [ ] `query-work-items` renders table + status pie chart in Claude Desktop
- [ ] `run-saved-query` renders same view
- [ ] `get-work-item` renders card view
- [ ] Clicking a table row drills down to card view
- [ ] Terminal clients still get text responses (no regression)
- [ ] Documented whether Claude Code VS Code extension renders MCP Apps

---

## Risk mitigation

- **Feature branch** (`feature/mcp-apps-poc` off `main`) — zero risk to release/28 or production
- **Progressive enhancement** — non-UI hosts see no change
- **No npm publish** — local testing only
- **Existing tool behavior unchanged** — text responses remain identical
