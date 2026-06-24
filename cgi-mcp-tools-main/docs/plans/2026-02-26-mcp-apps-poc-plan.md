# MCP Apps PoC — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add interactive UI views (card + table + pie chart) to three Azure DevOps work item tools using MCP Apps.

**Architecture:** Vanilla TypeScript UI bundled into a single HTML file by Vite, served as a `ui://` resource. Three tools (`get-work-item`, `query-work-items`, `run-saved-query`) switch from `server.tool()` to `registerAppTool()` and add `structuredContent` alongside existing text responses. Progressive enhancement — terminal clients see no change.

**Tech Stack:** `@modelcontextprotocol/ext-apps` SDK, Vite + `vite-plugin-singlefile`, vanilla TypeScript (no framework), SVG for charts.

**Design doc:** `docs/plans/2026-02-26-mcp-apps-poc-design.md`

---

## Task 1: Install dependencies and configure build

**Files:**
- Modify: `packages/azure-devops/package.json`
- Create: `packages/azure-devops/ui-vite.config.ts`
- Create: `packages/azure-devops/tsconfig.ui.json`

**Step 1: Install ext-apps SDK as runtime dependency**

Run: `npm install @modelcontextprotocol/ext-apps --workspace=packages/azure-devops`

Expected: `@modelcontextprotocol/ext-apps` added to `dependencies` in `packages/azure-devops/package.json`

**Step 2: Install Vite and singlefile plugin as dev dependencies**

Run: `npm install --save-dev vite vite-plugin-singlefile --workspace=packages/azure-devops`

Expected: Both added to `devDependencies`

**Step 3: Create Vite config for UI bundling**

Create `packages/azure-devops/ui-vite.config.ts`:

```typescript
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

export default defineConfig({
  plugins: [viteSingleFile()],
  build: {
    outDir: "build/ui",
    emptyOutDir: true,
    rollupOptions: {
      input: "src/ui/work-items-app.html",
    },
  },
});
```

**Step 4: Create separate tsconfig for UI code**

Create `packages/azure-devops/tsconfig.ui.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "lib": ["ES2022", "DOM", "DOM.Iterable"]
  },
  "include": ["src/ui/**/*"]
}
```

**Step 5: Update build script in package.json**

In `packages/azure-devops/package.json`, change the `"build"` script from:
```json
"build": "tsc"
```
to:
```json
"build": "tsc && vite build --config ui-vite.config.ts"
```

**Step 6: Verify build runs without errors**

Run: `npm run build --workspace=packages/azure-devops`

Expected: TypeScript compiles successfully. Vite will fail because the HTML entry point doesn't exist yet — that's expected at this step.

**Step 7: Commit**

```bash
git add packages/azure-devops/package.json packages/azure-devops/ui-vite.config.ts packages/azure-devops/tsconfig.ui.json package-lock.json
git commit -m "chore(azure-devops): add ext-apps SDK and Vite build config for MCP Apps PoC"
```

---

## Task 2: Create the UI view — HTML entry point and App initialization

**Files:**
- Create: `packages/azure-devops/src/ui/work-items-app.html`
- Create: `packages/azure-devops/src/ui/src/main.ts`
- Create: `packages/azure-devops/src/ui/src/theme.ts`

**Step 1: Create the HTML entry point**

Create `packages/azure-devops/src/ui/work-items-app.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>ADO Work Items</title>
    <style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body {
        font-family: var(--font-family-sans, system-ui, -apple-system, sans-serif);
        background: var(--color-background-primary, #ffffff);
        color: var(--color-text-primary, #1a1a1a);
        padding: 16px;
        line-height: 1.5;
      }
      #app { max-width: 960px; margin: 0 auto; }
      .loading { text-align: center; padding: 40px; color: #666; }
      .error { color: #f85149; padding: 16px; background: #fdf0ef; border-radius: 8px; }
    </style>
  </head>
  <body>
    <div id="app">
      <div class="loading">Loading work items...</div>
    </div>
    <script type="module" src="./src/main.ts"></script>
  </body>
</html>
```

**Step 2: Create theme helper**

Create `packages/azure-devops/src/ui/src/theme.ts`:

```typescript
import {
  applyDocumentTheme,
  applyHostStyleVariables,
  applyHostFonts,
} from "@modelcontextprotocol/ext-apps";

export function applyHostContext(ctx: any): void {
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  if (ctx.styles?.css?.fonts) applyHostFonts(ctx.styles.css.fonts);
}
```

**Step 3: Create main.ts with App initialization and routing**

Create `packages/azure-devops/src/ui/src/main.ts`:

```typescript
import { App, PostMessageTransport } from "@modelcontextprotocol/ext-apps";
import { applyHostContext } from "./theme.js";
import { renderCard } from "./views/card-view.js";
import { renderList } from "./views/list-view.js";

const appEl = document.getElementById("app")!;
const app = new App({ name: "ADO Work Items", version: "1.0.0" });

// State for back-navigation
let lastListData: any = null;

app.ontoolinput = (params: any) => {
  // Can render preview from arguments before result arrives
};

app.ontoolresult = (result: any) => {
  const structured = result.structuredContent;
  if (!structured) {
    // Fallback: try parsing text content
    const text = result.content?.find((c: any) => c.type === "text")?.text;
    appEl.innerHTML = `<pre style="white-space:pre-wrap">${text ?? "No data"}</pre>`;
    return;
  }

  if (structured.type === "work-item-detail") {
    renderCard(appEl, structured.item, lastListData ? goBackToList : undefined);
  } else if (structured.type === "work-item-list") {
    lastListData = structured;
    renderList(appEl, structured.items, structured.project, onRowClick);
  }
};

app.onhostcontextchanged = (ctx: any) => {
  applyHostContext(ctx);
};

app.onteardown = async () => ({});

async function onRowClick(project: string, id: number): Promise<void> {
  appEl.innerHTML = '<div class="loading">Loading work item...</div>';
  try {
    const result = await app.callServerTool({
      name: "get-work-item",
      arguments: { project, workItemId: id },
    });
    const structured = (result as any).structuredContent;
    if (structured?.type === "work-item-detail") {
      renderCard(appEl, structured.item, goBackToList);
    } else {
      const text = (result as any).content?.find((c: any) => c.type === "text")?.text;
      appEl.innerHTML = `<pre style="white-space:pre-wrap">${text ?? "No data"}</pre>`;
    }
  } catch (err: any) {
    appEl.innerHTML = `<div class="error">Failed to load work item: ${err.message}</div>`;
  }
}

function goBackToList(): void {
  if (lastListData) {
    renderList(appEl, lastListData.items, lastListData.project, onRowClick);
  }
}

await app.connect(new PostMessageTransport());
```

**Step 4: Verify Vite can find the entry point**

Run: `cd packages/azure-devops && npx vite build --config ui-vite.config.ts`

Expected: Fails because `views/card-view.ts` and `views/list-view.ts` don't exist yet. That's expected.

**Step 5: Commit**

```bash
git add packages/azure-devops/src/ui/
git commit -m "feat(azure-devops): add MCP Apps UI entry point with routing and theme support"
```

---

## Task 3: Create the card view (single work item)

**Files:**
- Create: `packages/azure-devops/src/ui/src/views/card-view.ts`

**Step 1: Create card-view.ts**

Create `packages/azure-devops/src/ui/src/views/card-view.ts`:

```typescript
const STATE_COLORS: Record<string, string> = {
  New: "#007acc",
  Active: "#2ea043",
  Resolved: "#d29922",
  Closed: "#8b949e",
  Removed: "#f85149",
};

function getField(item: any, field: string): string {
  const val = item?.fields?.[field];
  if (val === undefined || val === null) return "—";
  if (typeof val === "object" && val.displayName) return val.displayName;
  return String(val);
}

export function renderCard(
  container: HTMLElement,
  item: any,
  onBack?: () => void
): void {
  const fields = item?.fields ?? {};
  const id = item?.id ?? "?";
  const title = getField(item, "System.Title");
  const state = getField(item, "System.State");
  const type = getField(item, "System.WorkItemType");
  const assignedTo = getField(item, "System.AssignedTo");
  const iteration = getField(item, "System.IterationPath");
  const area = getField(item, "System.AreaPath");
  const points = getField(item, "Microsoft.VSTS.Scheduling.StoryPoints");
  const priority = getField(item, "Microsoft.VSTS.Common.Priority");
  const tags = getField(item, "System.Tags");
  const description = fields["System.Description"] ?? "";
  const stateColor = STATE_COLORS[state] ?? "#8b949e";

  container.innerHTML = `
    <style>
      .wi-card { border: 1px solid var(--color-border-primary, #d0d7de); border-radius: 8px; overflow: hidden; }
      .wi-card-header { padding: 16px 20px; border-bottom: 1px solid var(--color-border-primary, #d0d7de); display: flex; align-items: center; gap: 12px; }
      .wi-card-header h2 { font-size: 18px; font-weight: 600; flex: 1; }
      .wi-type-badge { font-size: 12px; font-weight: 600; padding: 2px 8px; border-radius: 4px; background: var(--color-background-secondary, #f6f8fa); }
      .wi-id { color: var(--color-text-secondary, #656d76); font-size: 14px; }
      .wi-state-badge { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 500; padding: 2px 10px; border-radius: 12px; color: #fff; }
      .wi-fields { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 12px; padding: 16px 20px; }
      .wi-field label { display: block; font-size: 11px; font-weight: 600; text-transform: uppercase; color: var(--color-text-secondary, #656d76); margin-bottom: 2px; }
      .wi-field span { font-size: 14px; }
      .wi-description { padding: 16px 20px; border-top: 1px solid var(--color-border-primary, #d0d7de); }
      .wi-description h3 { font-size: 14px; font-weight: 600; margin-bottom: 8px; }
      .wi-description-content { font-size: 14px; line-height: 1.6; }
      .wi-description-content img { max-width: 100%; }
      .wi-back-btn { background: none; border: 1px solid var(--color-border-primary, #d0d7de); border-radius: 6px; padding: 6px 12px; cursor: pointer; font-size: 13px; color: var(--color-text-primary, #1a1a1a); margin-bottom: 12px; }
      .wi-back-btn:hover { background: var(--color-background-secondary, #f6f8fa); }
    </style>
    ${onBack ? '<button class="wi-back-btn" id="back-btn">\u2190 Back to list</button>' : ""}
    <div class="wi-card">
      <div class="wi-card-header">
        <span class="wi-type-badge">${type}</span>
        <span class="wi-id">#${id}</span>
        <h2>${escapeHtml(title)}</h2>
        <span class="wi-state-badge" style="background:${stateColor}">${state}</span>
      </div>
      <div class="wi-fields">
        <div class="wi-field"><label>Assigned To</label><span>${escapeHtml(assignedTo)}</span></div>
        <div class="wi-field"><label>Iteration</label><span>${escapeHtml(iteration)}</span></div>
        <div class="wi-field"><label>Area</label><span>${escapeHtml(area)}</span></div>
        <div class="wi-field"><label>Story Points</label><span>${points}</span></div>
        <div class="wi-field"><label>Priority</label><span>${priority}</span></div>
        <div class="wi-field"><label>Tags</label><span>${escapeHtml(tags)}</span></div>
      </div>
      ${description ? `
        <div class="wi-description">
          <h3>Description</h3>
          <div class="wi-description-content">${description}</div>
        </div>
      ` : ""}
    </div>
  `;

  if (onBack) {
    document.getElementById("back-btn")?.addEventListener("click", onBack);
  }
}

function escapeHtml(text: string): string {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}
```

**Step 2: Commit**

```bash
git add packages/azure-devops/src/ui/src/views/card-view.ts
git commit -m "feat(azure-devops): add work item card view for MCP Apps"
```

---

## Task 4: Create the list view with SVG pie chart

**Files:**
- Create: `packages/azure-devops/src/ui/src/chart.ts`
- Create: `packages/azure-devops/src/ui/src/views/list-view.ts`

**Step 1: Create SVG donut chart utility**

Create `packages/azure-devops/src/ui/src/chart.ts`:

```typescript
export interface ChartSegment {
  label: string;
  value: number;
  color: string;
}

/**
 * Render an SVG donut chart. Returns an SVG string.
 */
export function renderDonutChart(segments: ChartSegment[], size = 180): string {
  const total = segments.reduce((s, seg) => s + seg.value, 0);
  if (total === 0) return "<p>No data</p>";

  const cx = size / 2;
  const cy = size / 2;
  const radius = size / 2 - 10;
  const strokeWidth = 30;

  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  const arcs = segments
    .filter((s) => s.value > 0)
    .map((seg) => {
      const pct = seg.value / total;
      const dash = pct * circumference;
      const gap = circumference - dash;
      const svg = `<circle
        cx="${cx}" cy="${cy}" r="${radius}"
        fill="none"
        stroke="${seg.color}"
        stroke-width="${strokeWidth}"
        stroke-dasharray="${dash} ${gap}"
        stroke-dashoffset="${-offset}"
        transform="rotate(-90 ${cx} ${cy})"
      />`;
      offset += dash;
      return svg;
    })
    .join("\n");

  const legend = segments
    .filter((s) => s.value > 0)
    .map(
      (seg) =>
        `<span style="display:inline-flex;align-items:center;gap:4px;margin-right:12px;font-size:12px">
          <span style="width:10px;height:10px;border-radius:2px;background:${seg.color};display:inline-block"></span>
          ${seg.label}: ${seg.value}
        </span>`
    )
    .join("");

  return `
    <div style="text-align:center">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
        ${arcs}
        <text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="central"
          style="font-size:24px;font-weight:700;fill:var(--color-text-primary,#1a1a1a)">${total}</text>
      </svg>
      <div style="margin-top:8px;display:flex;flex-wrap:wrap;justify-content:center">${legend}</div>
    </div>
  `;
}
```

**Step 2: Create list-view.ts**

Create `packages/azure-devops/src/ui/src/views/list-view.ts`:

```typescript
import { renderDonutChart, type ChartSegment } from "../chart.js";

const STATE_COLORS: Record<string, string> = {
  New: "#007acc",
  Active: "#2ea043",
  Resolved: "#d29922",
  Closed: "#8b949e",
  Removed: "#f85149",
};

type RowClickHandler = (project: string, id: number) => void;

function getField(item: any, field: string): string {
  const val = item?.fields?.[field];
  if (val === undefined || val === null) return "—";
  if (typeof val === "object" && val.displayName) return val.displayName;
  return String(val);
}

function buildStatusChart(items: any[]): string {
  const counts: Record<string, number> = {};
  for (const item of items) {
    const state = getField(item, "System.State");
    counts[state] = (counts[state] ?? 0) + 1;
  }

  const segments: ChartSegment[] = Object.entries(counts)
    .sort(([, a], [, b]) => b - a)
    .map(([label, value]) => ({
      label,
      value,
      color: STATE_COLORS[label] ?? "#8b949e",
    }));

  return renderDonutChart(segments);
}

export function renderList(
  container: HTMLElement,
  items: any[],
  project: string,
  onRowClick: RowClickHandler
): void {
  if (!items || items.length === 0) {
    container.innerHTML = '<p style="padding:20px;text-align:center">No work items found.</p>';
    return;
  }

  const chart = buildStatusChart(items);

  // Determine which project to use for each item
  const getProject = (item: any): string =>
    item?.fields?.["System.TeamProject"] ?? project ?? "";

  const rows = items
    .map((item: any) => {
      const id = item?.id ?? "?";
      const state = getField(item, "System.State");
      const stateColor = STATE_COLORS[state] ?? "#8b949e";
      return `<tr class="wi-row" data-id="${id}" data-project="${getProject(item)}">
        <td>${id}</td>
        <td>${getField(item, "System.WorkItemType")}</td>
        <td style="max-width:300px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(getField(item, "System.Title"))}</td>
        <td><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${stateColor};margin-right:6px"></span>${state}</td>
        <td>${escapeHtml(getField(item, "System.AssignedTo"))}</td>
        <td style="text-align:right">${getField(item, "Microsoft.VSTS.Scheduling.StoryPoints")}</td>
        <td style="text-align:center">${getField(item, "Microsoft.VSTS.Common.Priority")}</td>
      </tr>`;
    })
    .join("");

  container.innerHTML = `
    <style>
      .wi-dashboard { display: flex; gap: 24px; align-items: flex-start; flex-wrap: wrap; }
      .wi-chart-panel { flex: 0 0 auto; min-width: 200px; padding: 16px; border: 1px solid var(--color-border-primary, #d0d7de); border-radius: 8px; }
      .wi-chart-panel h3 { font-size: 14px; font-weight: 600; margin-bottom: 12px; text-align: center; }
      .wi-table-panel { flex: 1 1 500px; min-width: 0; overflow-x: auto; }
      .wi-table { width: 100%; border-collapse: collapse; font-size: 13px; }
      .wi-table th { text-align: left; padding: 8px 12px; border-bottom: 2px solid var(--color-border-primary, #d0d7de); font-weight: 600; font-size: 11px; text-transform: uppercase; color: var(--color-text-secondary, #656d76); cursor: pointer; user-select: none; }
      .wi-table th:hover { color: var(--color-text-primary, #1a1a1a); }
      .wi-table td { padding: 8px 12px; border-bottom: 1px solid var(--color-border-primary, #d0d7de); }
      .wi-row { cursor: pointer; }
      .wi-row:hover { background: var(--color-background-secondary, #f6f8fa); }
      .wi-summary { font-size: 13px; color: var(--color-text-secondary, #656d76); margin-bottom: 16px; }
    </style>
    <p class="wi-summary">${items.length} work item${items.length !== 1 ? "s" : ""}</p>
    <div class="wi-dashboard">
      <div class="wi-chart-panel">
        <h3>Status</h3>
        ${chart}
      </div>
      <div class="wi-table-panel">
        <table class="wi-table">
          <thead>
            <tr>
              <th data-col="id">ID</th>
              <th data-col="type">Type</th>
              <th data-col="title">Title</th>
              <th data-col="state">State</th>
              <th data-col="assignedTo">Assigned To</th>
              <th data-col="points" style="text-align:right">Points</th>
              <th data-col="priority" style="text-align:center">Priority</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </div>
  `;

  // Wire up row clicks
  container.querySelectorAll(".wi-row").forEach((row) => {
    row.addEventListener("click", () => {
      const id = Number(row.getAttribute("data-id"));
      const proj = row.getAttribute("data-project") || project;
      if (id) onRowClick(proj, id);
    });
  });

  // Wire up column sort
  let sortCol = "";
  let sortAsc = true;
  container.querySelectorAll(".wi-table th").forEach((th) => {
    th.addEventListener("click", () => {
      const col = (th as HTMLElement).dataset.col!;
      if (sortCol === col) {
        sortAsc = !sortAsc;
      } else {
        sortCol = col;
        sortAsc = true;
      }
      const sorted = sortItems([...items], col, sortAsc);
      renderList(container, sorted, project, onRowClick);
    });
  });
}

function sortItems(items: any[], col: string, asc: boolean): any[] {
  const fieldMap: Record<string, string> = {
    id: "System.Id",
    type: "System.WorkItemType",
    title: "System.Title",
    state: "System.State",
    assignedTo: "System.AssignedTo",
    points: "Microsoft.VSTS.Scheduling.StoryPoints",
    priority: "Microsoft.VSTS.Common.Priority",
  };
  const field = fieldMap[col];
  if (!field) return items;

  return items.sort((a, b) => {
    let va = a?.fields?.[field] ?? "";
    let vb = b?.fields?.[field] ?? "";
    if (typeof va === "object" && va.displayName) va = va.displayName;
    if (typeof vb === "object" && vb.displayName) vb = vb.displayName;

    if (col === "id") {
      va = a?.id ?? 0;
      vb = b?.id ?? 0;
    }

    if (typeof va === "number" && typeof vb === "number") {
      return asc ? va - vb : vb - va;
    }
    return asc
      ? String(va).localeCompare(String(vb))
      : String(vb).localeCompare(String(va));
  });
}

function escapeHtml(text: string): string {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}
```

**Step 3: Verify Vite builds the UI**

Run: `cd packages/azure-devops && npx vite build --config ui-vite.config.ts`

Expected: Produces `build/ui/work-items-app.html` — a single HTML file with all JS/CSS inlined.

**Step 4: Commit**

```bash
git add packages/azure-devops/src/ui/src/chart.ts packages/azure-devops/src/ui/src/views/list-view.ts
git commit -m "feat(azure-devops): add list view with SVG donut chart and sortable table"
```

---

## Task 5: Wire up server-side — register UI resource and modify tools

**Files:**
- Modify: `packages/azure-devops/src/index.ts`
- Modify: `packages/azure-devops/src/tools/work-item-tools.ts`

**Step 1: Add UI resource registration to index.ts**

In `packages/azure-devops/src/index.ts`, add the following import at the top (after existing imports):

```typescript
import { registerAppResource, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import fs from "node:fs/promises";
import path from "node:path";
```

Add this function before `registerAzureDevOpsTools`:

```typescript
function registerUiResources(server: any): void {
  const resourceUri = "ui://ado/work-items";
  const htmlPath = path.join(import.meta.dirname, "ui", "work-items-app.html");

  registerAppResource(
    server,
    resourceUri,
    resourceUri,
    { mimeType: RESOURCE_MIME_TYPE },
    async () => ({
      contents: [
        {
          uri: resourceUri,
          mimeType: RESOURCE_MIME_TYPE,
          text: await fs.readFile(htmlPath, "utf-8"),
        },
      ],
    }),
  );
}
```

Update `registerAzureDevOpsTools` to call it:

```typescript
export function registerAzureDevOpsTools(server: any): void {
  const ctx = createServiceContext();
  registerUiResources(server);  // <-- ADD THIS LINE
  registerAllTools(server, ctx);
  registerAllPrompts(server, ctx);
}
```

**Step 2: Modify work-item-tools.ts to use registerAppTool**

In `packages/azure-devops/src/tools/work-item-tools.ts`, add the import at the top:

```typescript
import { registerAppTool } from "@modelcontextprotocol/ext-apps/server";
```

Then modify the three tools. The key changes for each:

**get-work-item (lines 10-26):** Replace `server.tool(...)` with `registerAppTool(...)` and add `structuredContent`:

```typescript
  const workItemsResourceUri = "ui://ado/work-items";

  registerAppTool(
    server,
    "get-work-item",
    {
      title: "Get Work Item",
      description: "Get a work item by ID with full details from Azure DevOps",
      inputSchema: {
        project: z.string().describe("The project name"),
        workItemId: z.number().describe("The work item ID"),
      },
      _meta: { ui: { resourceUri: workItemsResourceUri } },
    },
    async ({ project, workItemId }: any) => {
      try {
        const result = await ctx.workItem.getWorkItem(project, workItemId);
        return {
          content: [{ type: "text", text: `Work item ${workItemId}:\n\n${JSON.stringify(result, null, 2)}` }],
          structuredContent: { type: "work-item-detail", item: result },
        };
      } catch (error: any) {
        console.error("Error getting work item:", error);
        return { content: [{ type: "text", text: `Failed to get work item: ${error.message}` }], isError: true };
      }
    }
  );
```

**query-work-items (lines 28-50):** Same pattern — `registerAppTool` + `structuredContent`:

```typescript
  registerAppTool(
    server,
    "query-work-items",
    {
      title: "Query Work Items",
      description: "Query work items using WIQL (Work Item Query Language) in Azure DevOps",
      inputSchema: {
        project: z.string().describe("The project name"),
        wiql: z.string().describe(
          descWithExamples(
            "The WIQL query string. SQL-like syntax with field names in brackets.",
            WIQL_EXAMPLES
          )
        ),
        maxResults: z.number().optional().describe("Maximum number of results (default: 200)"),
      },
      _meta: { ui: { resourceUri: workItemsResourceUri } },
    },
    async ({ project, wiql, maxResults }: any) => {
      try {
        const result = await ctx.workItem.queryWorkItems(project, wiql, maxResults);
        const items = Array.isArray(result) ? result : (result as any)?.workItems ?? result;
        return {
          content: [{ type: "text", text: `Work items query results:\n\n${JSON.stringify(result, null, 2)}` }],
          structuredContent: { type: "work-item-list", items, project },
        };
      } catch (error: any) {
        console.error("Error querying work items:", error);
        return { content: [{ type: "text", text: `Failed to query work items: ${error.message}` }], isError: true };
      }
    }
  );
```

**run-saved-query (lines 52-93):** Same pattern:

```typescript
  registerAppTool(
    server,
    "run-saved-query",
    {
      title: "Run Saved Query",
      description: "Execute a saved Azure DevOps query by its query ID (GUID).",
      inputSchema: {
        project: z.string().describe("The project name"),
        queryId: z.string().describe(
          descWithExamples(
            "The saved query GUID.",
            [{ label: "From URL", value: "f8c22439-f72d-4018-b863-a52396b26c4b" }]
          )
        ),
        maxResults: z.number().optional().describe("Maximum number of results (default: 50)"),
        detail: z.enum(['summary', 'full']).optional().describe(
          "Level of detail: 'summary' (default) returns key fields only, 'full' returns all fields"
        ),
        fields: z.array(z.string()).optional().describe(
          descWithExamples(
            "Custom list of ADO field reference names to return.",
            [{ label: "Effort and state", value: '["System.Title", "System.State"]' }]
          )
        ),
        groupBy: z.string().optional().describe(
          descWithExamples(
            "Group results by a summary field name.",
            [{ label: "By state", value: "state" }, { label: "By assigned to", value: "assignedTo" }]
          )
        ),
      },
      _meta: { ui: { resourceUri: workItemsResourceUri } },
    },
    async ({ project, queryId, maxResults, detail, fields, groupBy }: any) => {
      try {
        const result = await ctx.workItem.runSavedQuery(project, queryId, maxResults, detail, fields, groupBy);
        const items = Array.isArray(result) ? result : (result as any)?.workItems ?? [];
        return {
          content: [{ type: "text", text: `Saved query results:\n\n${JSON.stringify(result, null, 2)}` }],
          structuredContent: { type: "work-item-list", items, project },
        };
      } catch (error: any) {
        console.error("Error running saved query:", error);
        return { content: [{ type: "text", text: `Failed to run saved query: ${error.message}` }], isError: true };
      }
    }
  );
```

**IMPORTANT:** The remaining 7 tools in this file (get-saved-query, get-work-item-comments, add-work-item-comment, update-work-item-comment, update-work-item, create-work-item, delete-work-item) stay as `server.tool()` — no changes needed.

**Step 3: Build and verify**

Run: `npm run build --workspace=packages/azure-devops`

Expected: TypeScript compiles and Vite bundles successfully. Check that `packages/azure-devops/build/ui/work-items-app.html` exists and contains inlined JavaScript.

**Step 4: Verify all other packages still build**

Run: `npm run build`

Expected: All packages build without errors. The ext-apps dependency is isolated to the azure-devops package.

**Step 5: Commit**

```bash
git add packages/azure-devops/src/index.ts packages/azure-devops/src/tools/work-item-tools.ts
git commit -m "feat(azure-devops): wire MCP Apps UI resource and registerAppTool for 3 work item tools"
```

---

## Task 6: Full build, verify, and test locally

**Files:** None (testing only)

**Step 1: Clean build**

Run: `npm run build --workspace=packages/azure-devops`

Expected: Successful build with `build/ui/work-items-app.html` present.

**Step 2: Verify the bundled HTML file**

Run: `wc -c packages/azure-devops/build/ui/work-items-app.html`

Expected: File exists and is >5KB (HTML + inlined JS).

**Step 3: Verify the HTML file is a valid self-contained page**

Run: `head -5 packages/azure-devops/build/ui/work-items-app.html`

Expected: Starts with `<!doctype html>` and contains inlined `<script>` tags.

**Step 4: Configure Claude Desktop for local testing**

Add this to Claude Desktop's `claude_desktop_config.json` (the user will need to fill in their env vars):

```json
{
  "mcpServers": {
    "ado-apps-poc": {
      "command": "node",
      "args": ["/FULL/PATH/TO/packages/azure-devops/build/index.js"],
      "env": {
        "AZUREDEVOPS_ORGANIZATION": "YOUR_ORG",
        "AZUREDEVOPS_PAT": "YOUR_PAT",
        "AZUREDEVOPS_PROJECTS": "YOUR_PROJECT"
      }
    }
  }
}
```

**Step 5: Test in Claude Desktop**

1. Restart Claude Desktop
2. Ask: "Query work items in [project] where state is Active"
3. Expected: Interactive table + donut chart renders inline
4. Click a row → card view renders
5. Click "Back to list" → returns to table

**Step 6: Test in Claude Code VS Code extension**

1. Configure same MCP server in extension settings
2. Run same query
3. Document whether UI renders or falls back to text

**Step 7: Final commit**

```bash
git add -A
git commit -m "feat(azure-devops): MCP Apps PoC complete — work item card, table, and status chart views"
```

---

## Summary of all files

| Action | File |
|--------|------|
| Modify | `packages/azure-devops/package.json` (deps + build script) |
| Create | `packages/azure-devops/ui-vite.config.ts` |
| Create | `packages/azure-devops/tsconfig.ui.json` |
| Create | `packages/azure-devops/src/ui/work-items-app.html` |
| Create | `packages/azure-devops/src/ui/src/main.ts` |
| Create | `packages/azure-devops/src/ui/src/theme.ts` |
| Create | `packages/azure-devops/src/ui/src/views/card-view.ts` |
| Create | `packages/azure-devops/src/ui/src/views/list-view.ts` |
| Create | `packages/azure-devops/src/ui/src/chart.ts` |
| Modify | `packages/azure-devops/src/index.ts` (add UI resource registration) |
| Modify | `packages/azure-devops/src/tools/work-item-tools.ts` (3 tools → registerAppTool) |
