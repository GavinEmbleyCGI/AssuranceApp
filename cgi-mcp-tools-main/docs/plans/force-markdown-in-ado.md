# Plan: Aggressive Markdown Format for ADO Work Items

**Status**: COMPLETED
**Created**: 2026-01-15
**Completed**: 2026-01-15
**Branch**: `release/26.0`

## Implementation Progress

- [x] 1. Add turndown dependency
- [x] 2. Create html-converter.ts
- [x] 3. Export LARGE_TEXT_FIELDS constant
- [x] 4. Add setFieldsToMarkdownFormat method
- [x] 5. Modify createWorkItem for auto-markdown
- [x] 6. Modify update-work-item tool
- [x] 7. Create autoConvertFieldsToMarkdown helper
- [x] 8. Modify sync-work-item-to-file
- [x] 9. Modify sync-work-item-from-file
- [x] 10. Modify task sync tools
- [x] 11. Update check-work-item-markdown response
- [x] 12. Build and verify

---

## Goal

Make markdown the default for ALL ADO work item operations:

1. **CREATE**: New items always use markdown format
2. **PULL**: Auto-convert HTML fields to markdown before pulling
3. **PUSH**: Auto-convert HTML fields to markdown when pushing
4. **Flag**: Optional `skipAutoConvert` flag (must be explicitly requested by user)

## Background

Azure DevOps supports markdown format for large text fields (Description, Acceptance Criteria, etc.) via the `/multilineFieldsFormat/{field}` API path. See: https://devblogs.microsoft.com/devops/markdown-support-arrives-for-work-items/

**Key insight**: Conversion is one-way (HTML→Markdown is irreversible). This is desirable for our use case.

---

## Write Operations Coverage

| Tool | Current Behavior | New Behavior |
|------|------------------|--------------|
| `create-work-item` | No format set | ✅ Auto-set markdown format for large text fields |
| `update-work-item` | Pass-through | ✅ Auto-inject format ops when updating large text fields |
| `sync-work-item-from-file` | Skips HTML fields | ✅ Auto-convert + set format |
| `sync-tasks-from-file` | No format set | ✅ Auto-set markdown for new tasks |
| `add-work-item-comment` | Has own format handling | No change (uses `AZUREDEVOPS_COMMENT_FORMAT`) |
| Wiki tools | Already markdown | No change |
| PR tools | Different API | No change |

---

## Implementation

### 1. Add Dependency: `turndown` for HTML-to-Markdown Conversion

**File**: `packages/azure-devops/package.json`

```bash
cd packages/azure-devops
npm install turndown --save
npm install @types/turndown --save-dev
```

---

### 2. Create HTML-to-Markdown Converter

**New File**: `packages/azure-devops/src/sync/html-converter.ts`

```typescript
import TurndownService from 'turndown';

const turndown = new TurndownService({
  headingStyle: 'atx',        // Use # style headings
  bulletListMarker: '-',      // Use - for lists
  codeBlockStyle: 'fenced',   // Use ``` for code blocks
});

/**
 * Convert HTML content to Markdown
 * Used for auto-converting ADO HTML fields to markdown format
 */
export function htmlToMarkdown(html: string): string {
  if (!html?.trim()) return '';
  return turndown.turndown(html).trim();
}
```

---

### 3. Export Large Text Field Names Constant

**File**: `packages/azure-devops/src/sync/html-detection.ts`

Add at top of file:

```typescript
/**
 * Large text fields that support markdown format in Azure DevOps
 */
export const LARGE_TEXT_FIELDS = [
  'System.Description',
  'Microsoft.VSTS.Common.AcceptanceCriteria',
  'Microsoft.VSTS.TCM.ReproSteps',
] as const;

/**
 * Get all large text fields including custom ones from config
 */
export function getAllLargeTextFields(): string[] {
  const config = getAdditionalFieldConfig();
  return [
    ...LARGE_TEXT_FIELDS,
    config.howToTest,
    config.deploymentInformation,
    config.predeploymentSteps,
    config.postdeploymentSteps,
  ];
}
```

---

### 4. Add `setFieldToMarkdown` Method to AzureDevOpsService

**File**: `packages/azure-devops/src/AzureDevOpsService.ts`

Add new method after `updateWorkItem()` (around line 870):

```typescript
/**
 * Set work item field(s) to markdown format.
 * This is IRREVERSIBLE - once set to markdown, cannot revert to HTML.
 *
 * @param project - Project name
 * @param workItemId - Work item ID
 * @param fields - Array of field names to convert (e.g., ['System.Description'])
 */
async setFieldsToMarkdownFormat(
  project: string,
  workItemId: number,
  fields: string[]
): Promise<void> {
  if (!this.config.enableWorkItemWrite) {
    throw new Error('Work item write operations are disabled. Set AZUREDEVOPS_ENABLE_WORK_ITEM_WRITE=true to enable.');
  }

  const patchOperations = fields.map(field => ({
    op: 'add',
    path: `/multilineFieldsFormat/${field}`,
    value: 'Markdown'
  }));

  await this.updateWorkItem(project, workItemId, patchOperations);
}
```

---

### 5. Modify `createWorkItem` - Always Set Markdown Format

**File**: `packages/azure-devops/src/AzureDevOpsService.ts` (lines 878-945)

Add import at top:
```typescript
import { LARGE_TEXT_FIELDS } from './sync/html-detection';
```

After line 904 (after `Object.keys(fields).forEach`), add:

```typescript
// Auto-set markdown format for large text fields that are being set
for (const field of LARGE_TEXT_FIELDS) {
  if (fields[field] !== undefined) {
    patchOperations.push({
      op: 'add',
      path: `/multilineFieldsFormat/${field}`,
      value: 'Markdown'
    });
  }
}
```

---

### 6. Modify `update-work-item` - Auto-Inject Format Operations

**File**: `packages/azure-devops/src/index.ts` (lines 834-873)

The `update-work-item` tool is currently a pure pass-through. Modify it to auto-inject markdown format operations when updating large text fields.

**Add `skipAutoConvert` parameter:**
```typescript
skipAutoConvert: z.boolean().optional().describe(
  "Skip automatic markdown format injection. Only use when explicitly requested. Default: false"
),
```

**Add auto-inject logic before calling service:**
```typescript
async ({ project, workItemId, patchOperations, skipAutoConvert }: any) => {
  try {
    const service = getAzureDevOpsService();

    // Auto-inject markdown format operations for large text fields
    let finalOperations = [...patchOperations];

    if (!skipAutoConvert) {
      // Find large text fields being updated
      const largeTextFieldsBeingUpdated = patchOperations
        .filter((op: any) => op.path?.startsWith('/fields/'))
        .map((op: any) => op.path.replace('/fields/', ''))
        .filter((field: string) => LARGE_TEXT_FIELDS.includes(field));

      if (largeTextFieldsBeingUpdated.length > 0) {
        // Fetch current work item to check field formats
        const currentWorkItem = await service.getWorkItem(project, workItemId);
        const currentFields = currentWorkItem.fields || {};

        for (const field of largeTextFieldsBeingUpdated) {
          const currentValue = currentFields[field];

          // If field is currently HTML, or we're setting new content, ensure markdown format
          // Check if format operation already exists
          const hasFormatOp = finalOperations.some(
            (op: any) => op.path === `/multilineFieldsFormat/${field}`
          );

          if (!hasFormatOp) {
            // Add format operation to ensure markdown
            finalOperations.push({
              op: 'add',
              path: `/multilineFieldsFormat/${field}`,
              value: 'Markdown'
            });
          }
        }
      }
    }

    const result = await service.updateWorkItem(project, workItemId, finalOperations);
    // ... rest of handler
```

**Key behavior:**
- Scans incoming patch operations for large text field updates
- Auto-injects `/multilineFieldsFormat/{field}` = `'Markdown'` for each
- Does NOT convert existing HTML content (that's the caller's responsibility)
- Just ensures the format is set to markdown going forward

---

### 7. Create Auto-Convert Helper Function (for sync tools)

**File**: `packages/azure-devops/src/sync/html-converter.ts` (add to existing file)

```typescript
import { isHtmlContent } from './html-detection';

/**
 * Auto-convert HTML fields to markdown in ADO
 *
 * @param service - Azure DevOps service instance
 * @param project - Project name
 * @param workItemId - Work item ID
 * @param currentFields - Current field values from ADO
 * @param fieldsToCheck - Fields to check and convert if HTML
 * @returns Array of field names that were converted
 */
export async function autoConvertFieldsToMarkdown(
  service: any,  // AzureDevOpsService - avoid circular import
  project: string,
  workItemId: number,
  currentFields: Record<string, any>,
  fieldsToCheck: string[]
): Promise<string[]> {
  const patchOperations: any[] = [];
  const convertedFields: string[] = [];

  for (const field of fieldsToCheck) {
    const content = currentFields[field];
    if (content && isHtmlContent(content)) {
      const markdownContent = htmlToMarkdown(content);

      // Update content with converted markdown
      patchOperations.push({
        op: 'replace',
        path: `/fields/${field}`,
        value: markdownContent
      });

      // Set format to markdown
      patchOperations.push({
        op: 'add',
        path: `/multilineFieldsFormat/${field}`,
        value: 'Markdown'
      });

      convertedFields.push(field);
    }
  }

  if (patchOperations.length > 0) {
    await service.updateWorkItem(project, workItemId, patchOperations);
  }

  return convertedFields;
}
```

---

### 8. Modify `sync-work-item-to-file` - Auto-Convert on Pull

**File**: `packages/azure-devops/src/index.ts`

**Add import:**
```typescript
import { autoConvertFieldsToMarkdown } from './sync/html-converter';
import { LARGE_TEXT_FIELDS } from './sync/html-detection';
```

**Add `skipAutoConvert` parameter** to tool schema (around line 1192):
```typescript
skipAutoConvert: z.boolean().optional().describe(
  "Skip automatic HTML-to-markdown conversion. Only use when explicitly requested by user. Default: false (auto-convert enabled)"
),
```

**Replace skip logic** (lines 1254-1265) with:

```typescript
const formats = checkFieldFormats(workItem);
if (!formats.ready) {
  if (skipAutoConvert) {
    // User explicitly requested to skip conversion
    const htmlFields = [];
    if (formats.description === 'html') htmlFields.push('Description');
    if (formats.acceptanceCriteria === 'html') htmlFields.push('Acceptance Criteria');
    skipped.push({
      id: workItemId,
      reason: `HTML fields: ${htmlFields.join(', ')}. skipAutoConvert=true, skipping.`,
    });
    continue;
  }

  // Auto-convert HTML fields to markdown in ADO
  const fieldsToConvert: string[] = [];
  if (formats.description === 'html') fieldsToConvert.push('System.Description');
  if (formats.acceptanceCriteria === 'html') fieldsToConvert.push('Microsoft.VSTS.Common.AcceptanceCriteria');

  try {
    const converted = await autoConvertFieldsToMarkdown(
      service,
      project,
      workItemId,
      workItem.fields,
      fieldsToConvert
    );
    console.error(`Auto-converted ${converted.length} HTML field(s) to markdown for work item #${workItemId}`);

    // Re-fetch work item with converted content
    workItem = await service.getWorkItem(project, workItemId);
  } catch (convertError: any) {
    skipped.push({
      id: workItemId,
      reason: `Failed to auto-convert HTML: ${convertError.message}`,
    });
    continue;
  }
}
```

---

### 9. Modify `sync-work-item-from-file` - Auto-Convert on Push

**File**: `packages/azure-devops/src/sync/markdown-serializer.ts`

**Add import:**
```typescript
import { htmlToMarkdown } from './html-converter';
```

**Update `buildPatchOperations` signature** (line 408):
```typescript
export function buildPatchOperations(
  parsed: ParsedWorkItemFile,
  currentWorkItem: any,
  skipAutoConvert: boolean = false  // NEW PARAMETER
): { operations: any[]; skippedFields: string[]; convertedFields: string[] }
```

**Replace Description handling** (around lines 427-437):
```typescript
// Check Description
const currentDescription = currentFields['System.Description'] || '';
if (isHtmlContent(currentDescription)) {
  if (skipAutoConvert) {
    skippedFields.push('Description (HTML in ADO - skipAutoConvert=true)');
  } else {
    // Auto-convert: push our markdown content and set format
    operations.push({
      op: currentDescription ? 'replace' : 'add',
      path: '/fields/System.Description',
      value: parsed.description,
    });
    operations.push({
      op: 'add',
      path: '/multilineFieldsFormat/System.Description',
      value: 'Markdown'
    });
    convertedFields.push('Description');
  }
} else if (parsed.description !== currentDescription) {
  operations.push({
    op: currentDescription ? 'replace' : 'add',
    path: '/fields/System.Description',
    value: parsed.description,
  });
}
```

**Apply same pattern to Acceptance Criteria and additional fields.**

**Update tool handler** in `index.ts` to pass `skipAutoConvert` parameter.

---

### 10. Modify Task Sync Tools

**File**: `packages/azure-devops/src/index.ts`

**sync-tasks-to-file** (lines 1697+): Add `skipAutoConvert` param, auto-convert HTML task descriptions.

**sync-tasks-from-file** (lines 1854-1873): When creating NEW tasks, add format operation:

```typescript
// After creating task
const createdTask = await service.createWorkItem(project, 'Task', fields, parentId);

// Set description field to markdown format if it has content
if (fields['System.Description']) {
  try {
    await service.setFieldsToMarkdownFormat(project, createdTask.id, ['System.Description']);
  } catch (formatError) {
    console.error(`Warning: Could not set markdown format for task #${createdTask.id}: ${formatError}`);
  }
}
```

---

### 11. Update `check-work-item-markdown` Tool Response

**File**: `packages/azure-devops/src/index.ts` (around line 1560)

Update response to indicate auto-conversion is available:

```typescript
const result = {
  workItemId,
  formats: {
    description: formats.description,
    acceptanceCriteria: formats.acceptanceCriteria,
    additionalFields: formats.additionalFields,
  },
  ready: formats.ready,
  autoConvertAvailable: true,  // NEW
  message: formats.ready
    ? 'All fields are markdown format - ready to sync'
    : `HTML fields detected. Will be auto-converted to markdown on sync (unless skipAutoConvert=true).`,
  warnings: formats.warnings,
};
```

---

## Files to Modify Summary

| File | Changes |
|------|---------|
| `packages/azure-devops/package.json` | Add `turndown` + `@types/turndown` |
| `packages/azure-devops/src/sync/html-converter.ts` | **NEW FILE** - HTML→Markdown conversion |
| `packages/azure-devops/src/sync/html-detection.ts` | Export `LARGE_TEXT_FIELDS` constant |
| `packages/azure-devops/src/AzureDevOpsService.ts` | Add format ops to `createWorkItem()`, add `setFieldsToMarkdownFormat()` |
| `packages/azure-devops/src/index.ts` | Update all sync tools with auto-convert logic + `skipAutoConvert` param |
| `packages/azure-devops/src/sync/markdown-serializer.ts` | Update `buildPatchOperations()` with format conversion |
| `packages/azure-devops/src/sync/task-serializer.ts` | Handle HTML task descriptions |

---

## Verification Steps

### 1. Create work item via tool
```
create-work-item(project, "User Story", { "System.Description": "# Test\nMarkdown content" })
```
→ Open in ADO, verify Description field shows markdown editor (not HTML)

### 2. Pull HTML work item
```
sync-work-item-to-file(project, [htmlWorkItemId])
```
→ Should auto-convert HTML to markdown in ADO, then pull
→ Verify ADO field is now markdown format
→ Verify local file has clean markdown content

### 3. Push to HTML work item
```
sync-work-item-from-file(project, [htmlWorkItemId])
```
→ Should update content AND set format to markdown
→ Verify field is now markdown in ADO

### 4. Create new task via sync
```
# Edit tasks file to add NEW TASK with description
sync-tasks-from-file(project, [parentId])
```
→ Verify new task description is markdown format in ADO

### 5. Update work item via update-work-item tool
```
update-work-item(project, workItemId, [
  { op: 'replace', path: '/fields/System.Description', value: '# New Content' }
])
```
→ Should auto-inject `/multilineFieldsFormat/System.Description` = `'Markdown'`
→ Verify field is markdown format in ADO

### 6. Explicit skip (user-requested)
```
sync-work-item-to-file(project, [htmlWorkItemId], skipAutoConvert: true)
```
→ Should skip HTML items (old behavior), not convert

---

## Risk Mitigation

1. **Irreversible conversion**: Markdown format cannot be reverted to HTML. This is intentional - we want markdown everywhere.

2. **Content fidelity**: `turndown` handles most HTML well. Complex tables or custom formatting may lose some fidelity. The conversion preserves semantic meaning.

3. **API compatibility**: The `/multilineFieldsFormat/` path is documented for ADO API v7.0+. We use v7.1.

4. **Backward compatibility**: The `skipAutoConvert` flag provides escape hatch for edge cases where user explicitly doesn't want conversion.

---

## Environment Variables

No new environment variables required. The feature uses existing:
- `AZUREDEVOPS_ENABLE_WORK_ITEM_WRITE=true` (required for any write operations)
