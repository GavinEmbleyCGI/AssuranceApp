---
name: flow-documenter
description: Document and explain Microsoft Power Platform, Dataverse, and Power Automate cloud flows in Assurance client environments. Use when Codex is asked for information about flows, deployed flows, flow inventories, flow documentation, workflow definitions, Power Automate diagrams, SVG flow images, or Markdown documentation for client flows. Produces metadata, trigger info, integration details, variables, connections, control flow, actions, observations, source, an editable Mermaid diagram, and a linked SVG diagram image.
---

# Flow Documenter

## Outcome

Produce a concise but complete Markdown report for each requested Power Automate flow. Include the required sections in this order:

1. Metadata
2. Trigger Info
3. Integration Details
4. Variables Used
5. Connections Used
6. Control Flow
7. Actions
8. Observations
9. Source
10. Visual Diagram

If the user asks for files, create or update a solution-scoped `markdown/<solution-slug>/` documentation folder under the active client folder and use one detail page per flow plus an index. When a visual diagram is included, also create a matching SVG image file and link it from the Markdown.

## Workflow

1. Identify the environment and client folder.
   - Prefer the active client folder under `Assurance/client-folder/<client-name>`.
   - When launched through the local Assurance app, use the selected client and solution as the run scope.
   - Load Dataverse connection values from that client's `.env` without printing secrets.
   - If the environment uses Windows Credential Manager for the client secret, read it in memory only.

2. Collect flow inventory.
   - Use `mcp-pp-cli --json --no-cache flow list --max 500` for normal inventories.
   - For solution-scoped documentation, use solution component metadata to include only workflow components from the selected solution.
   - Add `--include-system`, `--include-customer-insights`, or `--include-copilot-sales` when the user asks for all deployed or system flows.
   - Use flow names or IDs to narrow the scope when the user asks about a specific flow.

3. Collect definitions.
   - Start with `mcp-pp-cli --json --no-cache flow definition --summary <flow-id>`.
   - Fetch the full definition when summaries do not expose variables, connection references, nested actions, runAfter dependencies, or diagram detail.
   - Treat raw workflow JSON as source data. Do not embed large raw JSON blobs unless the user explicitly asks.

4. Extract the required sections.
   - Metadata: flow name, ID, state, managed/unmanaged, owner, created/modified timestamps, modified by, primary entity, description.
   - Trigger Info: trigger name, type, kind, recurrence schedule, webhook/request trigger details, table/entity trigger, and trigger conditions where available.
   - Integration Details: Dataverse tables, custom APIs, HTTP calls, request/response interfaces, child flows, external services, and connector operations.
   - Variables Used: initialize, set, append, increment, decrement, compose-as-variable, and variable references. Include type, initial/default value if safe, and purpose inferred from usage.
   - Connections Used: connection references, connector names, connector IDs, authentication mode when visible, and which actions use each connection.
   - Control Flow: conditions, switch cases, loops, scopes, waits/delays, retries, parallel branches, runAfter dependencies, terminate actions, and error paths.
   - Actions: action name, type, connector/operation, important inputs/outputs, table/API touched, dependency, and short purpose.
   - Observations: risks, missing error handling, inactive/draft state, managed solution ownership, long waits, polling schedules, unclear dependencies, and opportunities to document or test.
   - Source: commands or source files used, generation date, environment/client, and whether full or summary definitions were used.
   - Visual Diagram: Mermaid flowchart showing trigger, main action sequence, branches, loops, waits, integrations, responses, and terminations, followed by a linked SVG image of the same diagram.

## Diagram Rules

Use Mermaid `flowchart TD` by default. Keep labels short and readable. Include both forms in Markdown:

1. An editable Mermaid code block.
2. A linked SVG image file, normally `../diagrams/<flow-slug>.svg` from a flow detail page.

- Use one node for the trigger.
- Use rectangle nodes for standard actions.
- Use diamond nodes for conditions and switches.
- Use grouped subgraphs for loops, scopes, or parallel branches when helpful.
- Label branch edges `Yes`, `No`, or with the case name when known.
- Show external integrations with connector/API names.
- Redact secrets, tokens, tenant details, endpoint keys, and credential values.
- If the flow is large, diagram the primary path and the major branches instead of every low-value variable step.
- Keep Mermaid and SVG labels consistent.
- Prefer rendering Mermaid to SVG when a Mermaid rendering tool is available. If not available, create a simple standalone SVG directly from the same diagram structure.
- Place generated SVG files in a sibling `diagrams/` folder for the documentation set.

Example:

```mermaid
flowchart TD
  T["Trigger: Recurrence"] --> A["Dataverse: List rows"]
  A --> C{"Rows found?"}
  C -- "Yes" --> L["Apply to each row"]
  L --> U["Dataverse: Update row"]
  C -- "No" --> E["End"]
```

Then include the SVG image:

```markdown
![Flow diagram](../diagrams/example-flow.svg)
```

## Markdown File Pattern

When creating files, prefer:

```text
client-folder/<client>/markdown/
  <solution-slug>/
    README.md
    flows.md
    diagrams/<flow-slug>.svg
    diagrams/mermaid/<flow-slug>.mmd
    diagrams/figjam/<flow-slug>.figjam.svg
    flows/<flow-slug>.md
```

Use lowercase slug filenames. Keep relative links working from the solution README, inventory file, and each flow detail page.

Use `references/flow-report-template.md` when a reusable report skeleton is useful.
