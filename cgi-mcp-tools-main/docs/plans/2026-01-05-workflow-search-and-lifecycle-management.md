# Workflow Search and Lifecycle Management Design

**Date:** 2026-01-05
**Status:** Validated
**Packages:** powerplatform (read-only), powerplatform-customization (modification)

## Overview

Add workflow management capabilities across two packages following the security-isolated architecture:

**@mcp-consultant-tools/powerplatform (read-only)**
- New tool: `search-workflows` - Comprehensive search supporting description, name, entity, and status filters

**@mcp-consultant-tools/powerplatform-customization (modification)**
- New tool: `activate-workflow` - Sets workflow state to active
- New tool: `deactivate-workflow` - Sets workflow state to inactive
- Enhanced tool: `document-workflow-safe` - Atomic operation that deactivates → documents → reactivates with rollback

This separation ensures users can explore workflows safely (read-only package) while controlled modification operations require the customization package installation.

## Data Model & API Integration

### Workflow Entity (`workflow` table)

Key fields:
- `workflowid` (GUID) - Primary key
- `name` (string) - Display name
- `description` (string) - Documentation field (contains AUTO-DOCS metadata)
- `primaryentity` (string) - Entity logical name (e.g., `assurance_contactpractitionertype`)
- `category` (integer) - 0=Classic Workflow, 5=Power Automate Flow
- `type` (integer) - 1=Definition, 2=Activation
- `statecode` (integer) - 0=Draft, 1=Activated
- `statuscode` (integer) - 1=Draft, 2=Activated

### State Management API

Workflows use the `SetState` action (not simple PATCH):
```http
POST /api/data/v9.2/workflows({id})/Microsoft.Dynamics.CRM.SetState
Content-Type: application/json

{
  "State": 0,      // 0=Draft, 1=Activated
  "Status": 1      // 1=Draft, 2=Activated
}
```

### Search Implementation

The `search-workflows` tool will use OData queries via the powerplatform package's existing query pattern:
- Base endpoint: `/api/data/v9.2/workflows`
- Support multiple filters combined with `and`
- Return workflow metadata + description snippet

## Tool Design & Parameters

### Tool 1: `search-workflows` (read-only package)

```typescript
{
  name?: string,              // Optional: partial match on workflow name
  primaryEntity?: string,     // Optional: filter by entity logical name
  description?: string,       // Optional: search in description field
  category?: number,          // Optional: 0=Classic, 5=Flow
  statecode?: number,         // Optional: 0=Draft, 1=Activated
  includeDescription?: boolean, // Default: true, return full description
  maxResults?: number         // Default: 50, max: 1000
}
```

**Returns:** Array of workflow metadata with description snippets

**Example queries:**
- Find documented workflows: `{ description: "AUTO-DOCS:v1" }`
- Find workflows on entity: `{ primaryEntity: "assurance_contactpractitionertype" }`
- Find by name: `{ name: "Contact Practitioner Type" }`
- Combined: `{ name: "Set Name", primaryEntity: "assurance_contactpractitionertype", statecode: 1 }`

### Tool 2: `deactivate-workflow` (customization package)

```typescript
{
  workflowId: string  // Required: GUID of workflow to deactivate
}
```

**Action:** Sets state to Draft (0), validates success

**Returns:** Success confirmation with previous and new state

### Tool 3: `activate-workflow` (customization package)

```typescript
{
  workflowId: string  // Required: GUID of workflow to activate
}
```

**Action:** Sets state to Activated (1), validates success

**Returns:** Success confirmation with previous and new state

### Tool 4: `document-workflow-safe` (customization package)

```typescript
{
  workflowId: string,  // Required: GUID of workflow
  type?: 'workflow' | 'flow'  // Optional: auto-detect if not provided
}
```

**Action:** Atomic operation with rollback on failure:
1. Get initial workflow state
2. Deactivate workflow (if active)
3. Update description via existing `document-automation` logic
4. Reactivate workflow (if was active initially)

**Returns:** Documentation analysis + state management summary

## Error Handling & Safety

### Activation/Deactivation Errors

Common scenarios to handle:
- **0x80045003**: "Cannot update a workflow activation" - Workflow is already in target state (treat as success)
- **0x80045002**: "Cannot update a published workflow definition" - Trying to modify definition while active (should not occur with proper deactivation)
- **Invalid workflowId**: Return clear error message "Workflow not found"
- **Permission errors**: Surface authentication/authorization failures

### document-workflow-safe Rollback Logic

```
1. Get initial workflow state
2. Deactivate workflow
   ❌ If fails → Return error (no rollback needed)
3. Update description via document-automation
   ❌ If fails → Reactivate to initial state → Return error
4. Reactivate workflow (if was active initially)
   ❌ If fails → Log critical error, return partial success warning
5. Return success
```

**Critical scenario:** If reactivation fails after successful documentation, the workflow remains deactivated but documented. User is notified to manually reactivate.

### Search Safety

- Description search uses `contains()` - safe for OData injection
- All parameters validated with Zod schemas
- Large result sets paginated (max 1000)
- No modification operations in search tool

## Code Organization & Integration

### File Structure

**powerplatform package:**
- `packages/powerplatform/src/PowerPlatformService.ts`
  - Add `searchWorkflows()` method using existing `makeRequest()` pattern
- `packages/powerplatform/src/index.ts`
  - Register `search-workflows` tool with Zod schema

**powerplatform-customization package:**
- `packages/powerplatform-customization/src/PowerPlatformService.ts`
  - Add `activateWorkflow(workflowId: string)` method
  - Add `deactivateWorkflow(workflowId: string)` method
  - Add `documentWorkflowSafe(workflowId: string, type?: string)` method
- `packages/powerplatform-customization/src/index.ts`
  - Register three new tools with Zod schemas

### Reusing Existing Patterns

- Use existing `makeRequest()` for API calls
- Use existing `auditLogger` for operation tracking
- Use existing `rateLimiter` for API throttling
- `documentWorkflowSafe` will call existing `updateWorkflowDescription()` internally

### Dependencies

- powerplatform-customization already depends on `@mcp-consultant-tools/powerplatform` (added in commit cb22fca)
- Can import and reuse PowerPlatformReadOnlyService if needed

## Implementation Order

1. **powerplatform package (search-workflows)**
   - Add `searchWorkflows()` method to PowerPlatformService
   - Register tool in index.ts
   - Test with various filter combinations

2. **powerplatform-customization package (activate/deactivate)**
   - Add `activateWorkflow()` and `deactivateWorkflow()` methods
   - Register tools in index.ts
   - Test state transitions

3. **powerplatform-customization package (document-workflow-safe)**
   - Add `documentWorkflowSafe()` orchestration method
   - Implement rollback logic
   - Register tool in index.ts
   - Test with classic workflows that previously failed

4. **Documentation updates**
   - Update tool counts in README.md, CLAUDE.md
   - Add to docs/technical/POWERPLATFORM_TECHNICAL.md
   - Update package.json descriptions
   - Update release notes for v25.0.0-beta.5

## Testing Scenarios

### search-workflows
- Search by name (partial match)
- Search by description (find documented workflows)
- Search by entity (all workflows on specific table)
- Combined filters
- Empty results handling
- Large result sets (pagination)

### activate/deactivate-workflow
- Deactivate active classic workflow → success
- Activate draft classic workflow → success
- Deactivate already-draft workflow → handle 0x80045003
- Activate already-active workflow → handle 0x80045003
- Invalid workflowId → clear error

### document-workflow-safe
- Document active classic workflow → deactivate, document, reactivate
- Document draft classic workflow → document only, no state changes
- Document with documentation failure → rollback to initial state
- Document with reactivation failure → warn user, workflow remains draft

## Success Criteria

- ✅ Users can search workflows without powerplatform-data package
- ✅ Users can document classic workflows without manual state management
- ✅ Atomic operation prevents orphaned deactivated workflows
- ✅ Individual activate/deactivate tools available for power users
- ✅ Clear error messages for all failure scenarios
- ✅ Rollback logic prevents partial failures
