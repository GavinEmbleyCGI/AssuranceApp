# Fix: sync-work-item-from-file fails to create new work items

**Date:** 2026-02-24
**Package:** `@mcp-consultant-tools/azure-devops`
**Severity:** High (core workflow broken)
**Status:** Implemented (pending beta test)

## Bug Summary

`sync-work-item-from-file` fails with HTTP 400 when processing `new_*.md` files for creation. The ADO API returns:

```
"The type changed without a value. Please provide a valid value."
```

The error occurs regardless of frontmatter content (tested with full, minimal, with/without type field). The same content succeeds when created via `create-work-item` tool.

## Code Path Analysis

### Both tools share the same creation method

```
sync-work-item-from-file
  → SyncService.syncWorkItemsFromFile()          [sync-service.ts:184]
    → parseNewWorkItemMarkdown(content)           [markdown-serializer.ts:608]
    → buildNewWorkItemFields(parsed, parent)      [markdown-serializer.ts:699]
    → WorkItemService.createWorkItem(project, type, fields, parentId)  [work-item-service.ts:300]

create-work-item
  → WorkItemService.createWorkItem(project, type, fields, parentId)    [work-item-service.ts:300]
```

Both call `WorkItemService.createWorkItem()` which:
1. Builds patch operations from `fields` dict (line 319-325)
2. Adds `multilineFieldsFormat` operations for large text fields (lines 327-336)
3. Adds parent relation if `parentId` provided (lines 338-348)
4. Sends PATCH to `${project}/_apis/wit/workitems/$${workItemType}` (line 360)

### Key finding: `System.WorkItemType` is NOT in the patch operations

Contrary to the initial hypothesis in the bug report, `buildNewWorkItemFields()` does NOT include `System.WorkItemType` in the fields dict. The type goes in the URL path (correct for ADO API). The patch operations only contain:

- `System.Title` (always)
- `System.State` (always, defaults to "New")
- `System.Description` (if non-empty)
- `Microsoft.VSTS.Common.AcceptanceCriteria` (if non-empty)
- `Microsoft.VSTS.Scheduling.StoryPoints` (if provided)
- `Custom.MoSCoW` (if provided)
- `System.Tags` (if provided)
- `System.AreaPath` (from frontmatter or inherited from parent)
- `System.IterationPath` (from frontmatter or inherited from parent)
- Additional custom fields (howToTest, deployment fields - if provided)

## Root Cause

### Custom fields not valid during work item CREATION (CONFIRMED)

User friction note confirms: custom fields like `Custom.Deploymentinformation` and `Custom.MoSCoW` **cannot be set during work item creation** via the ADO API. ADO produces the confusing error "The type changed without a value" instead of a clear rejection.

**Why this affects `sync-work-item-from-file` but not `create-work-item`:**

- `create-work-item` receives a raw `fields` dict from the caller -- the user only passes standard fields (Title, Description, etc.).
- `sync-work-item-from-file` uses `parseNewWorkItemMarkdown()` + `buildNewWorkItemFields()` which automatically extract **body sections** from the markdown file, not just frontmatter. Even when the user "minimized the frontmatter", the markdown body likely still contained:
  - `# Deployment Information` section (extracted at `markdown-serializer.ts:683`)
  - `# How to Test` section (extracted at `markdown-serializer.ts:674`)
  - `# Predeployment Steps` / `# Postdeployment Steps` sections
  - `moscow` in frontmatter

These get mapped to custom ADO fields:
  - `Custom.Deploymentinformation` (or env override)
  - `Custom.Howtotest` (or env override)
  - `Custom.7519d1bc-...` (predeployment, GUID-based)
  - `Custom.abd6763f-...` (postdeployment, GUID-based)
  - `Custom.MoSCoW`

The ADO API rejects these custom fields during creation with HTTP 400.

### Contributing factors (lower priority, fix opportunistically)

#### A. `multilineFieldsFormat` operations on creation

When description or AC are present, `createWorkItem` adds `/multilineFieldsFormat/...` operations alongside the field values. These format directives might not be valid during work item CREATION (only during update). The `create-work-item` tool passes raw fields, so if the user didn't include Description/AC, no format ops would be generated.

#### B. YAML parsing of backslash paths

The custom YAML parser (`parseFrontmatter`) doesn't handle `\\` escape sequences in quoted strings. `areaPath: "Project\\Area"` produces `Project\\Area` (double backslash) instead of `Project\Area` (single). While this would cause an "area path not found" error rather than the reported error, it contributes to confusing behavior.

#### C. URL encoding of work item type

The `workItemType` is not URL-encoded in the creation endpoint: `$${workItemType}` -> `$User Story` (with literal space). While axios handles this, it's fragile.

## Proposed Fix

### Primary fix: Two-phase creation (create then update custom fields)

**Strategy:** Split work item creation into two steps:
1. **Create** with only standard ADO fields (Title, Description, AC, Tags, AreaPath, IterationPath, StoryPoints)
2. **Update** with custom fields (MoSCoW, HowToTest, DeploymentInformation, Pre/Postdeployment) as a follow-up PATCH

### File: `packages/azure-devops/src/sync/markdown-serializer.ts`

**`buildNewWorkItemFields()` (line 699):**
- Split return into two objects: `{ standardFields, customFields }`
- Standard fields: System.Title, System.State, System.Description, Microsoft.VSTS.Common.AcceptanceCriteria, Microsoft.VSTS.Scheduling.StoryPoints, System.Tags, System.AreaPath, System.IterationPath
- Custom fields: Custom.MoSCoW, Custom.Howtotest, Custom.Deploymentinformation, GUID-based pre/post deployment fields
- Alternative simpler approach: just exclude custom fields from creation entirely and log a warning that they'll be set on the next `sync-work-item-from-file` (update) call

### File: `packages/azure-devops/src/services/sync-service.ts`

**`syncWorkItemsFromFile()` (line 184, create path):**
- After successful `createWorkItem()`, immediately follow with an `updateWorkItem()` call to set the custom fields
- OR: separate `buildNewWorkItemFields` into create-safe fields and update-only fields

### File: `packages/azure-devops/src/services/work-item-service.ts`

**`createWorkItem()` (line 300):**
- URL-encode `workItemType`: `encodeURIComponent(workItemType)` in URL path
- Add error logging to capture the exact request body on failure for debugging

### File: `packages/azure-devops/src/sync/markdown-serializer.ts`

**`parseYamlValue()` (line 148):**
- Handle `\\` escape in quoted strings: add `.replace(/\\\\/g, '\\')`

## Implementation Approach

```typescript
// In sync-service.ts, the create path becomes:

// Step 1: Create with standard fields only
const { standardFields, customFields } = buildNewWorkItemFields(parsed, parentWorkItem);

const createdWorkItem = await this.workItemService.createWorkItem(
  project,
  parsed.frontmatter.type || 'User Story',
  standardFields,  // Only standard fields
  parsed.frontmatter.parent
);

// Step 2: Update with custom fields if any
if (Object.keys(customFields).length > 0) {
  const customOps = Object.entries(customFields).map(([field, value]) => ({
    op: 'add',
    path: `/fields/${field}`,
    value,
  }));
  await this.workItemService.updateWorkItem(project, createdWorkItem.id, customOps);
}
```

## Testing

1. Create new work item via `sync-work-item-from-file` with minimal frontmatter (just title + parent)
2. Create new work item with full frontmatter including moscow, areaPath, iterationPath, tags
3. Create new work item with body sections: Description, AC, Deployment Information, How to Test
4. Create standalone work item (no parent)
5. Verify `create-work-item` still works unchanged
6. Verify existing work item UPDATE via `sync-work-item-from-file` still works
7. Verify custom fields ARE set after creation (via the follow-up update)

## Files Involved

| File | Lines | What |
|------|-------|------|
| `packages/azure-devops/src/sync/markdown-serializer.ts` | 148, 699-772 | YAML parser, field builder (split into standard/custom) |
| `packages/azure-devops/src/services/work-item-service.ts` | 300-373 | createWorkItem (add URL encoding, error logging) |
| `packages/azure-devops/src/services/sync-service.ts` | 184-245 | sync orchestration (add two-phase create) |
| `packages/azure-devops/src/sync/html-detection.ts` | 59-68 | getAllLargeTextFields (reference for which fields are custom) |
