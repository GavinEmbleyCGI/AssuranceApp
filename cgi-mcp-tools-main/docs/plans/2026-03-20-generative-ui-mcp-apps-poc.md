# Generative UI via MCP Apps — Implementation Plan

**Date:** 2026-03-20
**Package:** `packages/azure-devops`
**Branch:** `release/30.0` (after promoting v29 to production)
**Motivation:** TSG CEO Rory McKeand: *"Using code as the interface to documents and data is extraordinarily powerful. The challenge? It looks like a control terminal — think command line, black screen, white text. It looks like it belongs in 1987."* — This PoC answers that challenge.

---

## What We're Building

An MCP server that returns **dynamically generated rich visuals** (charts, dashboards, KPIs) inline in Claude Desktop — not pre-built templates, but LLM-generated HTML that adapts to whatever data comes back. The **host LLM** generates the HTML using the user's existing subscription — no API key, no extra cost, no new dependencies.

**Demo story:** "I asked an AI agent for sprint data, and it generated this interactive dashboard on the fly. No one pre-built this view. The agent decided what visual fit the data — with clickable links to every work item."

---

## What Already Exists

The `azure-devops` package already has a working MCP Apps PoC (v28.0.0-beta.14):
- 3 UI-enabled tools: `get-work-item`, `query-work-items`, `run-saved-query`
- Pre-built views: sortable table + SVG donut chart (list), rich card (detail)
- Vanilla TypeScript, Vite + vite-plugin-singlefile, no external deps
- Resource: `ui://ado/work-items`

We extend this, not replace it.

---

## Step 0: Safe Release Boundary

**Before any implementation:**
1. Promote `release/29.0` to production (full release workflow)
2. Create `release/30.0` branch from `main`
3. All PoC work happens on `release/30.0`

This ensures everything shipped so far is safe and the PoC can be rolled back cleanly without affecting production users.

**Gate:** Do not start Phase 1 implementation until on `release/30.0`.

---

## Phase 1: Generative UI (Host-Side Generation)

### Architecture — Two-Tool Pattern

The key insight: **the host LLM (Claude Desktop) generates the HTML itself**. No API key needed. No external API calls from the MCP server. The user's existing Claude subscription (Max, Team, etc.) covers the generation.

```
User: "Show me a burndown for this sprint"
        ↓
Host LLM calls tool → `visualize-data`
        ↓
MCP Server:
  1. Runs WIQL query to fetch work items
  2. Returns raw data as JSON + design system prompt as instructions
  3. Text tells host LLM: "Generate HTML following these rules, then call render-visualization"
        ↓
Host LLM reads data + design rules
  → Generates complete HTML (inline CSS + Chart.js + interactive elements)
  → Calls `render-visualization` with the HTML string
        ↓
MCP Server:
  1. Sanitizes the HTML (lightweight security pass)
  2. Wraps in structuredContent: { type: "genui", html: "..." }
        ↓
MCP App shell receives data, sees type "genui"
  → Sets container.innerHTML = sanitized HTML
  → Re-executes script tags (Chart.js init, interactivity)
        ↓
Claude Desktop renders rich interactive visual inline
```

### Why Host-Side Generation

| | Server-side (original plan) | Host-side (this plan) |
|---|---|---|
| **API key** | Required (`ANTHROPIC_API_KEY`) | Not needed |
| **Extra cost** | ~$0.002/visualization | Free (included in subscription) |
| **New dependencies** | `@anthropic-ai/sdk` or fetch calls | None |
| **Generation quality** | Haiku (fast, decent) | Sonnet/Opus (whatever host uses — likely better) |
| **Impact on existing users** | New env var, new dependency | Zero impact |
| **Works in Copilot Studio** | Yes (server does everything) | No (needs a capable host LLM) |

**Future path:** If we later need server-side generation (for Copilot Studio or non-Claude hosts), we add a direct HTTP call (Option A from planning) as an alternative code path inside `visualize-data`. The two approaches coexist — host-side for Claude Desktop, server-side for headless agents.

### Key Design Decisions

1. **Two tools, not one** — `visualize-data` fetches data and provides the design system; `render-visualization` receives and renders the HTML. This lets the host LLM do the generation using the user's existing subscription.

2. **Chart.js via CDN** — Declare `resourceDomains: ["https://cdn.jsdelivr.net"]` in CSP metadata. The generated HTML can reference Chart.js for bar charts, line charts, etc. Inline SVG for simpler visuals.

3. **Design system prompt** — A compact set of rules (~100-150 lines) for colors, fonts, layout, interactivity, and security. Delivered as part of the `visualize-data` tool response so the host LLM follows them. Includes explicit instruction to HTML-escape all data values (primary XSS defense).

4. **Interactive elements** — Generated HTML should include clickable links to ADO items (`target="_blank"`), CSV download buttons, sortable table columns, and other interactive features that make the visualization genuinely useful — not just pretty.

5. **Light mode default** — The `visualize-data` tool accepts an optional `theme` parameter (default: `"light"`). Passed to the host LLM as part of the generation instructions.

6. **Coexist with existing views** — The MCP App shell handles `genui` (new), `work-item-list`, and `work-item-detail` (existing). No regression.

7. **Zero new dependencies** — No `@anthropic-ai/sdk`, no new npm packages. The MCP server code for this feature is pure TypeScript with no external calls.

### Interactive Capabilities

The generated HTML should support these interactions inside the MCP App iframe:

| Interaction | Implementation | Value |
|---|---|---|
| Open ADO item in browser | `<a href="https://dev.azure.com/..." target="_blank">` | Trust building, verification |
| Download CSV | `<a href="data:text/csv;..." download="filename.csv">` | Export for reporting |
| Sort table columns | `onclick` on column headers | Data exploration |
| Toggle chart type | `onclick` on toggle buttons | Different perspectives |
| Filter by state/assignee | `onclick` / `onchange` on filter controls | Focus on what matters |
| Expand/collapse sections | `onclick` on accordion headers | Manage information density |

The design system prompt should instruct the LLM to include these interactions where appropriate. The MCP App iframe sandbox must allow `allow-popups` for `target="_blank"` to work.

### HTML Sanitization

Since the HTML is generated by an LLM, we apply a lightweight sanitization pass before rendering. The primary threat is **prompt injection via work item data** (e.g., a work item titled `<script>alert('xss')</script>`).

**Defense in depth:**
1. **Design system prompt** instructs the LLM to HTML-escape all data values when embedding them (primary defense)
2. **Server-side sanitization** in `render-visualization` catches anything the LLM misses (secondary defense)

**Sanitization rules (~30-40 lines):**

| Action | What | Why |
|---|---|---|
| **Allow** | `onclick`, `onchange`, `onsubmit` | Needed for interactivity (sort, filter, toggle) |
| **Allow** | `<a href="..." target="_blank">` | Navigation to ADO items, downloads |
| **Allow** | Inline `<script>` (no `src`) | Chart.js initialization, sorting logic, CSV generation |
| **Allow** | `<script src="https://cdn.jsdelivr.net/...">` | Chart.js CDN only |
| **Strip** | `<script src="...">` (non-CDN) | Prevent loading unknown external scripts |
| **Strip** | `<iframe>`, `<object>`, `<embed>` | Prevent nesting, plugin exploits |
| **Strip** | `<base>`, `<meta>` | Prevent URL hijacking, redirects |
| **Strip** | `<form action="...">` (with external action) | Prevent data exfiltration via form submission |

### Files to Create/Modify

```
packages/azure-devops/
  src/
    tools/
      visualize-tools.ts               # NEW — both visualize-data and render-visualization tools
    genui/
      design-system-prompt.ts           # NEW — design rules delivered to host LLM
      sanitize-html.ts                  # NEW — lightweight HTML sanitization
    ui/
      src/
        main.ts                         # MODIFY — add "genui" type handler
        views/
          genui-view.ts                 # NEW — renders LLM-generated HTML in iframe
    tools/index.ts                      # MODIFY — register new tools
    index.ts                            # MODIFY — wire up, CSP
```

### Step-by-Step

#### Step 1: Design system prompt (`src/genui/design-system-prompt.ts`)

A string constant with rules for the host LLM. Exported so `visualize-data` tool can include it in its response.

**Content rules:**
- Use inline CSS (no external stylesheets)
- Color palette: match ADO state colors (New=#007ACC, Active=#009900, Closed=#C0C0C0) + neutral greys
- Light mode by default; accept theme parameter
- For charts: use Chart.js `<script>` from `cdn.jsdelivr.net`, or inline SVG for simple charts
- Layout: CSS Grid/Flexbox, responsive, max-width 800px
- Typography: system-ui font stack
- Always include a title and data summary

**Interactivity rules:**
- Each work item ID should be a clickable link to `https://dev.azure.com/{org}/{project}/_workitems/edit/{id}`
- Include a "Download CSV" button that generates and downloads a CSV file
- Tables should have sortable column headers
- KPI cards for key metrics

**Security rules (critical):**
- HTML-escape ALL data values before embedding (titles, descriptions, names, etc.)
- Never use `eval()` or `Function()` constructor
- Never load scripts from domains other than `cdn.jsdelivr.net`
- Never use inline event handlers that reference external URLs

~100-150 lines. Keep it tight — this goes into the host LLM's context on every visualization.

#### Step 2: HTML sanitizer (`src/genui/sanitize-html.ts`)

```typescript
const ALLOWED_SCRIPT_SRC = /^https:\/\/cdn\.jsdelivr\.net\//;
const DANGEROUS_ELEMENTS = /<(iframe|object|embed|base|meta|link)\b[^>]*>/gi;
const EXTERNAL_FORM_ACTION = /<form\b[^>]*action\s*=\s*["']https?:\/\/[^"']*["'][^>]*>/gi;

export function sanitizeGenUiHtml(html: string): string {
  let sanitized = html;

  // Strip dangerous elements
  sanitized = sanitized.replace(DANGEROUS_ELEMENTS, '');

  // Strip external script sources (keep inline scripts and Chart.js CDN)
  sanitized = sanitized.replace(
    /<script\b([^>]*)\bsrc\s*=\s*["']([^"']*)["']([^>]*)>/gi,
    (match, before, src, after) => {
      return ALLOWED_SCRIPT_SRC.test(src) ? match : '';
    }
  );

  // Strip forms with external actions
  sanitized = sanitized.replace(EXTERNAL_FORM_ACTION, '<form>');

  return sanitized;
}
```

#### Step 3: Visualize-data tool (`src/tools/visualize-tools.ts`)

```typescript
import { DESIGN_SYSTEM_PROMPT } from '../genui/design-system-prompt.js';

// Tool 1: Fetch data and instruct host LLM to generate HTML
server.tool(
  "visualize-data",
  "Fetch work item data and prepare it for visualization. Returns data + design rules. " +
  "After receiving the response, generate HTML following the design system rules and " +
  "call render-visualization with the result.",
  {
    project: z.string().describe("The ADO project name"),
    query: z.string().describe("WIQL query to fetch work items"),
    intent: z.string().describe("What visualization to create, e.g. 'burndown chart', 'status dashboard', 'team workload'"),
    theme: z.enum(["light", "dark"]).default("light").describe("Color theme for the visualization"),
  },
  async ({ project, query, intent, theme }) => {
    // Fetch data using existing query infrastructure
    const items = await ctx.workItem.queryByWiql(project, query);

    return {
      content: [{
        type: "text",
        text: [
          `## Visualization Data (${items.length} work items)`,
          `**Intent:** ${intent}`,
          `**Theme:** ${theme}`,
          ``,
          `### Data`,
          `\`\`\`json`,
          JSON.stringify(items, null, 2),
          `\`\`\``,
          ``,
          `### Design System Rules`,
          DESIGN_SYSTEM_PROMPT,
          ``,
          `### Instructions`,
          `Generate a complete HTML snippet following the design system rules above.`,
          `Then call the \`render-visualization\` tool with the generated HTML.`,
          `Do NOT include \`<html>\`, \`<head>\`, or \`<body>\` tags — just the content.`,
        ].join('\n'),
      }],
    };
  }
);
```

#### Step 4: Render-visualization tool (`src/tools/visualize-tools.ts`)

```typescript
import { sanitizeGenUiHtml } from '../genui/sanitize-html.js';

// Tool 2: Receive generated HTML and render it via MCP App
registerAppTool(server, "render-visualization", {
  title: "Render Visualization",
  description: "Render generated HTML as an interactive visualization in the MCP App. " +
    "Call this after generating HTML from visualize-data results.",
  inputSchema: {
    html: z.string().describe("The complete HTML snippet to render"),
    title: z.string().optional().describe("Title for the visualization"),
  },
  _meta: { ui: { resourceUri: "ui://ado/work-items" } },
}, async ({ html, title }) => {
  // Validate: check it looks like HTML
  if (!html.includes('<') || !html.includes('>')) {
    return {
      content: [{ type: "text", text: "Error: The provided content does not appear to be valid HTML. Please regenerate." }],
      isError: true,
    };
  }

  // Sanitize
  const sanitized = sanitizeGenUiHtml(html);

  return {
    content: [{ type: "text", text: `Rendered visualization: ${title || 'Custom view'}` }],
    structuredContent: { type: "genui", html: sanitized, title },
  };
});
```

#### Step 5: MCP App shell update (`src/ui/src/main.ts`)

Add a new case in `ontoolresult`:

```typescript
} else if (structured.type === "genui") {
  renderGenui(appEl, structured.html);
}
```

#### Step 6: Genui view (`src/ui/src/views/genui-view.ts`)

```typescript
export function renderGenui(container: HTMLElement, html: string): void {
  container.innerHTML = html;

  // innerHTML doesn't execute <script> tags — re-create them
  container.querySelectorAll("script").forEach((oldScript) => {
    const newScript = document.createElement("script");
    if (oldScript.src) {
      newScript.src = oldScript.src;
    } else {
      newScript.textContent = oldScript.textContent;
    }
    oldScript.replaceWith(newScript);
  });
}
```

#### Step 7: CSP for Chart.js CDN

In `src/index.ts`, update the resource registration to declare CDN access:

```typescript
registerAppResource(server, resourceUri, resourceUri, {
  mimeType: RESOURCE_MIME_TYPE,
  _meta: { ui: { csp: { resourceDomains: ["https://cdn.jsdelivr.net"] } } },
}, ...);
```

#### Step 8: Build, test, iterate

1. `npm run build --workspace=packages/azure-devops`
2. Restart Claude Desktop (no new env vars needed!)
3. Ask: "Visualize the status distribution of active work items in [project]"
4. Verify: host LLM generates HTML → calls render-visualization → rich chart renders inline
5. Verify: clickable links open ADO items, CSV download works
6. Try different intents: burndown, team workload, priority matrix
7. Iterate on design system prompt based on output quality

### Graceful Degradation

If anything goes wrong, the user still gets useful output:

| Failure | Behavior |
|---|---|
| Host LLM doesn't call `render-visualization` | User still sees the raw data from `visualize-data` as formatted text |
| Host LLM generates invalid HTML | `render-visualization` returns `isError: true` with a descriptive message |
| Chart.js CDN blocked | Design prompt instructs fallback to inline SVG |
| MCP App not supported (CLI client) | `content` field always has a text summary; `structuredContent` is ignored |
| Work item query fails | Standard error handling — text error returned, no visualization attempted |

### Testing Scenarios for Demo

| Prompt | Expected Visual |
|--------|-----------------|
| "Show me sprint status" | Donut/pie chart + KPI cards (items by state) + clickable item links |
| "Team workload for this sprint" | Bar chart (items per assignee) + sortable table |
| "Priority breakdown" | Horizontal bar chart with download CSV button |
| "Show me a dashboard of the current sprint" | Multi-widget: KPIs + chart + mini table with links |
| "What's our velocity?" | Line/bar chart (if historical data available) |

### Risk & Mitigation

| Risk | Mitigation |
|------|-----------|
| Host LLM generates broken HTML | Design prompt includes structure rules; response validation in render tool; raw data always available as fallback |
| Host LLM doesn't follow two-tool pattern | Strong tool descriptions guide the chain; worst case user still sees data |
| Prompt injection via work item data | Design prompt mandates HTML-escaping; server-side sanitization as backup |
| Chart.js CDN blocked by CSP | Design prompt includes inline SVG fallback |
| Inconsistent output quality | Tight design system prompt; iterate based on real output |
| MCP App iframe blocks `target="_blank"` | Test early; fall back to displaying URLs as text |

---

## Phase 2: Pre-Built Component Library (Future — Out of Scope)

Documented here for context only. Not part of this PoC.

Same MCP App shell, but with a growing library of pre-built, polished views for common use cases. The `structuredContent.type` routes to the right component. More predictable than generative UI, better quality for known patterns.

| | Phase 1 (Generative) | Phase 2 (Pre-built) |
|---|---|---|
| **Strength** | Handles anything | Perfect for known cases |
| **Weakness** | Output varies | Only handles anticipated cases |
| **Best for** | Ad-hoc queries, exploration | Repeated workflows, dashboards |

In production, combine: try pre-built first, fall back to generative for unknown patterns.

**Candidate components:** Sprint Board, Sprint Burndown, Sprint Health Dashboard, Team Workload, My Work Items, PR Review Queue, Pipeline Status, Release Notes, Velocity Trend, Aging Items.

---

## Implementation Order

**Prerequisite: Release boundary (Step 0)**
1. Promote v29 to production
2. Create `release/30.0`
3. Verify on `release/30.0` before starting

**Phase 1 implementation:**
1. Create `design-system-prompt.ts` — the HTML generation rules (~100-150 lines)
2. Create `sanitize-html.ts` — lightweight HTML sanitizer (~30-40 lines)
3. Create `visualize-tools.ts` — both `visualize-data` and `render-visualization` tools
4. Update `main.ts` + create `genui-view.ts` — shell rendering
5. Update `index.ts` / `tools/index.ts` — register tools + CSP

**Build, test, iterate:**
1. Build the package
2. Restart Claude Desktop
3. Test with real ADO data
4. Iterate on design system prompt (this is where quality comes from)
5. Test interactive elements: links, CSV download, sorting
6. Record a short demo / take screenshots

**Prepare demo narrative:**
1. Script: connect ADO → ask question → interactive visual appears
2. Contrast: "Before (terminal text) vs After (rich interactive dashboard)"
3. Key message: "No pre-building. The agent decides the right visual. Zero extra cost."

---

## Dependencies

| Package | Purpose | Where |
|---------|---------|-------|
| `@modelcontextprotocol/ext-apps` | MCP Apps SDK (already installed) | `dependencies` |
| `vite` + `vite-plugin-singlefile` | Build UI bundle (already installed) | `devDependencies` |

**No new dependencies required.** The host LLM generates HTML using the user's existing subscription.

### Environment Variables

**No new environment variables required.** This is a key advantage of the host-side generation approach.

### Future: Server-Side Generation (for headless agents)

If we later need server-side generation (e.g., Copilot Studio integration), add an alternative code path using direct HTTP to the Anthropic Messages API (`fetch()`, zero dependencies). This would require `ANTHROPIC_API_KEY` but would be gated behind a feature flag so it doesn't affect regular users.

---

## Success Criteria

- [ ] Ask Claude Desktop an ADO question → rich interactive visual renders inline (not text)
- [ ] Visual adapts to data shape (different query = different chart type)
- [ ] Clickable links to ADO items open in browser
- [ ] CSV download button works
- [ ] Works with real ADO data from any connected environment
- [ ] Existing pre-built views (table + donut) still work
- [ ] Terminal clients (Claude Code CLI) still get text responses
- [ ] No new dependencies added to the package
- [ ] No new environment variables required
- [ ] Zero impact on existing users who don't use visualization features
- [ ] Compelling enough to demo: "This is what I built — no pre-built views, no extra cost"
