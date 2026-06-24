# Dynamic Annotation-Driven ADO Sync

**Date:** 2026-04-24
**Branch target:** `release/30.0`
**Package:** `packages/azure-devops`
**Status:** Design — awaiting approval

---

## 1. Problem

Adding new ADO fields to the markdown sync (e.g. `Custom.ConsultancyProcess`, `Custom.ACProgress`, `Custom.AgenticData` on User Stories; `Custom.AgenticData` on Bugs) currently requires TypeScript changes because every field name, frontmatter key, and body section heading is hardcoded.

Current state (confirmed by code inspection):

- `packages/azure-devops/src/sync/markdown-serializer.ts:11-34` — `WorkItemFrontmatter` and `AdditionalFields` are fixed interfaces.
- `markdown-serializer.ts:184-264` — `workItemToMarkdown()` explicitly reads a whitelist of fields.
- `markdown-serializer.ts:377-383` — `RECOGNIZED_SECTIONS` is a fixed array; unknown headings are silently dropped.
- `markdown-serializer.ts:459-627` — `buildPatchOperations()` hand-crafts one diff per known field.
- `markdown-serializer.ts:797-872` — `buildNewWorkItemFields()` has the same hardcoded shape.
- `html-detection.ts:15-33` — `getAdditionalFieldConfig()` supports exactly four envvar-configurable extras.
- **No bug-specific sync path exists.** Bugs currently serialize their body as `System.Description`, which is the wrong field — bugs use `Microsoft.VSTS.TCM.ReproSteps`.

Goal: support arbitrary text fields on any work item type (User Story, Task, Bug, Feature, Epic) with **zero code change per new field**.

---

## 2. Design Overview

**Core idea:** the markdown file declares which ADO fields it syncs. The sync engine becomes a generic pass-through driven by annotations in the file itself.

Two mechanisms, one for each kind of field:

### 2.1 Frontmatter = short / scalar fields

YAML keys in frontmatter are **ADO reference names** (optionally via friendly aliases). Any key present is synced; any key absent is ignored. No whitelist.

```yaml
---
# Sync metadata (reserved keys — not ADO fields)
id: 75073
type: Bug
project: RTPI
lastSyncedRevision: 12
lastSyncedAt: 2026-04-24T14:30:00Z

# Reserved-key aliases (friendly shortcuts, resolve to refnames internally)
title: "Cannot save view when column is removed"
state: Active
assignedTo: klemens@smartimpactuk.com

# Raw refname keys (always work)
System.AreaPath: "RTPI\\Frontend"
System.IterationPath: "RTPI\\Sprint 42"
Microsoft.VSTS.Common.Priority: 2
Microsoft.VSTS.Common.Severity: "2 - High"
Custom.ConsultancyProcess: "Discovery"
Custom.ACProgress: "Draft"
---
```

**Reserved keys** (never sent to ADO):
`id`, `type`, `project`, `parent`, `lastSyncedRevision`, `lastSyncedAt`, `url`

**Alias table** (lives in `field-aliases.ts`, extensible via env var):

| Alias | Resolves to |
|-------|-------------|
| `title` | `System.Title` |
| `state` | `System.State` |
| `assignedTo` | `System.AssignedTo` |
| `areaPath` | `System.AreaPath` |
| `iterationPath` | `System.IterationPath` |
| `tags` | `System.Tags` |
| `priority` | `Microsoft.VSTS.Common.Priority` |
| `severity` | `Microsoft.VSTS.Common.Severity` |
| `storyPoints` | `Microsoft.VSTS.Scheduling.StoryPoints` |
| `remainingWork` | `Microsoft.VSTS.Scheduling.RemainingWork` |
| `effort` | `Microsoft.VSTS.Scheduling.Effort` |
| `moscow` | `Custom.MoSCoW` |

Resolution: alias lookup first; fallback to key as-is (treated as a refname).

### 2.2 Body sections = long / HTML text fields

Each `##` heading that syncs to ADO carries an HTML comment naming the target refname. The comment MUST be the first non-empty line after the heading.

```markdown
## Description
<!-- ado-field: System.Description -->

Body content here. Markdown on disk, HTML on the wire.

## Acceptance Criteria
<!-- ado-field: Microsoft.VSTS.Common.AcceptanceCriteria -->

- Given...
- When...
- Then...

## Agentic Data
<!-- ado-field: Custom.AgenticData -->

Arbitrary agent-written markdown.
```

Rules:

- Section content = everything between the heading and the next `##` heading (or EOF).
- Sections **without** `<!-- ado-field: X -->` are **local-only notes** — preserved in the file across round-trips but never pushed to ADO.
- If two sections target the same refname, they are concatenated with a blank line (rare; deterministic).
- HTML comments are invisible in VS Code, GitHub, Obsidian, and every markdown renderer I've tested — no visual noise.

### 2.3 Templates per work-item type

Built-in templates ship with the package as plain markdown files in `packages/azure-devops/src/sync/templates/`. They're loaded at runtime and used by `create-work-item-file` / `sync-work-item-to-file` (for new files).

**Template: `user-story.md`**

```markdown
---
type: User Story
state: New
title: ""
areaPath: "{{project}}"
iterationPath: "{{project}}"
moscow: Must
Custom.ConsultancyProcess: ""
Custom.ACProgress: ""
---

## Description
<!-- ado-field: System.Description -->



## Acceptance Criteria
<!-- ado-field: Microsoft.VSTS.Common.AcceptanceCriteria -->



## Agentic Data
<!-- ado-field: Custom.AgenticData -->


```

**Template: `bug.md`**

```markdown
---
type: Bug
state: New
title: ""
severity: "3 - Medium"
priority: 2
areaPath: "{{project}}"
iterationPath: "{{project}}"
---

## Repro Steps
<!-- ado-field: Microsoft.VSTS.TCM.ReproSteps -->



## System Info
<!-- ado-field: Microsoft.VSTS.TCM.SystemInfo -->



## Agentic Data
<!-- ado-field: Custom.AgenticData -->


```

**Template: `task.md`**

```markdown
---
type: Task
state: New
title: ""
remainingWork: 0
effort: 0
---

## Description
<!-- ado-field: System.Description -->


```

Feature/Epic templates follow the same shape (Description + AC + Agentic Data).

**Template override:** `MCP_ADO_SYNC_TEMPLATE_DIR` points at a user-controlled directory; if present, files there shadow the built-ins by filename.

**Template placeholders:** only `{{project}}` and `{{parent}}` are substituted at creation time. No Turing-complete templating.

### 2.4 Agent-facing contract

When asking an agent to write a new field, the instruction is:

> "Add a section `## Agentic Data` followed by `<!-- ado-field: Custom.AgenticData -->` on the next line. Put the content below."

Or for a frontmatter field:

> "Add `Custom.ConsultancyProcess: Discovery` to the frontmatter."

That's it. No code change, no new env var, no release.

---

## 3. Data Shapes

### 3.1 Replacement for `ParsedWorkItemFile`

```typescript
// packages/azure-devops/src/sync/markdown-serializer.ts (new)
export interface ParsedWorkItemFile {
  /** Sync metadata — reserved keys pulled from frontmatter */
  meta: {
    id: number | null;              // null for new_*.md files
    type: string;                   // "User Story" | "Bug" | "Task" | "Feature" | "Epic"
    project: string;
    parent?: number;
    lastSyncedRevision: number;
    lastSyncedAt: string;
    url?: string;
  };

  /** Map of ADO refname → scalar value, derived from frontmatter (aliases resolved) */
  fields: Record<string, string | number | boolean | string[]>;

  /** Map of ADO refname → markdown body, derived from annotated sections */
  bodyFields: Record<string, string>;

  /** Sections without an ado-field annotation — preserved but not synced */
  localOnlySections: Array<{ heading: string; content: string; position: number }>;

  /** Original file content for round-trip fidelity */
  rawContent: string;
}
```

`WorkItemFrontmatter` and `AdditionalFields` interfaces are **deleted**. Nothing downstream cares about their specific shape once the sync is generic.

### 3.2 Build/push data shape

```typescript
// Output of buildPatchOperations()
// Same JSON Patch array as today, but sourced from the generic field map.
// No change to the on-the-wire ADO API call.
```

---

## 4. Round-Trip Flow

### 4.1 Download (ADO → file)

`sync-work-item-to-file`:

1. Fetch work item → get the full field bag from ADO.
2. Resolve the template for `workItem.fields["System.WorkItemType"]`.
3. Build the file:
   - Frontmatter: reserved meta keys + every template frontmatter key that has a value in the ADO response + any fields the template doesn't mention but that exist on the item (optional — see decision D4).
   - Body: one `##` section per body-field in the template, in template order. HTML → markdown converted (reuses existing `html-converter.ts`).
4. If the file already exists, read it first and preserve all `localOnlySections` in their original positions.
5. Write.

### 4.2 Upload (file → ADO)

`sync-work-item-from-file`:

1. Read + parse → `ParsedWorkItemFile`.
2. Resolve frontmatter aliases → `fields` map keyed by refname.
3. Extract annotated body sections → `bodyFields` map keyed by refname.
4. Merge: `final = { ...fields, ...bodyFields }`. (If the same refname appears in both, body wins — warning logged.)
5. Diff against the cached last-known state (by `lastSyncedRevision`):
   - Fetch current ADO state, compare each refname in `final` against it.
   - Only changed refnames go into the JSON Patch.
6. PATCH.
7. Update `lastSyncedRevision` + `lastSyncedAt` in the file.

### 4.3 New work item creation (`new_*.md`)

Same upload flow, but:
- No existing `id` → POST instead of PATCH.
- All fields in `final` are included (no diff).
- `parent` in `meta` → added as a relation on creation.
- File renamed to `{newId}.md` after success.

---

## 5. Migration — Legacy Files

Existing synced files have no `<!-- ado-field -->` annotations. We support both formats during the 30.x line.

### 5.1 Legacy detection

A file is "legacy" if:
- Its frontmatter uses the old fixed keys (`title`, `state`, `type` etc. without any refname-style keys), AND
- None of its `##` headings are followed by `<!-- ado-field: X -->`.

The old frontmatter keys (`title`, `state`, `assignedTo`, etc.) are in the alias table, so the **frontmatter just works** — aliases resolve them to the right refnames.

The body sections are the problem. Legacy behaviour:

| Legacy heading | Mapped to |
|----------------|-----------|
| `# Description` or `## Description` | `System.Description` (if type ≠ Bug) or `Microsoft.VSTS.TCM.ReproSteps` (if type = Bug — **fixes the current bug-Description bug**) |
| `# Repro Steps` or `## Repro Steps` | `Microsoft.VSTS.TCM.ReproSteps` |
| `# Acceptance Criteria` or `## Acceptance Criteria` | `Microsoft.VSTS.Common.AcceptanceCriteria` |
| `# How to Test` | `Custom.Howtotest` (envvar-configurable) |
| `# Deployment Information` | `Custom.Deploymentinformation` (envvar-configurable) |
| `# Predeployment Steps` | env configurable |
| `# Postdeployment Steps` | env configurable |

This list is wrapped in a `legacy-mappings.ts` module, used **only** when no annotations are found.

### 5.2 Auto-upgrade on next pull

When `sync-work-item-to-file` overwrites a legacy file, it emits the new annotated format. One git diff per file, user reviews, commits.

Controlled by `MCP_ADO_SYNC_LEGACY_MODE`:
- `auto` (default) — detect legacy, read legacy-style, **write** annotated-style. Seamless migration as files round-trip.
- `preserve` — detect legacy, read + write legacy. For orgs that can't migrate yet.
- `strict` — reject legacy files, force explicit migration. For a future major version.

### 5.3 Explicit migration CLI

```bash
mcp-ado-cli sync migrate docs/user-stories/1044.md
mcp-ado-cli sync migrate docs/user-stories/*.md
```

Rewrites legacy files in place with annotations. Idempotent. Dry-run with `--check`.

---

## 6. File-by-File Changes

### 6.1 New files

| File | Purpose |
|------|---------|
| `packages/azure-devops/src/sync/field-aliases.ts` | Alias table + `resolveRefname(key: string): string` |
| `packages/azure-devops/src/sync/annotation-parser.ts` | Extract annotated sections from markdown |
| `packages/azure-devops/src/sync/template-loader.ts` | Load built-in + override templates, apply placeholders |
| `packages/azure-devops/src/sync/legacy-mappings.ts` | Legacy heading → refname table (fallback only) |
| `packages/azure-devops/src/sync/templates/user-story.md` | Built-in template |
| `packages/azure-devops/src/sync/templates/bug.md` | Built-in template |
| `packages/azure-devops/src/sync/templates/task.md` | Built-in template |
| `packages/azure-devops/src/sync/templates/feature.md` | Built-in template |
| `packages/azure-devops/src/sync/templates/epic.md` | Built-in template |

### 6.2 Modified files

| File | Change |
|------|--------|
| `packages/azure-devops/src/sync/markdown-serializer.ts` | Rewrite `workItemToMarkdown`, `parseWorkItemFile`, `buildPatchOperations`, `buildNewWorkItemFields` to be generic. Delete `WorkItemFrontmatter`, `AdditionalFields`, `RECOGNIZED_SECTIONS`. Replace with `ParsedWorkItemFile` (new shape, same name). ~400 LoC rewrite, net similar size. |
| `packages/azure-devops/src/sync/html-detection.ts` | Delete `getAdditionalFieldConfig`, `AdditionalFieldConfig`, `AdditionalFieldFormats`, `ADDITIONAL_FIELD_DISPLAY_NAMES`. Keep `isHtmlContent`, `checkFieldFormats`, `getAllLargeTextFields` — but `getAllLargeTextFields` now reads from the loaded template(s), not the old additional-fields config. |
| `packages/azure-devops/src/sync/index.ts` | Export new modules. |
| `packages/azure-devops/src/tools/sync-tools.ts` | Wire template selection in `create-work-item-file`. Add `sync migrate` command plumbing. No structural change to tool shape. |
| `packages/azure-devops/src/cli/commands/sync-commands.ts` (or wherever sync CLI lives) | Add `migrate <path>` subcommand. |
| `packages/azure-devops/CLAUDE.md` | Replace the File Format sections with the new annotation-driven format. Add migration note. Update env-var table. |
| `docs/technical/AZURE_DEVOPS_TECHNICAL.md` | Update the Sync architecture section with the new model. |
| `docs/documentation/azure-devops.md` | Update if env vars change (the four `AZUREDEVOPS_SYNC_FIELD_*` vars get removed — breaking for existing setups; see D3). |
| `docs/release-notes/v30.0.0-beta.{next}.md` | Feature announcement. |
| `packages/azure-devops/package.json` | Include `src/sync/templates/*.md` in `files` array so they ship with the package. |

### 6.3 Deleted

- `getAdditionalFieldConfig` and its four envvar variables (`AZUREDEVOPS_SYNC_FIELD_HOW_TO_TEST`, `_DEPLOYMENT_INFO`, `_PREDEPLOY`, `_POSTDEPLOY`). Replaced by the template mechanism — users customize by shipping their own template instead.

This is a **breaking change for existing installs** relying on those env vars. See D3 below.

---

## 7. Bugs — Specific Behaviour

The `Bug` template uses `Microsoft.VSTS.TCM.ReproSteps` as its primary body field. This **fixes** the current bug where bugs sync their content to `System.Description` — that has been silently wrong since sync was introduced.

`Custom.AgenticData` on Bug 75073 works via the same mechanism as on User Stories: the template ships with an `## Agentic Data` section annotated for that refname. No bug-specific code path.

Legacy bug files (currently misusing `# Description` for repro steps) are handled by the type-aware legacy mapping (§5.1): on a legacy bug, `# Description` is mapped to `ReproSteps`, not `System.Description`. After the first pull post-upgrade, the file is rewritten with proper `## Repro Steps` + annotation.

---

## 8. Testing

### 8.1 Unit tests (new)

| Test file | Coverage |
|-----------|----------|
| `field-aliases.test.ts` | Alias resolution, unknown-key passthrough, envvar-extension |
| `annotation-parser.test.ts` | Happy path, missing annotation, annotation not on first line, nested headings, multi-section-same-refname, local-only sections |
| `template-loader.test.ts` | Each built-in template loads and parses; override directory shadows built-in; unknown type → fallback to generic |
| `legacy-mappings.test.ts` | Each legacy heading maps correctly; bug-type `# Description` → `ReproSteps`; non-bug `# Description` → `System.Description` |
| `markdown-serializer.test.ts` (rewrite) | Round-trip fidelity: fetch → write → parse → push → diff is empty; local-only sections preserved; new field added to frontmatter survives round trip |

### 8.2 Integration test

One end-to-end against a mock ADO client:
1. Fetch fixture work item (bug + story) including all custom fields
2. Serialize to file
3. Mutate three fields (one short scalar, one long body field, one custom field new to this test)
4. Push back
5. Assert JSON Patch contains exactly those three refnames

### 8.3 Manual verification plan

Against live ADO:

1. Pull story **52096** (RTPI) — verify `Custom.ConsultancyProcess`, `Custom.ACProgress`, `Custom.AgenticData` appear in frontmatter/body as configured.
2. Add content to `## Agentic Data` locally, push, verify in ADO web UI.
3. Pull bug **75073** — verify `## Repro Steps` populated from `Microsoft.VSTS.TCM.ReproSteps`, not `System.Description`.
4. Add content to `## Agentic Data` on the bug, push, verify.
5. Invent a new custom field in ADO (say `Custom.ReleaseTrain`), add `Custom.ReleaseTrain: Wave1` to the frontmatter of a pulled file, push, verify — proves **zero-code extensibility**.
6. Pull an existing legacy file (any story not touched since), verify it's upgraded to annotated format on write, diff shows semantic equivalence.

---

## 9. Release Notes Outline

`docs/release-notes/v30.0.0-beta.{next}.md`:

> **Dynamic ADO field sync**
>
> The ADO work-item sync now supports arbitrary text fields on any work-item type without code changes. Fields are declared inline in the markdown file — scalar fields as frontmatter keys (using ADO reference names or friendly aliases), body-text fields as `##` sections tagged with an `<!-- ado-field: RefName -->` comment.
>
> **Breaking:** The four `AZUREDEVOPS_SYNC_FIELD_*` env vars are removed. Users who customized those should instead ship a template override via `MCP_ADO_SYNC_TEMPLATE_DIR`. Migration notes in the package README.
>
> **Fixed:** Bugs now correctly sync their body content to `Microsoft.VSTS.TCM.ReproSteps`. Previously bugs silently wrote to `System.Description`.
>
> **Templates:** Built-in templates for User Story, Bug, Task, Feature, Epic. Override any template by pointing `MCP_ADO_SYNC_TEMPLATE_DIR` at a directory with matching filenames.
>
> **Migration:** Legacy files are auto-detected and upgraded to the annotated format on next pull. `mcp-ado-cli sync migrate <path>` migrates in place without fetching.

---

## 10. Decisions Needed Before Implementation

These are the only open questions. Answer them inline and I start coding.

**D1 — Annotation syntax.** `<!-- ado-field: REFNAME -->` or something shorter like `<!-- @REFNAME -->`? I prefer `ado-field:` for clarity and to avoid collisions with other markdown tooling. Accept or change?

**D2 — Alias seeding.** Ship with the 12-alias table in §2.1, or start pure-refname (`System.Title` everywhere, no aliases)? Aliases add ergonomic value but create a second way to spell the same thing. I recommend shipping the table — matches how humans think about the fields.

**D3 — Breaking change for the 4 legacy env vars.** Do we:
  - (a) Remove cleanly as proposed (breaking — users migrate to template override), OR
  - (b) Keep them as a one-more-release soft-deprecation (auto-build a template from the env vars if present, log a deprecation warning), then remove in 31.0?
  
  I lean (a) — beta line, small blast radius, and a template override is strictly more flexible. But (b) is friendlier to any downstream consumer we don't know about.

**D4 — Fields not in the template.** When ADO returns a field we don't have a template entry for (a custom field the admin added without updating our template), should the pull:
  - (a) Ignore it silently, OR
  - (b) Include it in frontmatter as a raw refname key with a comment `# Not in template — add to template to customize placement`?
  
  I lean (b) — discovery over omission.

**D5 — Template location and override strategy.** Built-in templates in `packages/azure-devops/src/sync/templates/` shipped via npm. Overrides via `MCP_ADO_SYNC_TEMPLATE_DIR` env var, filename match (e.g. `bug.md` in override dir replaces built-in `bug.md`). Accept, or do you want per-project (`.ado-templates/` in the repo root with auto-discovery)?

**D6 — Scope of this change.** I've kept this to sync-of-the-work-item-body. Out of scope in this plan: task sync (task-serializer.ts, 584 LoC — same annotation model would apply but it's a separate surface), comments sync, wiki sync. Agree or expand?

---

## 11. Effort Estimate

- Design + plan: done (this doc).
- Implementation: ~1 focused day of work (3 new modules, 1 rewritten module, 5 template files, unit + integration tests, docs).
- Manual verification against RTPI: ~30 min.
- Total: ~1 day end-to-end.
