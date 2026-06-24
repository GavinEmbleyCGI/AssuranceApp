# Automation Documentation Tools Design

**Date:** 2026-01-05
**Branch:** release/25.0
**Status:** Approved

---

## Problem Statement

When a Dataverse record is modified by automation, agents can't easily determine which flow/workflow caused it. The trigger table often differs from the modified table (e.g., a flow triggers on `account` but modifies `contact`), and flow/workflow descriptions are typically empty or outdated.

**Current investigation workflow:**
1. Agent sees: "Contact X was modified, but I don't know why"
2. Agent must manually check every flow/workflow definition
3. No efficient way to search "what modifies contact table?"

---

## Solution Overview

Auto-document automations with structured YAML metadata about which tables they MODIFY, then provide search tools to find automations by modified table.

### New Tools Summary

**POWERPLATFORM_CUSTOMIZATION package (3 new tools):**

| Tool                          | Purpose                                              |
|-------------------------------|------------------------------------------------------|
| `update-workflow-description` | Update classic workflow description field            |
| `update-flow-description`     | Update Power Automate flow description field         |
| `document-automation`         | Analyze flow/workflow, generate YAML metadata, update description |

**POWERPLATFORM package (2 new tools):**

| Tool                                    | Purpose                                           |
|-----------------------------------------|---------------------------------------------------|
| `find-documented-automations-by-table`  | Fast search of YAML metadata in descriptions      |
| `analyze-undocumented-automations`      | Deep parse of undocumented automations            |

### Enhanced Parsers

Extend existing `parseFlowSummary()` and `parseWorkflowXamlSummary()` to extract `tablesModified` from flow/workflow definitions.

---

## Description Format Specification

### YAML-Style Metadata Format

```yaml
[AUTO-DOCS:v1]
tables_modified: contact, account, task
trigger: account.update
trigger_fields: revenue, ownerid
actions: update_record, create_record, send_email
analyzed: 2026-01-05
---
[Manual notes below this line are preserved on re-analysis]
```

### Field Priority (for truncation at 100k character limit)

1. **`tables_modified`** - Most critical, never truncated
2. **`trigger`** - Table and event that starts the automation
3. **`trigger_fields`** - Specific fields that trigger (if applicable)
4. **`actions`** - Summary of action types used
5. **`analyzed`** - Date of last analysis

### Parsing Rules

**On first documentation (empty description):**
- Generate YAML block + separator + placeholder note

**On re-documentation (has `[AUTO-DOCS:`):**
- Extract everything after `---` (preserve it exactly)
- Replace everything before `---` with new YAML block
- Reattach preserved content after new separator

**On documentation (has content but no `[AUTO-DOCS:`):**
- Treat entire existing description as "original manual notes"
- Prepend new YAML block + separator
- Append original content after separator

### Version Tag

`[AUTO-DOCS:v1]` allows future format changes. Parsers check version and handle accordingly.

### Examples

**With original description:**
```yaml
[AUTO-DOCS:v1]
tables_modified: contact, account
trigger: account.update
actions: update_record, send_email
analyzed: 2026-01-05
---
This flow syncs account changes to related contacts.
Created by John for the Q4 project.
```

**Without original description (empty):**
```yaml
[AUTO-DOCS:v1]
tables_modified: contact, account
trigger: account.update
actions: update_record, send_email
analyzed: 2026-01-05
---
[Manual notes below this line are preserved on re-analysis]
```

---

## POWERPLATFORM_CUSTOMIZATION Tools

### Tool 1: `update-workflow-description`

**Purpose:** Low-level tool to update a classic workflow's description field.

```typescript
Parameters:
  - workflowId: string (required) - GUID of the workflow
  - description: string (required) - New description content

Returns:
  - success: boolean
  - previousDescription: string (for audit/rollback)
  - newDescription: string
```

**Implementation:** Simple PATCH to `/api/data/v9.2/workflows({workflowId})` with `{ description: "..." }`

---

### Tool 2: `update-flow-description`

**Purpose:** Low-level tool to update a Power Automate flow's description field.

```typescript
Parameters:
  - flowId: string (required) - GUID of the flow (workflowid)
  - description: string (required) - New description content

Returns:
  - success: boolean
  - previousDescription: string
  - newDescription: string
```

**Implementation:** Same PATCH endpoint - flows and workflows share the `workflows` entity, differentiated by `category` (5 = flow, 0 = workflow).

---

### Tool 3: `document-automation`

**Purpose:** High-level orchestration tool that analyzes and documents a flow or workflow.

```typescript
Parameters:
  - automationId: string (required) - GUID of the flow or workflow
  - type: 'flow' | 'workflow' (optional) - Auto-detected if not provided

Returns:
  - analysis: { tables_modified, trigger, trigger_fields, actions }
  - descriptionUpdated: boolean
  - previousDescription: string
  - newDescription: string
```

**Implementation:**
1. Fetch automation definition (detect type by category)
2. Parse using enhanced `parseFlowSummary()` or `parseWorkflowXamlSummary()`
3. Build YAML metadata block
4. Handle existing description (preserve content after `---`)
5. Call appropriate update tool

---

## Enhanced Parsers

### Flow Parser Enhancements (`parseFlowSummary`)

**Current state:** Extracts trigger type, actions list, connectors, hasConditions, hasLoops.

**Enhancement:** Add `tablesModified` extraction by detecting Dataverse write operations.

```typescript
// Action types that modify tables
const WRITE_ACTIONS = [
  'CreateRecord',      // Dataverse connector
  'UpdateRecord',      // Dataverse connector
  'DeleteRecord',      // Dataverse connector
  'UpsertRecord',      // Dataverse connector
  'AssociateRecords',  // Dataverse connector
  'BoundAction',       // Custom actions that may modify
];

// Extract from action inputs:
// action.inputs.parameters.entityName → table being modified
```

**Also detect HTTP calls to Dataverse:**
- POST/PATCH/DELETE to `*/api/data/v9.2/{entitySetName}*`
- Extract entity name from URL pattern

---

### Workflow Parser Enhancements (`parseWorkflowXamlSummary`)

**Current state:** Detects CreateEntity, UpdateEntity, AssignEntity, SetState counts.

**Enhancement:** Extract actual table names from XAML.

```typescript
// Pattern: <CreateEntity EntitySchemaName="contact" ...>
// Pattern: <UpdateEntity EntitySchemaName="account" ...>
// Regex: EntitySchemaName="([^"]+)"

// Also extract from mxswa:ActivityReference with Target entity
```

**New fields added to summary:**
```typescript
{
  tablesModified: string[],      // ['contact', 'account']
  trigger: string,               // 'account.update' or 'manual'
  triggerFields: string[],       // ['revenue', 'ownerid']
  // ... existing fields
}
```

---

### Location

These parsers live in **powerplatform** (read-only) package since they're used by both packages. The customization package imports them.

---

## POWERPLATFORM Read-Only Search Tools

### Tool 1: `find-documented-automations-by-table`

**Purpose:** Fast search for automations with YAML metadata indicating they modify a specific table.

```typescript
Parameters:
  - tableName: string (required) - Table logical name (e.g., 'contact')
  - includeFlows: boolean (optional, default: true)
  - includeWorkflows: boolean (optional, default: true)
  - activeOnly: boolean (optional, default: true)

Returns:
  - matches: Array<{
      id: string,
      name: string,
      type: 'flow' | 'workflow',
      tablesModified: string[],
      trigger: string,
      description: string
    }>
  - undocumentedCount: number  // Helps agent decide if deep search needed
  - searchedCount: number      // Total automations checked
```

**Implementation:**
```typescript
// OData filter using contains()
$filter=contains(description, 'tables_modified:') and
        contains(description, '{tableName}')
```

Fast because it's a server-side filter - no definition parsing needed.

---

### Tool 2: `analyze-undocumented-automations`

**Purpose:** Deep analysis of automations lacking YAML metadata.

```typescript
Parameters:
  - tableName: string (required) - Table to search for modifications
  - includeFlows: boolean (optional, default: true)
  - includeWorkflows: boolean (optional, default: true)
  - activeOnly: boolean (optional, default: true)
  - maxToAnalyze: number (optional, default: 50) - Limit for performance

Returns:
  - matches: Array<{
      id: string,
      name: string,
      type: 'flow' | 'workflow',
      tablesModified: string[],  // Parsed from definition
      trigger: string,
      documented: false
    }>
  - analyzedCount: number
  - skippedCount: number  // If exceeded maxToAnalyze
```

**Implementation:**
1. Query automations where description NOT contains `[AUTO-DOCS:`
2. Fetch definitions (with summary parsing)
3. Filter to those where `tablesModified` includes target table
4. Return matches with suggestion to document them

---

## Implementation Order

### Phase 1: Parser Enhancements (powerplatform package)

**Files:** `packages/powerplatform/src/PowerPlatformService.ts`

1. Enhance `parseFlowSummary()` to extract `tablesModified`
2. Enhance `parseWorkflowXamlSummary()` to extract `tablesModified`
3. Both return new fields: `tablesModified`, `trigger`, `triggerFields`

**No new tools yet** - just internal parser improvements.

---

### Phase 2: Update Tools (powerplatform-customization package)

**Files:** `packages/powerplatform-customization/src/PowerPlatformService.ts`, `index.ts`

1. Add `updateWorkflowDescription(workflowId, description)` service method
2. Add `updateFlowDescription(flowId, description)` service method
3. Register `update-workflow-description` tool
4. Register `update-flow-description` tool

**Depends on:** Nothing (standalone PATCH operations)

---

### Phase 3: Document Tool (powerplatform-customization package)

1. Add `documentAutomation(id, type?)` service method
2. Imports enhanced parsers from powerplatform package
3. Implements YAML generation and description merging logic
4. Register `document-automation` tool

**Depends on:** Phase 1 (parsers), Phase 2 (update tools)

---

### Phase 4: Search Tools (powerplatform package)

1. Add `findDocumentedAutomationsByTable()` service method
2. Add `analyzeUndocumentedAutomations()` service method
3. Register both tools

**Depends on:** Phase 1 (parsers for deep analysis)

---

### Phase 5: Documentation Updates

**Files to update:**

1. **`docs/documentation/POWERPLATFORM.md`**
   - Add 2 new tools to tool count
   - Document `find-documented-automations-by-table` tool
   - Document `analyze-undocumented-automations` tool
   - Add usage examples for investigation workflow

2. **`docs/documentation/POWERPLATFORM_CUSTOMIZATION.md`**
   - Add 3 new tools to tool count (40 → 43)
   - Document `update-workflow-description` tool
   - Document `update-flow-description` tool
   - Document `document-automation` tool
   - Add usage examples for auto-documentation workflow

3. **`README.md`**
   - Update tool counts for both packages

4. **`CLAUDE.md`**
   - Update tool counts in monorepo section

5. **`docs/technical/POWERPLATFORM_TECHNICAL.md`**
   - Add section on automation documentation
   - Document YAML format specification
   - Document parser enhancements

6. **Release notes** (`docs/release-notes/`)
   - Document new tools and capabilities

---

## Version & Release

All changes target **v25.0.0** on branch `release/25.0`. Update release notes after each phase.

---

## Typical Agent Workflow (After Implementation)

### Investigation Scenario

```
User: "The contact record for John Smith was modified but I don't know why"

Agent:
1. Calls find-documented-automations-by-table(tableName: 'contact')
   → Returns: 2 matches, 15 undocumented automations exist

2. Reviews the 2 documented matches - neither seems relevant

3. Calls analyze-undocumented-automations(tableName: 'contact')
   → Returns: 1 additional match - "Sync Account Contacts" flow

4. Agent investigates that flow, confirms it's the cause

5. Optionally: Calls document-automation to add YAML metadata for future searches
```

### Documentation Scenario

```
User: "Document all our flows so they're searchable"

Agent:
1. Calls list-flows() to get all flows

2. For each flow, calls document-automation(flowId)
   → Parses definition, generates YAML, updates description

3. Reports: "Documented 25 flows. Tables modified across all flows:
   contact (8), account (12), task (5), opportunity (3)"
```

---

## Security Considerations

- Update tools are in `powerplatform-customization` package (not production-safe)
- Search tools are in `powerplatform` read-only package (production-safe)
- Description updates are audited via standard Dataverse audit logging
- No sensitive data is extracted - only table names and action types
