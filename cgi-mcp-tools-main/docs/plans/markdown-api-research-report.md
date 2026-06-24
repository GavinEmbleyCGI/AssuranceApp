# Azure DevOps Markdown Format API - Research Report

## Date: 2026-01-15

## Objective
Implement "aggressive markdown" for ADO work items via REST API - automatically setting field format to Markdown when creating or updating work items.

## Source Documentation
- Microsoft Blog Post: https://devblogs.microsoft.com/devops/markdown-support-arrives-for-work-items/
- Feature released: July 2025 (rolled out in waves over 4-5 weeks)

## API Syntax (from Microsoft documentation)

```json
[
  {
    "op": "add",
    "path": "/fields/System.Description",
    "value": "# some markdown text"
  },
  {
    "op": "add",
    "path": "/multilineFieldsFormat/System.Description",
    "value": "Markdown"
  }
]
```

**Supported fields:**
- `System.Description`
- `Microsoft.VSTS.Common.AcceptanceCriteria`
- `Microsoft.VSTS.TCM.ReproSteps`
- Custom large text fields (e.g., `Custom.Howtotest`)

## Test Environment
- Organization: `smartimpactuk`
- Project: `RTPI`
- API Version: 7.1
- Test Date: 2026-01-15

## Experiments Conducted

### Test 1: Create Work Item with Format Operations
**Work Item:** #70899, #70972, #70993

**Request:** Create work item with both field value AND `/multilineFieldsFormat/{field}` operations in same PATCH request.

**Result:** FAILED - Work item created successfully, but format operations silently ignored. Fields remained HTML format (ADO UI showed "convert this field" link).

**API Response:** No error returned. Work item created with rev=1.

---

### Test 2: Update Work Item with Format Operations (No Prior UI Conversion)
**Work Item:** #70899, #70993

**Request:** Update existing work item with field value change AND `/multilineFieldsFormat/{field}` operations.

**Result:** FAILED - Field value updated, but format operations silently ignored.

**API Response:**
- When format operation sent alone: Error 400 - "The type changed without a value. Please provide a valid value."
- When format operation sent with field value: Success, but rev unchanged (no format change detected)

---

### Test 3: Update Work Item with Format Operations AFTER Manual UI Conversion
**Work Item:** #70972

**Prerequisite:** User manually converted Description field to Markdown via ADO UI ("convert this field" link).

**Request:** Update Acceptance Criteria field with value change AND `/multilineFieldsFormat/Microsoft.VSTS.Common.AcceptanceCriteria` operation.

**Result:** SUCCESS - Acceptance Criteria converted to Markdown format.

**API Response:** Rev incremented, field now renders as Markdown in ADO UI.

---

### Test 4: Confirm Pattern - Different Work Item
**Work Item:** #70993

**Prerequisite:** User manually converted Custom.Howtotest field to Markdown via ADO UI.

**Request:** Update Description AND AcceptanceCriteria fields with format operations.

**Result:** SUCCESS - Both fields converted to Markdown format.

---

## Key Findings

### 1. API Requires "Priming"
The `/multilineFieldsFormat/{field}` API operation only works AFTER at least one field on the work item has been manually converted to Markdown via the ADO UI.

### 2. Format Operations Silently Ignored (No Error)
When the API cannot set the format, it doesn't return an error - it simply ignores the operation. This makes it difficult to detect failure programmatically.

### 3. Format Operations Cannot Be Sent Alone
Attempting to set only `/multilineFieldsFormat/{field}` without also updating the field value returns error 400.

### 4. Format Operations Don't Work on Create
Even with field values, format operations are ignored during work item creation.

### 5. `multilineFieldsFormat` Not Returned in API Response
The `$expand=all` query parameter does not include `multilineFieldsFormat` in the response, even for work items that have Markdown-formatted fields.

---

## Behavior Matrix

| Operation | Prior UI Conversion | Result |
|-----------|---------------------|--------|
| Create + Format | N/A | Format IGNORED |
| Update + Format | None | Format IGNORED |
| Update + Format | 1+ field converted | Format WORKS |
| Format Only (no value) | Any | ERROR 400 |

---

## Questions for Further Research

1. **Is there an organization-level or project-level setting** that enables the API to set Markdown format without prior UI conversion?

2. **Is there a different API version** (e.g., 7.2-preview) that behaves differently?

3. **Is there a process template or work item type setting** that affects this behavior?

4. **Can the "priming" be done via API** using a different endpoint (e.g., work item type customization, process API)?

5. **Is this a known limitation** documented anywhere by Microsoft?

6. **Is there a way to programmatically detect** whether a work item/field has been "primed" for API format changes?

7. **Does the behavior differ** for:
   - New organizations vs. existing?
   - Cloud vs. on-premises?
   - Different process templates (Agile, Scrum, CMMI)?

8. **Is there a user/service account permission** that affects this capability?

---

## Current Implementation Status

The code changes have been made to:
- `AzureDevOpsService.createWorkItem()` - Adds format operations for large text fields
- `update-work-item` tool - Auto-injects format operations when updating large text fields
- `sync-work-item-from-file` / `sync-tasks-from-file` - Include format operations on push

However, due to the API limitation discovered, these format operations will only work for work items that have had at least one field manually converted via UI.

---

## Recommended Next Steps

1. **Research** alternative APIs or settings that might bypass the "priming" requirement
2. **Update implementation** to:
   - Always attempt format operations (they don't cause errors)
   - Detect when format wasn't applied (compare before/after or check UI)
   - Inform user they need to manually convert one field if format operations are being ignored
3. **Document** the limitation for users

---

## Raw API Request Examples

### Successful Update (after UI priming)
```
PATCH https://dev.azure.com/smartimpactuk/RTPI/_apis/wit/workitems/70972?api-version=7.1
Content-Type: application/json-patch+json

[
  {"op": "replace", "path": "/fields/Microsoft.VSTS.Common.AcceptanceCriteria", "value": "## AC1\n\nTest criteria - updated via API"},
  {"op": "add", "path": "/multilineFieldsFormat/Microsoft.VSTS.Common.AcceptanceCriteria", "value": "Markdown"}
]
```

### Failed Update (no prior UI priming) - Silent Failure
```
PATCH https://dev.azure.com/smartimpactuk/RTPI/_apis/wit/workitems/70993?api-version=7.1
Content-Type: application/json-patch+json

[
  {"op": "replace", "path": "/fields/System.Description", "value": "# Heading\n\n- item 1"},
  {"op": "add", "path": "/multilineFieldsFormat/System.Description", "value": "Markdown"}
]

Response: 200 OK (but format not changed, rev not incremented for format)
```
