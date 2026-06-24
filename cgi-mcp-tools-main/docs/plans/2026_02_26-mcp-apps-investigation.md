# MCP Apps — Investigation & Implementation Brief

**Date:** 2026-02-26
**Author:** Klemens Stelk (via Claude Code research session)
**Purpose:** Provide full context for an agent to extend one of our existing MCP server packages with MCP Apps support as a proof-of-concept.

---

## Table of Contents

1. [What Are MCP Apps?](#1-what-are-mcp-apps)
2. [How They Work (Architecture)](#2-how-they-work-architecture)
3. [Why Not Just Build a Web App?](#3-why-not-just-build-a-web-app)
4. [When to Use MCP Apps](#4-when-to-use-mcp-apps)
5. [Security Model](#5-security-model)
6. [Client Support Matrix](#6-client-support-matrix)
7. [SDK & Tooling](#7-sdk--tooling)
8. [Framework Support](#8-framework-support)
9. [Examples & Reference Implementations](#9-examples--reference-implementations)
10. [Our Existing MCP Servers](#10-our-existing-mcp-servers)
11. [Implementation Plan — Proof of Concept](#11-implementation-plan--proof-of-concept)
12. [Candidate Scenarios for NEU](#12-candidate-scenarios-for-neu)
13. [Open Questions](#13-open-questions)
14. [Resources & Links](#14-resources--links)

---

## 1. What Are MCP Apps?

MCP Apps are an **extension to the Model Context Protocol** that enables MCP servers to deliver **interactive HTML user interfaces** that render directly inside AI chat conversations (Claude, ChatGPT, VS Code Copilot, etc.).

Instead of tools returning only text/structured data, they can now return full interactive UIs — forms, dashboards, charts, document viewers, configuration wizards — that appear **inline in the conversation** as sandboxed iframes.

**This is NOT just a prettier chat UI.** It fundamentally changes the interaction model:

- **Before:** "Show me membership actions for contact X" → text table → "Filter by Q4" → another prompt → "Drill into details" → yet another round trip
- **After:** Tool returns an interactive data grid. User clicks, filters, drills down — all without additional prompts.

**Key dates:**
- November 2025: MCP Apps proposed (SEP-1865) by MCP Core Maintainers at OpenAI and Anthropic
- January 26, 2026: MCP Apps Extension v1 shipped (specification version `2026-01-26`)
- February 2026: Supported across Claude, Claude Desktop, VS Code (Copilot), Goose, Postman, MCPJam

---

## 2. How They Work (Architecture)

### Three Entities

1. **MCP Server** — Standard MCP server, now also declares `ui://` resources alongside tools
2. **Host** — The chat client (Claude.ai, Claude Desktop, VS Code Copilot) that connects to servers and embeds Views in iframes
3. **View** — Sandboxed iframe running the HTML/JS app, acting as an MCP client

### Communication Flow

```
Server ↔ Host (MCP Protocol over stdio/HTTP) ↔ View (JSON-RPC over postMessage)
```

### Lifecycle

```
User asks question
  → LLM decides to call a tool
  → Tool description includes _meta.ui.resourceUri pointing to a ui:// resource
  → Host can preload the UI resource before the tool even returns
  → Host fetches the HTML resource from the server
  → Host renders it in a sandboxed iframe
  → Host pushes tool arguments and results to the View
  → User interacts with the View directly
  → View can call other tools on the server through the Host
  → View can update the model's context based on user interactions
```

### Sequence Diagram

```
User → Agent: "show me analytics"
Agent → Server: tools/call
Server → Agent: tool input/result
Agent → App (iframe): tool result pushed to app
User → App: user interacts (clicks, filters, etc.)
App → Agent: tools/call request
Agent → Server: tools/call (forwarded)
Server → Agent: fresh data
Agent → App: fresh data pushed
App → Agent: context update (optional)
```

### Tool Declaration with UI Metadata

Tools declare their UI resource in the tool description's `_meta` field:

```json
{
  "name": "show_analytics",
  "description": "Show interactive analytics dashboard",
  "_meta": {
    "ui": {
      "resourceUri": "ui://analytics/dashboard",
      "csp": ["https://cdn.example.com"],
      "permissions": ["clipboard-write"]
    }
  }
}
```

### UI Resources

UI resources are HTML templates declared upfront using the `ui://` scheme. They are fetched by the host and contain bundled HTML/JavaScript/CSS. Apps can also load external scripts from origins specified in `_meta.ui.csp`.

### Bidirectional Communication (View ↔ Host)

Views use JSON-RPC over `postMessage` to:

| Method | Direction | Purpose |
|--------|-----------|---------|
| `tools/call` | View → Host → Server | Call server tools from the UI |
| `resources/read` | View → Host → Server | Read server resources |
| `ui/message` | View → Host | Send messages to the conversation |
| `ui/update-model-context` | View → Host | Update the LLM's context |
| `ui/open-link` | View → Host | Request opening a URL |
| `ui/initialize` | View → Host | Initialize the view and receive host context |

### Tool Visibility

Tools support visibility modes:

- `["model", "app"]` — Default, callable by both the LLM and the UI
- `["app"]` — UI-only tools (pagination, refresh buttons, form submissions)
- `["model"]` — LLM-only tools (not exposed to the UI)

App-only tools are powerful for handling UI interactions that shouldn't trigger LLM inference — e.g., a "next page" button that just fetches more data.

### Progressive Enhancement

**Critical design principle:** UI is a progressive enhancement, not a requirement.

If the host doesn't support MCP Apps (e.g., Claude Code in the terminal), the tool still returns its normal text/structured data response. Nothing breaks. The server checks host capabilities before registering UI-enabled tools.

This means:
- **Terminal users** get the same text responses as today
- **GUI users** get the interactive UI upgrade
- **One server, all clients**

---

## 3. Why Not Just Build a Web App?

| Aspect | Regular Web App | MCP App |
|--------|----------------|---------|
| **Context** | Separate tab, user loses conversation thread | Lives inside the conversation |
| **Data flow** | Needs own API, auth, state management | Uses existing MCP tools bidirectionally |
| **Integration** | Must build every integration itself | Delegates to host's connected tools/capabilities |
| **Security** | Full browser access | Sandboxed iframe, auditable JSON-RPC |
| **Cross-platform** | Build for each client | Write once, works in Claude/ChatGPT/VS Code/etc. |
| **Auth** | Needs own auth system | Inherits host's MCP server connections |

---

## 4. When to Use MCP Apps

**Good fit:**
- **Exploring complex data** — Interactive charts, maps, grids with drill-down
- **Configuration with many options** — Forms with validation, dependent fields, defaults (instead of 20 back-and-forth prompts)
- **Rich media viewing** — PDF viewer, 3D models, image previews inline
- **Real-time monitoring** — Live dashboards that auto-update
- **Multi-step workflows** — Approval flows, triage queues with navigation and action buttons

**Not needed when:**
- Simple text responses suffice
- No interactive element required
- A link to an existing web app is good enough

---

## 5. Security Model

MCP Apps run in a **sandboxed iframe** controlled by the host:

- Cannot access the parent window's DOM
- Cannot read host cookies or local storage
- Cannot navigate the parent page
- Cannot execute scripts in the parent context
- All communication goes through `postMessage` (loggable JSON-RPC)

Additional security layers:
- Servers declare required network domains via CSP metadata
- If no domains declared, **no external connections allowed** (restrictive by default)
- Hosts can require explicit user approval for tool calls initiated by the UI
- Hosts can review HTML templates before rendering

---

## 6. Client Support Matrix

| Client | MCP Apps Support | Notes |
|--------|-----------------|-------|
| **Claude.ai** (web) | Yes | Full support, iframes render inline |
| **Claude Desktop** | Yes | Electron app, full support |
| **VS Code GitHub Copilot** (Insiders) | Yes | Registers an "MCP Apps" view panel |
| **ChatGPT** (via OpenAI Apps SDK) | Yes | Uses MCP Apps as backbone |
| **Goose** | Yes | |
| **Postman** | Yes | |
| **MCPJam** | Yes | |
| **Claude Code (terminal)** | **No** | Text-only, falls back to text responses |
| **Claude Code VS Code extension** | **Unconfirmed** | See notes below |

### Claude Code VS Code Extension — Important Note

The Claude Code VS Code extension is a **webview panel** (it already renders rich diffs, plan reviews, etc.), so there is no technical barrier to rendering iframes. However:

- The official MCP Apps client list does NOT explicitly include the Claude Code VS Code extension
- The Claude Code extension documentation makes no mention of MCP Apps rendering
- The VS Code support mentioned in MCP Apps docs refers to **GitHub Copilot Chat** in VS Code Insiders

**Recommendation:** Test this as part of the PoC. If the Claude Code extension panel doesn't render MCP Apps, fall back to Claude Desktop or Claude.ai for the demo.

---

## 7. SDK & Tooling

### NPM Package

```bash
npm install @modelcontextprotocol/ext-apps
```

Current version: v1.1.2

### Key SDK Components

| Component | Purpose |
|-----------|---------|
| `App` class | Convenience wrapper for UI-to-host communication in the View |
| `AppBridge` | Host-side module for rendering apps in sandboxed iframes, message passing, tool call proxying |
| `@mcp-ui/client` | React components for rendering MCP Apps views (for building hosts) |

The `App` class is a convenience wrapper, not a requirement. You can implement the `postMessage` protocol directly.

### Claude Code Plugin (for guided development)

```bash
# Install the MCP Apps skills plugin in Claude Code
/plugin marketplace add modelcontextprotocol/ext-apps
/plugin install mcp-apps@modelcontextprotocol-ext-apps
```

This provides agent-assisted development when building MCP Apps — ask "Create an MCP App" or "Add a UI to my MCP tool".

### Host-Side Integration

For building hosts that support MCP Apps:

1. **React framework:** `@mcp-ui/client` package provides ready-made components
2. **Manual:** Use the `AppBridge` module from the SDK for iframe rendering, message passing, and security

---

## 8. Framework Support

MCP Apps use standard web primitives. You can use **any frontend framework or none at all**:

| Framework | Example Template |
|-----------|-----------------|
| React | `examples/basic-server-react` |
| Vue | `examples/basic-server-vue` |
| Svelte | `examples/basic-server-svelte` |
| Preact | `examples/basic-server-preact` |
| Solid | `examples/basic-server-solid` |
| Vanilla JS | `examples/basic-server-vanillajs` |

The transport is `postMessage` instead of stdio or HTTP. Since it's all standard web primitives, framework choice is entirely up to the developer.

---

## 9. Examples & Reference Implementations

The `ext-apps` repository includes ready-to-run examples:

### 3D & Visualization
- `map-server` — CesiumJS globe
- `threejs-server` — Three.js scenes
- `shadertoy-server` — Shader effects

### Data Exploration
- `cohort-heatmap-server` — Cohort analysis heatmaps
- `customer-segmentation-server` — Customer segmentation
- `wiki-explorer-server` — Wikipedia exploration

### Business Applications
- `scenario-modeler-server` — Financial scenario modeling
- `budget-allocator-server` — Budget allocation tool

### Media
- `pdf-server` — PDF document viewer
- `video-resource-server` — Video player
- `sheet-music-server` — Music notation
- `say-server` — Text-to-speech

### Utilities
- `qr-server` — QR code generator
- `system-monitor-server` — Real-time system dashboard
- `transcript-server` — Speech-to-text

### Launch Partners (day one)
Amplitude, Asana, Box, Canva, Clay, Figma, Hex, monday.com, Slack, Salesforce

---

## 10. Our Existing MCP Servers

These are the MCP servers we currently have configured (from `.mcp.json`):

| Server | Package | Purpose |
|--------|---------|---------|
| `NEU-ADO-beta` | `@mcp-consultant-tools/mcp-ado` | Azure DevOps work items and wikis |
| `NEU-dev-pp-readonly-beta` | `@mcp-consultant-tools/mcp-pp` | Dataverse metadata, entities, flows, plugins (read-only) |
| `NEU-dev-pp-data-beta` | `@mcp-consultant-tools/mcp-pp-data` | Dataverse CRUD operations |
| `NEU-dev-pp-customization-beta` | `@mcp-consultant-tools/mcp-pp-custom` | Dataverse schema changes |
| `ASSURANCE-figma` | `@mcp-consultant-tools/mcp-figma` | Figma/FigJam design files |
| `ASSURANCE-ADO-admin-beta` | `@mcp-consultant-tools/mcp-ado-admin` | ADO pipelines and admin |

All packages are under the `@mcp-consultant-tools` scope.

**The PoC should extend one of these packages** to add `ui://` resource declarations to selected tools, and bundle the corresponding HTML/JS views.

---

## 11. Implementation Plan — Proof of Concept

### Goal

Pick ONE existing MCP server package, add MCP Apps support to one or two tools, and verify it renders in:
1. Claude Code VS Code extension (test first — may or may not work)
2. Claude Desktop (confirmed supported)
3. Claude.ai (confirmed supported)

### Recommended Package for PoC

**`@mcp-consultant-tools/mcp-pp-data`** (Dataverse data operations) — because:
- `query-records` returns tabular data that benefits most from an interactive grid
- `get-record` returns a single record that could render as a card/form view
- The data is already structured (JSON), making it straightforward to render

### Alternative: `@mcp-consultant-tools/mcp-ado`

- `query-work-items` returns work item lists → interactive board/table
- `get-work-item` returns a single item → rich card view with comments

### Steps

1. **Install the SDK:**
   ```bash
   npm install @modelcontextprotocol/ext-apps
   ```

2. **Add a `ui://` resource** to the server that returns an HTML page (start with vanilla JS for simplicity)

3. **Update one tool's metadata** to include `_meta.ui.resourceUri`:
   ```json
   {
     "_meta": {
       "ui": {
         "resourceUri": "ui://dataverse/record-grid"
       }
     }
   }
   ```

4. **Build the View** — An HTML page that:
   - Receives tool result data via `postMessage`
   - Renders it as an interactive table/grid
   - Supports sorting, filtering, clicking into records
   - Calls `tools/call` back to the server for drill-down (e.g., `get-record` on row click)

5. **Test across clients:**
   - Claude Code VS Code extension → does it render?
   - Claude Desktop → should work
   - Claude.ai → should work

6. **Ensure progressive enhancement:** Terminal/text-only clients must still get the existing text response

### Minimal View Template (Vanilla JS)

```html
<!DOCTYPE html>
<html>
<head>
  <style>
    /* Host provides CSS custom properties for theming */
    body {
      font-family: var(--mcp-font-family, system-ui);
      background: var(--mcp-bg, #fff);
      color: var(--mcp-fg, #000);
    }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: 8px; border: 1px solid #ddd; text-align: left; }
    th { cursor: pointer; }
    tr:hover { background: var(--mcp-hover, #f5f5f5); }
  </style>
</head>
<body>
  <div id="app">Loading...</div>
  <script type="module">
    import { App } from '@modelcontextprotocol/ext-apps';

    const app = new App();

    // Receive tool result data from the host
    app.onToolResult((result) => {
      renderTable(result.data);
    });

    // Initialize
    await app.initialize();

    function renderTable(data) {
      // Build interactive table from structured data
      // ...
    }

    // Example: call another tool when user clicks a row
    async function onRowClick(recordId) {
      const detail = await app.callTool('get-record', {
        entity: 'contact',
        recordId: recordId
      });
      renderDetail(detail);
    }
  </script>
</body>
</html>
```

> **Note:** This is a conceptual template. Refer to the working examples in the ext-apps repo for the actual API surface and patterns.

---

## 12. Candidate Scenarios for NEU

Once the PoC works, these are high-value scenarios to build:

### Tier 1 — Quick wins
| Scenario | Server | Tool | UI |
|----------|--------|------|----|
| Dataverse Record Grid | pp-data | `query-records` | Sortable/filterable table with drill-down |
| Work Item Dashboard | ADO | `query-work-items` | Kanban-style board or rich table |
| Entity Relationship Diagram | pp-readonly | `generate-dbml-schema` | Interactive ERD visualization |

### Tier 2 — Higher value, more effort
| Scenario | Server | Tool | UI |
|----------|--------|------|----|
| SCC Sync Configuration | (new) | config tools | Form wizard for sc-configuration.json |
| Membership Action Flow | pp-data | multiple | Visual flow diagram of action lifecycle |
| ADO Sprint Board | ADO | multiple | Full interactive sprint board |
| Release Notes Viewer | (new) | git tools | Rich diff viewer with categorized changes |

### Tier 3 — Productized offerings
| Scenario | Value |
|----------|-------|
| **Dynamics 365 Data Explorer Connector** | Generic CRM data exploration for any D365 customer |
| **Membership Dashboard Connector** | SmartMembership-specific analytics |
| Submit to Claude Connectors Directory | Public listing for Smartimpact |

---

## 13. Open Questions

1. **Claude Code VS Code extension support** — Does it render MCP Apps today? Must test.
2. **Bundling strategy** — Should the HTML/JS be inline in the server, or served from a separate build step?
3. **Which package first?** — Recommendation is `mcp-pp-data`, but `mcp-ado` might be more immediately useful.
4. **Framework choice** — Vanilla JS is simplest for PoC, but React/Vue may be better for production.
5. **CSP requirements** — Do we need external CDN access, or can everything be self-contained?
6. **Structured content** — The spec mentions `structuredContent` in tool results for efficient data transfer to Views. Need to understand the exact format.
7. **Host context** — The View receives theme (light/dark), locale, timezone, display mode. How well do different hosts populate this?

---

## 14. Resources & Links

### Specification & Documentation
- [MCP Apps Specification](https://modelcontextprotocol.io/docs/extensions/apps) — Official spec on modelcontextprotocol.io
- [MCP Apps SDK API Docs](https://apps.extensions.modelcontextprotocol.io/api/) — Full API reference
- [MCP Apps SDK Overview](https://apps.extensions.modelcontextprotocol.io/api/documents/Overview.html) — Architecture overview
- [MCP Apps Quickstart](https://apps.extensions.modelcontextprotocol.io/api/documents/Quickstart.html) — Step-by-step first app guide
- [MCP Apps Specification (GitHub)](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx) — Raw spec

### Code & SDK
- [ext-apps GitHub Repository](https://github.com/modelcontextprotocol/ext-apps) — SDK source, examples, spec
- [NPM: @modelcontextprotocol/ext-apps](https://www.npmjs.com/package/@modelcontextprotocol/ext-apps) — SDK package (v1.1.2)
- [MCP-UI React Components](https://mcpui.dev/) — Host-side React components

### Blog Posts & Articles
- [MCP Apps Blog (Jan 2026)](http://blog.modelcontextprotocol.io/posts/2026-01-26-mcp-apps/) — Official launch announcement
- [MCP Apps Blog (Nov 2025)](http://blog.modelcontextprotocol.io/posts/2025-11-21-mcp-apps/) — Original proposal
- [The Register Coverage](https://www.theregister.com/2026/01/26/claude_mcp_apps_arrives/) — Press coverage

### Claude-Specific
- [Claude MCP Apps Getting Started](https://claude.com/docs/connectors/building/mcp-apps/getting-started) — Building for Claude
- [Claude Connectors Directory](https://claude.com/connectors) — Public connector listings
- [Claude Interactive Connectors Blog](https://claude.com/blog/interactive-tools-in-claude) — Anthropic's announcement

### OpenAI
- [OpenAI Apps SDK](https://developers.openai.com/apps-sdk) — OpenAI's equivalent (uses MCP Apps)

### Claude Code Plugin (for agent-assisted development)
```bash
/plugin marketplace add modelcontextprotocol/ext-apps
/plugin install mcp-apps@modelcontextprotocol-ext-apps
```

---

## Summary for the Implementing Agent

**What you need to do:**

1. Pick one of our `@mcp-consultant-tools` MCP server packages (recommended: `mcp-pp-data` or `mcp-ado`)
2. Install `@modelcontextprotocol/ext-apps` SDK
3. Add a `ui://` resource to the server that returns an HTML page
4. Update one tool's `_meta.ui.resourceUri` to point to that resource
5. Build a View (HTML/JS) that receives tool data and renders an interactive UI
6. Ensure the server still returns normal text responses for non-UI hosts (progressive enhancement)
7. Test in Claude Code VS Code extension, Claude Desktop, and Claude.ai

**Start with the ext-apps repo examples** — especially `basic-server-vanillajs` and `customer-segmentation-server` for patterns closest to our use case.

**The spec version is `2026-01-26`.** The SDK is `@modelcontextprotocol/ext-apps` v1.1.2.
