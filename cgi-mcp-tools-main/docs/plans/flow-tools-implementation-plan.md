# Flow Tools Implementation Plan

**Version:** 1.2
**Date:** 2026-01-06 (updated 2026-03-06)
**Target Release:** v27.0.0 (shipped in v27/v28)
**Package:** `@mcp-consultant-tools/powerplatform-customization` (write tools), `@mcp-consultant-tools/powerplatform` (read tools)

---

## Status: SUBSTANTIALLY COMPLETE

**Last reviewed:** 2026-03-06

| Phase | Planned | Done | Status |
|-------|---------|------|--------|
| Phase 1 – Essential Operations | 5 | 5 | ✅ Complete |
| Phase 2 – Advanced Operations | 6 | 1 | ⚠️ 17% (see notes) |
| Phase 3 – Helper Tools | 5 | 2* | ⚠️ 40% (see notes) |
| Phase 4 – Governance & Troubleshooting | 7 | 2** | ⚠️ 29% (see notes) |
| Bonus (not in original plan) | 0 | 5 | ✅ Extra value |

*`get-flow-def-template` fully covers `get-flow-template` (7 template types). `validate-flow-json` is embedded in `update-flow-definition` (validates before applying).
**`list-connection-references` (`get-connection-references`) and `list-environment-variables` (`get-env-variables`) are implemented in the read-only powerplatform package.

### What Was Implemented

**Phase 1 – Essential Operations (5/5 ✅):**
- [x] `create-flow` – Create flow from template
- [x] `delete-flow` – Delete flow (with safety confirmation)
- [x] `clone-flow` – Clone flow with new name
- [x] `activate-flow` – Activate a flow
- [x] `deactivate-flow` – Deactivate a flow

**Phase 2 – Advanced Operations (1/6):**
- [x] `update-flow-definition` – Update flow clientdata (with built-in validation and auto state management)
- [ ] `bulk-enable-flows` – Activate multiple flows in one operation
- [ ] `bulk-disable-flows` – Deactivate multiple flows in one operation
- [ ] `export-flow-definition` – Export flow definition to JSON file
- [ ] `import-flow-definition` – Import flow definition from JSON file
- [ ] `compare-flow-definitions` – Semantic diff between two flows

**Phase 3 – Helper Tools (2/5):**
- [x] `get-flow-template` – Covered by `get-flow-def-template` (7 template types: dataverse-on-create, dataverse-on-update, dataverse-on-delete, dataverse-on-create-with-condition-and-update, scheduled-recurrence, manual-trigger, http-request)
- [x] `validate-flow-json` – Embedded in `update-flow-definition` (validates before applying; not a standalone tool)
- [ ] `update-connection-references` – Update connection references in a flow (clone-flow supports connection ref mappings, but no standalone tool)
- [ ] `get-flow-dependencies` – Parse definition → entities, connections, child flows, env vars
- [ ] `detect-flow-antipatterns` – Best practice analysis

**Phase 4 – Governance & Troubleshooting (2/7):**
- [x] `list-connection-references` – Implemented as `get-connection-references` in powerplatform (read-only) package
- [x] `list-environment-variables` – Implemented as `get-env-variables` in powerplatform (read-only) package
- [ ] `transfer-flow-ownership` – Reassign flow owner
- [ ] `share-flow` – Grant/revoke run or edit access to users/teams
- [ ] `get-flow-sharing` – List who has access to a flow
- [ ] `analyze-flow-runs` – Aggregate run statistics: success rate, failure patterns, avg duration
- [ ] `update-environment-variable` – Update an environment variable value

**Bonus tools implemented (not in original plan):**
- [x] `create-flow-from-def` – Create flow from raw clientdata JSON (no template needed)
- [x] `get-flow-def-template` – Get pre-built flow definition templates (7 types)
- [x] `get-flow-runs` – Get run history for a specific flow (in customization package)
- [x] `cancel-flow-run` – Cancel a running or waiting flow run
- [x] `resubmit-flow-run` – Resubmit/retry a failed flow run

**CLI commands:** All 11 customization tools + 9 read-only tools have corresponding CLI commands.

### Outstanding Items Checklist

**Phase 2 – Still TODO:**
- [ ] `bulk-enable-flows` – Activate multiple flows in one operation
- [ ] `bulk-disable-flows` – Deactivate multiple flows in one operation
- [ ] `export-flow-definition` – Export flow definition to JSON file
- [ ] `import-flow-definition` – Import flow definition from JSON file
- [ ] `compare-flow-definitions` – Semantic diff between two flows

**Phase 3 – Still TODO:**
- [ ] `update-connection-references` – Standalone tool to update connection refs in a flow
- [ ] `get-flow-dependencies` – Parse definition → entities, connections, child flows, env vars
- [ ] `detect-flow-antipatterns` – Best practice analysis

**Phase 4 – Still TODO:**
- [ ] `transfer-flow-ownership` – Reassign flow owner
- [ ] `share-flow` – Grant/revoke run or edit access to users/teams
- [ ] `get-flow-sharing` – List who has access to a flow
- [ ] `analyze-flow-runs` – Aggregate run statistics
- [ ] `update-environment-variable` – Update an environment variable value (write op, would go in pp-customization or pp-data)

**Cross-cutting:**
- [ ] Unit tests for remaining Phase 2, 3 & 4 tools (if/when implemented)
- [ ] Integration tests for remaining Phase 2, 3 & 4 tools (if/when implemented)
- [x] Documentation for implemented tools in technical docs
- [x] CLI commands for all implemented tools

### Priority Assessment (2026-03-06)

The remaining items are **nice-to-have enhancements**, not core functionality gaps. The implemented tools cover the primary flow lifecycle (create, clone, delete, activate/deactivate, update definition, run management). Consider implementing remaining items on-demand when consultant workflows require them, rather than as a batch.

**Highest value remaining items:**
1. `compare-flow-definitions` – High value for troubleshooting
2. `analyze-flow-runs` – High value for monitoring
3. `get-flow-dependencies` – High value for impact analysis
4. `bulk-enable/disable-flows` – Moderate value for deployment automation

**Lower priority (workarounds exist):**
- `export/import-flow-definition` – Can be done via `get-flow-definition` + `create-flow-from-def`
- `transfer-flow-ownership` / `share-flow` / `get-flow-sharing` – Usually done in Power Platform admin center
- `update-environment-variable` – Usually managed through solutions
- `update-connection-references` – Partially covered by clone-flow's connection mapping
- `detect-flow-antipatterns` – Nice-to-have, low urgency

---

## Executive Summary

This plan outlines the implementation of comprehensive Power Automate flow management capabilities via the Dataverse Web API. The implementation is divided into four phases, adding 23 new tools to the powerplatform-customization package. All operations leverage the existing `workflow` entity API, which stores both classic workflows and modern Power Automate cloud flows.

**Key Benefits:**
- Programmatic flow lifecycle management (create, clone, delete, activate)
- Bulk operations for deployment and governance
- Environment migration and template-based provisioning
- Enhanced DevOps automation for Power Platform solutions
- Flow governance: ownership transfer, sharing, orphan detection
- Troubleshooting: run analytics, dependency mapping, anti-pattern detection
- Environment management: connection references, environment variables

**Technical Foundation:**
- Flows stored in Dataverse `workflow` entity (category=5)
- Flow definition stored as JSON in `clientdata` field
- Connection references must exist in target environment
- Template-based approach for creation (copy existing, modify)

---

## Table of Contents

- [Current State](#current-state)
- [Architecture Overview](#architecture-overview)
- [Phase 1: Essential Operations](#phase-1-essential-operations)
- [Phase 2: Advanced Operations](#phase-2-advanced-operations)
- [Phase 3: Helper Tools](#phase-3-helper-tools)
- [Technical Specifications](#technical-specifications)
- [Security & Validation](#security--validation)
- [Testing Strategy](#testing-strategy)
- [Documentation Requirements](#documentation-requirements)
- [Release Strategy](#release-strategy)
- [Risks & Mitigations](#risks--mitigations)

---

## Current State

### ✅ Already Implemented (Read-Only - powerplatform package)

| Tool                        | Description                                    | Service Method              |
|-----------------------------|------------------------------------------------|-----------------------------|
| `get-flows`                 | List flows with metadata                       | `getFlows()`                |
| `get-flow-definition`       | Get complete flow including clientdata         | `getFlowDefinition()`       |
| `get-flow-runs`             | Get flow run history                           | `getFlowRuns()`             |
| `get-workflows`             | List classic workflows                         | `getWorkflows()`            |
| `get-workflow-definition`   | Get workflow XAML definition                   | `getWorkflowDefinition()`   |

### ✅ Already Implemented (Write - powerplatform-customization package)

| Tool                        | Description                                    | Service Method              |
|-----------------------------|------------------------------------------------|-----------------------------|
| `update-flow-description`   | Update flow description field                  | `updateFlowDescription()`   |
| `update-workflow-description` | Update workflow description field            | `updateWorkflowDescription()` |
| `document-automation`       | Analyze and add YAML metadata                  | `documentAutomation()`      |
| `activate-workflow`         | Activate classic workflow                      | `activateWorkflow()`        |
| `deactivate-workflow`       | Deactivate classic workflow                    | `deactivateWorkflow()`      |
| `document-workflow-safe`    | Safe documentation with state management       | `documentWorkflowSafe()`    |

### 🎯 Implementation Target

**11 new tools** across 3 phases, adding full flow lifecycle management.

---

## Architecture Overview

### Flow Storage Model (Dataverse)

```
workflow entity (Process table)
├── workflowid (GUID)           - Primary key
├── name (string)               - Flow display name
├── category (int)              - 5 = Cloud Flow, 0 = Workflow, 2 = Business Rule
├── type (int)                  - 1 = Definition, 2 = Activation
├── statecode (int)             - 0 = Draft, 1 = Activated, 2 = Suspended
├── statuscode (int)            - 1 = Draft, 2 = Activated
├── primaryentity (string)      - "none" for automated/instant/scheduled
├── clientdata (text)           - JSON flow definition (stringified)
├── description (text)          - User-facing description
├── createdon (datetime)        - Creation timestamp
├── modifiedon (datetime)       - Last modified timestamp
└── _ownerid_value (GUID)       - Owner reference
```

### Flow Definition Structure (clientdata field)

```json
{
  "properties": {
    "connectionReferences": {
      "shared_commondataserviceforapps": {
        "runtimeSource": "embedded",
        "connection": {
          "connectionReferenceLogicalName": "cr123_sharedcommondataserviceforapps_abc"
        },
        "api": {
          "name": "shared_commondataserviceforapps"
        }
      }
    },
    "definition": {
      "$schema": "https://schema.management.azure.com/providers/Microsoft.Logic/schemas/2016-06-01/workflowdefinition.json#",
      "contentVersion": "1.0.0.0",
      "parameters": { ... },
      "triggers": { ... },
      "actions": { ... },
      "outputs": {}
    }
  }
}
```

### Service Layer Extension

All new tools will be implemented in `PowerPlatformCustomizationService.ts` following existing patterns:

```typescript
class PowerPlatformCustomizationService {
  // Phase 1
  async createFlow(name: string, templateFlowId: string, options?: CreateFlowOptions): Promise<CreateFlowResult>
  async deleteFlow(flowId: string): Promise<DeleteFlowResult>
  async cloneFlow(sourceFlowId: string, newName: string, options?: CloneFlowOptions): Promise<CloneFlowResult>
  async activateFlow(flowId: string): Promise<ActivateFlowResult>
  async deactivateFlow(flowId: string): Promise<DeactivateFlowResult>

  // Phase 2
  async updateFlowDefinition(flowId: string, clientData: string): Promise<UpdateFlowResult>
  async bulkEnableFlows(flowIds: string[]): Promise<BulkOperationResult>
  async bulkDisableFlows(flowIds: string[]): Promise<BulkOperationResult>
  async exportFlowDefinition(flowId: string, outputPath: string): Promise<ExportResult>
  async importFlowDefinition(inputPath: string, name: string): Promise<ImportResult>

  // Phase 3
  async validateFlowJson(clientData: string): Promise<ValidationResult>
  async updateConnectionReferences(flowId: string, connectionMap: Record<string, string>): Promise<UpdateResult>
  async getFlowTemplate(templateType: string): Promise<FlowTemplate>
}
```

---

## Phase 1: Essential Operations

### 1.1 create-flow

**Purpose:** Create a new Power Automate flow from an existing template flow.

#### Tool Definition

```typescript
server.tool(
  "create-flow",
  "Create a new Power Automate flow from an existing template flow. Uses template-based creation by copying an existing flow's definition and modifying it.",
  {
    name: z.string().describe("Display name for the new flow"),
    templateFlowId: z.string().describe("GUID of the template flow to copy from"),
    description: z.string().optional().describe("Description for the new flow"),
    state: z.enum(['draft', 'activated']).optional().describe("Initial state (default: draft)"),
    connectionReferenceMappings: z.record(z.string()).optional().describe(
      "Map of connection reference names to new connection IDs. Format: {'connectionRefName': 'newConnectionId'}"
    )
  },
  async ({ name, templateFlowId, description, state, connectionReferenceMappings }: any) => {
    // Implementation
  }
);
```

#### Service Method

```typescript
interface CreateFlowOptions {
  description?: string;
  state?: 'draft' | 'activated';
  connectionReferenceMappings?: Record<string, string>;
}

interface CreateFlowResult {
  success: boolean;
  flowId: string;
  flowName: string;
  state: string;
  connectionReferencesUpdated: number;
  warnings: string[];
}

async createFlow(
  name: string,
  templateFlowId: string,
  options: CreateFlowOptions = {}
): Promise<CreateFlowResult> {
  // 1. Validate template flow exists and is accessible
  const templateFlow = await this.getFlowDefinition(templateFlowId);

  // 2. Parse clientdata JSON
  const templateDefinition = JSON.parse(templateFlow.clientdata);

  // 3. Update connection references if mappings provided
  if (options.connectionReferenceMappings) {
    // Modify connectionReferences section
    for (const [refName, newConnectionId] of Object.entries(options.connectionReferenceMappings)) {
      if (templateDefinition.properties.connectionReferences[refName]) {
        templateDefinition.properties.connectionReferences[refName].connection.connectionReferenceLogicalName = newConnectionId;
      }
    }
  }

  // 4. Generate new flow ID
  const newFlowId = crypto.randomUUID();

  // 5. Create new workflow record
  const createPayload = {
    workflowid: newFlowId,
    name: name,
    category: 5,                              // Cloud Flow
    type: 1,                                  // Definition
    statecode: options.state === 'activated' ? 1 : 0,
    statuscode: options.state === 'activated' ? 2 : 1,
    primaryentity: templateFlow.primaryEntity || 'none',
    clientdata: JSON.stringify(templateDefinition),
    description: options.description || ''
  };

  // 6. Execute POST request
  const response = await this.makeRequest(
    'api/data/v9.2/workflows',
    { method: 'POST', body: JSON.stringify(createPayload) }
  );

  // 7. Audit log
  auditLogger.log({
    operation: 'create-flow',
    result: 'success',
    componentType: 'flow',
    componentName: name,
    componentId: newFlowId,
    parameters: { templateFlowId, state: options.state || 'draft' }
  });

  return {
    success: true,
    flowId: newFlowId,
    flowName: name,
    state: options.state || 'draft',
    connectionReferencesUpdated: Object.keys(options.connectionReferenceMappings || {}).length,
    warnings: []
  };
}
```

#### Error Handling

- Template flow not found → `Error: Template flow '${templateFlowId}' not found`
- Invalid clientdata JSON → `Error: Template flow has invalid JSON definition`
- Missing connection references → Warning in result, flow created but may not run
- Duplicate name → Allow (Dataverse doesn't enforce unique names)
- Permission denied → `Error: Insufficient permissions to create flows`

#### Validation

- Template flow must exist
- Template flow must have clientdata field
- Connection reference mappings must reference valid connections (validate via API call)
- Name must not be empty
- State must be 'draft' or 'activated'

#### Testing

```typescript
// Test cases
describe('createFlow', () => {
  it('should create flow from template in draft state', async () => {
    const result = await service.createFlow(
      'Test Flow Clone',
      'existing-template-guid',
      { state: 'draft' }
    );
    expect(result.success).toBe(true);
    expect(result.state).toBe('draft');
  });

  it('should create flow with connection reference mappings', async () => {
    const result = await service.createFlow(
      'Test Flow with Connections',
      'existing-template-guid',
      {
        connectionReferenceMappings: {
          'shared_commondataserviceforapps': 'cr123_newconnection'
        }
      }
    );
    expect(result.connectionReferencesUpdated).toBe(1);
  });

  it('should throw error if template not found', async () => {
    await expect(
      service.createFlow('Test', 'invalid-guid')
    ).rejects.toThrow('Template flow');
  });
});
```

---

### 1.2 delete-flow

**Purpose:** Delete a Power Automate flow (permanent operation).

#### Tool Definition

```typescript
server.tool(
  "delete-flow",
  "Delete a Power Automate flow. This operation is permanent and cannot be undone. Flow must be in Draft state before deletion.",
  {
    flowId: z.string().describe("GUID of the flow to delete"),
    confirm: z.boolean().describe("Confirmation flag - must be true to proceed with deletion (safety check)")
  },
  async ({ flowId, confirm }: any) => {
    // Implementation
  }
);
```

#### Service Method

```typescript
interface DeleteFlowResult {
  success: boolean;
  flowId: string;
  flowName: string;
  previousState: string;
}

async deleteFlow(flowId: string): Promise<DeleteFlowResult> {
  // 1. Get current flow to validate and capture name
  const flow = await this.makeRequest<any>(
    `api/data/v9.2/workflows(${flowId})?$select=workflowid,name,statecode,statuscode`
  );

  const flowName = flow.name;
  const previousState = flow.statecode === 0 ? 'Draft' :
                       flow.statecode === 1 ? 'Activated' : 'Suspended';

  // 2. Check if flow is activated (must deactivate first)
  if (flow.statecode === 1) {
    throw new Error(
      `Flow '${flowName}' is currently Activated. Deactivate the flow before deletion using deactivate-flow tool.`
    );
  }

  // 3. Execute DELETE request
  await this.makeRequest(
    `api/data/v9.2/workflows(${flowId})`,
    { method: 'DELETE' }
  );

  // 4. Audit log
  auditLogger.log({
    operation: 'delete-flow',
    result: 'success',
    componentType: 'flow',
    componentName: flowName,
    componentId: flowId,
    parameters: { previousState }
  });

  return {
    success: true,
    flowId,
    flowName,
    previousState
  };
}
```

#### Error Handling

- Flow not found → `Error: Flow '${flowId}' not found`
- Flow is activated → `Error: Flow is currently Activated. Deactivate first.`
- Flow is managed → `Error: Cannot delete managed flow`
- Permission denied → `Error: Insufficient permissions to delete flows`

#### Validation

- Confirmation flag must be true (enforced in tool layer)
- Flow must exist
- Flow must be in Draft state (enforce deactivation first)

#### Testing

```typescript
describe('deleteFlow', () => {
  it('should delete draft flow', async () => {
    const result = await service.deleteFlow('draft-flow-guid');
    expect(result.success).toBe(true);
    expect(result.previousState).toBe('Draft');
  });

  it('should throw error if flow is activated', async () => {
    await expect(
      service.deleteFlow('activated-flow-guid')
    ).rejects.toThrow('Deactivate the flow before deletion');
  });

  it('should throw error if flow not found', async () => {
    await expect(
      service.deleteFlow('invalid-guid')
    ).rejects.toThrow('not found');
  });
});
```

---

### 1.3 clone-flow

**Purpose:** Clone an existing flow with a new name (convenience wrapper over create-flow).

#### Tool Definition

```typescript
server.tool(
  "clone-flow",
  "Clone an existing Power Automate flow with a new name. Creates an exact copy in Draft state with optional connection reference updates.",
  {
    sourceFlowId: z.string().describe("GUID of the flow to clone"),
    newName: z.string().describe("Display name for the cloned flow"),
    description: z.string().optional().describe("Description for the cloned flow (defaults to original description)"),
    updateConnectionReferences: z.boolean().optional().describe("If true, prompts to update connection references (default: false)"),
    connectionReferenceMappings: z.record(z.string()).optional().describe(
      "Map of connection reference names to new connection IDs (only used if updateConnectionReferences=true)"
    )
  },
  async ({ sourceFlowId, newName, description, updateConnectionReferences, connectionReferenceMappings }: any) => {
    // Implementation
  }
);
```

#### Service Method

```typescript
interface CloneFlowOptions {
  description?: string;
  updateConnectionReferences?: boolean;
  connectionReferenceMappings?: Record<string, string>;
}

interface CloneFlowResult {
  success: boolean;
  sourceFlowId: string;
  sourceFlowName: string;
  newFlowId: string;
  newFlowName: string;
  state: string;
  connectionReferencesUpdated: number;
}

async cloneFlow(
  sourceFlowId: string,
  newName: string,
  options: CloneFlowOptions = {}
): Promise<CloneFlowResult> {
  // 1. Get source flow
  const sourceFlow = await this.getFlowDefinition(sourceFlowId);

  // 2. Use createFlow with source as template
  const createResult = await this.createFlow(
    newName,
    sourceFlowId,
    {
      description: options.description || sourceFlow.description,
      state: 'draft',  // Always clone as draft
      connectionReferenceMappings: options.updateConnectionReferences ? options.connectionReferenceMappings : undefined
    }
  );

  // 3. Return clone-specific result
  return {
    success: true,
    sourceFlowId,
    sourceFlowName: sourceFlow.name,
    newFlowId: createResult.flowId,
    newFlowName: createResult.flowName,
    state: 'draft',
    connectionReferencesUpdated: createResult.connectionReferencesUpdated
  };
}
```

#### Error Handling

Same as create-flow (delegates to createFlow method).

#### Validation

- Source flow must exist
- New name must not be empty
- Connection reference mappings validated only if updateConnectionReferences=true

#### Testing

```typescript
describe('cloneFlow', () => {
  it('should clone flow with new name', async () => {
    const result = await service.cloneFlow('source-guid', 'Cloned Flow');
    expect(result.success).toBe(true);
    expect(result.newFlowName).toBe('Cloned Flow');
    expect(result.state).toBe('draft');
  });

  it('should clone flow and update connection references', async () => {
    const result = await service.cloneFlow('source-guid', 'Cloned Flow', {
      updateConnectionReferences: true,
      connectionReferenceMappings: {
        'shared_commondataserviceforapps': 'cr123_newconn'
      }
    });
    expect(result.connectionReferencesUpdated).toBe(1);
  });
});
```

---

### 1.4 activate-flow / deactivate-flow

**Purpose:** Extend existing activate/deactivate workflow methods to support cloud flows.

#### Tool Definition

```typescript
// Extend existing tool to support flows
server.tool(
  "activate-flow",
  "Activate a Power Automate flow (set to Activated state). Flow must be valid and connections must be configured.",
  {
    flowId: z.string().describe("GUID of the flow to activate")
  },
  async ({ flowId }: any) => {
    // Implementation
  }
);

server.tool(
  "deactivate-flow",
  "Deactivate a Power Automate flow (set to Draft state). Use before modifying flow definition or deleting.",
  {
    flowId: z.string().describe("GUID of the flow to deactivate")
  },
  async ({ flowId }: any) => {
    // Implementation
  }
);
```

#### Service Method (Extend Existing)

```typescript
// Extend existing activateWorkflow method to support flows
async activateFlow(flowId: string): Promise<ActivateFlowResult> {
  // Reuse existing activateWorkflow logic (workflows and flows use same entity)
  return this.activateWorkflow(flowId);
}

async deactivateFlow(flowId: string): Promise<DeactivateFlowResult> {
  // Reuse existing deactivateWorkflow logic
  return this.deactivateWorkflow(flowId);
}
```

**Note:** The existing `activateWorkflow`/`deactivateWorkflow` methods already work for flows because flows and workflows share the same `workflow` entity and state management mechanism. We just need to:
1. Add flow-specific tool definitions
2. Add alias methods for clarity
3. Update documentation to clarify support for both

#### Error Handling

- Flow not found → `Error: Flow '${flowId}' not found`
- Flow has invalid connections → `Error: Flow cannot be activated due to invalid connections`
- Already in target state → Warning, not error (idempotent operation)

#### Validation

- Flow must exist
- For activation: Flow must have valid clientdata and connection references

#### Testing

```typescript
describe('activateFlow/deactivateFlow', () => {
  it('should activate draft flow', async () => {
    const result = await service.activateFlow('draft-flow-guid');
    expect(result.success).toBe(true);
    expect(result.newState).toBe('Activated');
  });

  it('should deactivate activated flow', async () => {
    const result = await service.deactivateFlow('activated-flow-guid');
    expect(result.success).toBe(true);
    expect(result.newState).toBe('Draft');
  });

  it('should be idempotent (already activated)', async () => {
    const result = await service.activateFlow('activated-flow-guid');
    expect(result.success).toBe(true);
    expect(result.previousState).toBe('Activated');
  });
});
```

---

## Phase 2: Advanced Operations

### 2.1 update-flow-definition

**Purpose:** Update the clientdata (flow definition JSON) of an existing flow.

#### Tool Definition

```typescript
server.tool(
  "update-flow-definition",
  "Update the definition (clientdata) of a Power Automate flow. Flow must be in Draft state. Accepts modified flow definition JSON.",
  {
    flowId: z.string().describe("GUID of the flow to update"),
    clientData: z.string().describe("New flow definition JSON (stringified). Must be valid flow schema."),
    validate: z.boolean().optional().describe("Validate JSON before updating (default: true)")
  },
  async ({ flowId, clientData, validate }: any) => {
    // Implementation
  }
);
```

#### Service Method

```typescript
interface UpdateFlowDefinitionOptions {
  validate?: boolean;
}

interface UpdateFlowDefinitionResult {
  success: boolean;
  flowId: string;
  flowName: string;
  validationWarnings: string[];
}

async updateFlowDefinition(
  flowId: string,
  clientData: string,
  options: UpdateFlowDefinitionOptions = {}
): Promise<UpdateFlowDefinitionResult> {
  // 1. Get current flow state
  const flow = await this.makeRequest<any>(
    `api/data/v9.2/workflows(${flowId})?$select=workflowid,name,statecode,statuscode`
  );

  // 2. Check if flow is in Draft state
  if (flow.statecode !== 0) {
    throw new Error(
      `Flow '${flow.name}' must be in Draft state before updating definition. Current state: ${flow.statecode === 1 ? 'Activated' : 'Suspended'}. Use deactivate-flow first.`
    );
  }

  // 3. Validate JSON if requested
  const validationWarnings: string[] = [];
  if (options.validate !== false) {
    const validation = await this.validateFlowJson(clientData);
    if (!validation.isValid) {
      throw new Error(`Invalid flow definition JSON: ${validation.errors.join(', ')}`);
    }
    validationWarnings.push(...validation.warnings);
  }

  // 4. Update clientdata field
  await this.makeRequest(
    `api/data/v9.2/workflows(${flowId})`,
    {
      method: 'PATCH',
      body: JSON.stringify({ clientdata: clientData })
    }
  );

  // 5. Audit log
  auditLogger.log({
    operation: 'update-flow-definition',
    result: 'success',
    componentType: 'flow',
    componentName: flow.name,
    componentId: flowId,
    parameters: { validated: options.validate !== false }
  });

  return {
    success: true,
    flowId,
    flowName: flow.name,
    validationWarnings
  };
}
```

#### Error Handling

- Flow not found → `Error: Flow '${flowId}' not found`
- Flow is activated → `Error: Flow must be in Draft state. Deactivate first.`
- Invalid JSON → `Error: Invalid flow definition JSON: ${details}`
- Permission denied → `Error: Insufficient permissions to update flow`

#### Validation

- JSON must be parseable
- JSON must have required structure: `properties.definition`, `properties.connectionReferences`
- Connection references must be valid (optional strict mode)

#### Testing

```typescript
describe('updateFlowDefinition', () => {
  it('should update flow definition in draft state', async () => {
    const newDefinition = JSON.stringify({ properties: { ... } });
    const result = await service.updateFlowDefinition('draft-flow-guid', newDefinition);
    expect(result.success).toBe(true);
  });

  it('should throw error if flow is activated', async () => {
    const newDefinition = JSON.stringify({ properties: { ... } });
    await expect(
      service.updateFlowDefinition('activated-flow-guid', newDefinition)
    ).rejects.toThrow('must be in Draft state');
  });

  it('should throw error on invalid JSON', async () => {
    await expect(
      service.updateFlowDefinition('draft-flow-guid', 'invalid json')
    ).rejects.toThrow('Invalid flow definition JSON');
  });
});
```

---

### 2.2 bulk-enable-flows / bulk-disable-flows

**Purpose:** Activate or deactivate multiple flows in a single operation.

#### Tool Definition

```typescript
server.tool(
  "bulk-enable-flows",
  "Activate multiple Power Automate flows at once. Useful for deployment scenarios. Skips flows that are already activated.",
  {
    flowIds: z.array(z.string()).describe("Array of flow GUIDs to activate"),
    continueOnError: z.boolean().optional().describe("Continue processing if individual flow activation fails (default: true)")
  },
  async ({ flowIds, continueOnError }: any) => {
    // Implementation
  }
);

server.tool(
  "bulk-disable-flows",
  "Deactivate multiple Power Automate flows at once. Useful for maintenance or deployment rollback. Skips flows that are already in Draft state.",
  {
    flowIds: z.array(z.string()).describe("Array of flow GUIDs to deactivate"),
    continueOnError: z.boolean().optional().describe("Continue processing if individual flow deactivation fails (default: true)")
  },
  async ({ flowIds, continueOnError }: any) => {
    // Implementation
  }
);
```

#### Service Method

```typescript
interface BulkOperationResult {
  success: boolean;
  totalCount: number;
  successCount: number;
  failureCount: number;
  skippedCount: number;
  results: Array<{
    flowId: string;
    flowName: string;
    status: 'success' | 'failure' | 'skipped';
    error?: string;
  }>;
}

async bulkEnableFlows(
  flowIds: string[],
  continueOnError: boolean = true
): Promise<BulkOperationResult> {
  const results: BulkOperationResult['results'] = [];
  let successCount = 0;
  let failureCount = 0;
  let skippedCount = 0;

  for (const flowId of flowIds) {
    try {
      const result = await this.activateFlow(flowId);

      if (result.previousState === 'Activated') {
        skippedCount++;
        results.push({
          flowId,
          flowName: result.flowName,
          status: 'skipped'
        });
      } else {
        successCount++;
        results.push({
          flowId,
          flowName: result.flowName,
          status: 'success'
        });
      }
    } catch (error) {
      failureCount++;
      results.push({
        flowId,
        flowName: 'Unknown',
        status: 'failure',
        error: error instanceof Error ? error.message : String(error)
      });

      if (!continueOnError) {
        throw error;
      }
    }
  }

  // Audit log
  auditLogger.log({
    operation: 'bulk-enable-flows',
    result: failureCount === 0 ? 'success' : 'partial',
    componentType: 'flows',
    parameters: {
      totalCount: flowIds.length,
      successCount,
      failureCount,
      skippedCount
    }
  });

  return {
    success: failureCount === 0,
    totalCount: flowIds.length,
    successCount,
    failureCount,
    skippedCount,
    results
  };
}

async bulkDisableFlows(
  flowIds: string[],
  continueOnError: boolean = true
): Promise<BulkOperationResult> {
  // Similar implementation to bulkEnableFlows, calling deactivateFlow instead
  // ... (implementation mirrors bulkEnableFlows)
}
```

#### Error Handling

- Individual flow errors logged in results array
- If continueOnError=false, throws first error encountered
- Overall operation success=false if any failures occurred

#### Validation

- flowIds array must not be empty
- Each flowId must be valid GUID format

#### Testing

```typescript
describe('bulkEnableFlows/bulkDisableFlows', () => {
  it('should activate multiple flows', async () => {
    const result = await service.bulkEnableFlows(['flow1', 'flow2', 'flow3']);
    expect(result.success).toBe(true);
    expect(result.successCount).toBe(3);
  });

  it('should handle mixed success/failure with continueOnError', async () => {
    const result = await service.bulkEnableFlows(
      ['valid-flow', 'invalid-flow', 'valid-flow-2'],
      true
    );
    expect(result.successCount).toBeGreaterThan(0);
    expect(result.failureCount).toBeGreaterThan(0);
  });

  it('should throw error on first failure if continueOnError=false', async () => {
    await expect(
      service.bulkEnableFlows(['valid-flow', 'invalid-flow'], false)
    ).rejects.toThrow();
  });
});
```

---

### 2.3 export-flow-definition / import-flow-definition

**Purpose:** Export flow definition to file and import from file for backup/migration.

#### Tool Definition

```typescript
server.tool(
  "export-flow-definition",
  "Export a Power Automate flow definition to a JSON file. Useful for backup, version control, or migration between environments.",
  {
    flowId: z.string().describe("GUID of the flow to export"),
    outputPath: z.string().describe("File path to save the exported JSON (e.g., './flows/my-flow.json')"),
    includeMetadata: z.boolean().optional().describe("Include flow metadata (name, description, state) in export (default: true)")
  },
  async ({ flowId, outputPath, includeMetadata }: any) => {
    // Implementation
  }
);

server.tool(
  "import-flow-definition",
  "Import a Power Automate flow definition from a JSON file. Creates a new flow with the imported definition.",
  {
    inputPath: z.string().describe("File path to the JSON file to import"),
    name: z.string().describe("Display name for the imported flow"),
    description: z.string().optional().describe("Description for the imported flow"),
    updateConnectionReferences: z.boolean().optional().describe("Prompt to update connection references (default: true)")
  },
  async ({ inputPath, name, description, updateConnectionReferences }: any) => {
    // Implementation
  }
);
```

#### Service Method

```typescript
interface ExportFlowOptions {
  includeMetadata?: boolean;
}

interface ExportFlowResult {
  success: boolean;
  flowId: string;
  flowName: string;
  outputPath: string;
  fileSize: number;
}

interface ImportFlowOptions {
  description?: string;
  updateConnectionReferences?: boolean;
}

interface ImportFlowResult {
  success: boolean;
  flowId: string;
  flowName: string;
  sourceFile: string;
  warnings: string[];
}

async exportFlowDefinition(
  flowId: string,
  outputPath: string,
  options: ExportFlowOptions = {}
): Promise<ExportFlowResult> {
  // 1. Get flow definition
  const flow = await this.getFlowDefinition(flowId);

  // 2. Prepare export data
  const exportData = options.includeMetadata !== false ? {
    metadata: {
      flowId: flow.workflowid,
      name: flow.name,
      description: flow.description,
      state: flow.state,
      exportedOn: new Date().toISOString(),
      exportedBy: 'mcp-consultant-tools'
    },
    definition: JSON.parse(flow.flowDefinition)
  } : JSON.parse(flow.flowDefinition);

  // 3. Write to file (use Node.js fs module)
  const fs = require('fs');
  const path = require('path');

  // Ensure directory exists
  const dir = path.dirname(outputPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  // Write JSON file
  const jsonContent = JSON.stringify(exportData, null, 2);
  fs.writeFileSync(outputPath, jsonContent, 'utf8');

  // 4. Audit log
  auditLogger.log({
    operation: 'export-flow-definition',
    result: 'success',
    componentType: 'flow',
    componentName: flow.name,
    componentId: flowId,
    parameters: { outputPath, fileSize: jsonContent.length }
  });

  return {
    success: true,
    flowId: flow.workflowid,
    flowName: flow.name,
    outputPath,
    fileSize: jsonContent.length
  };
}

async importFlowDefinition(
  inputPath: string,
  name: string,
  options: ImportFlowOptions = {}
): Promise<ImportFlowResult> {
  // 1. Read file
  const fs = require('fs');
  if (!fs.existsSync(inputPath)) {
    throw new Error(`Import file not found: ${inputPath}`);
  }

  const fileContent = fs.readFileSync(inputPath, 'utf8');
  const importData = JSON.parse(fileContent);

  // 2. Extract definition (handle both metadata-wrapped and raw formats)
  const definition = importData.metadata ? importData.definition : importData;

  // 3. Create flow using definition
  // Since we're importing raw definition, we need to create a temporary template
  // or use createFlow with inline clientdata
  const newFlowId = crypto.randomUUID();

  const createPayload = {
    workflowid: newFlowId,
    name: name,
    category: 5,
    type: 1,
    statecode: 0,  // Always import as Draft
    statuscode: 1,
    primaryentity: 'none',
    clientdata: JSON.stringify(definition),
    description: options.description || importData.metadata?.description || ''
  };

  await this.makeRequest(
    'api/data/v9.2/workflows',
    { method: 'POST', body: JSON.stringify(createPayload) }
  );

  // 4. Audit log
  auditLogger.log({
    operation: 'import-flow-definition',
    result: 'success',
    componentType: 'flow',
    componentName: name,
    componentId: newFlowId,
    parameters: { sourceFile: inputPath }
  });

  const warnings: string[] = [];
  if (options.updateConnectionReferences !== false) {
    warnings.push('Connection references may need to be updated before activating the flow');
  }

  return {
    success: true,
    flowId: newFlowId,
    flowName: name,
    sourceFile: inputPath,
    warnings
  };
}
```

#### Error Handling

**Export:**
- Flow not found → `Error: Flow '${flowId}' not found`
- Output path invalid → `Error: Invalid output path`
- File write permission denied → `Error: Cannot write to ${outputPath}: Permission denied`

**Import:**
- File not found → `Error: Import file not found: ${inputPath}`
- Invalid JSON → `Error: Import file contains invalid JSON`
- Invalid flow definition → `Error: Import file does not contain valid flow definition`

#### Validation

**Export:**
- Flow must exist
- Output path must be writable

**Import:**
- File must exist and be readable
- File must contain valid JSON
- JSON must have flow definition structure

#### Testing

```typescript
describe('export/import flow definition', () => {
  it('should export flow to file', async () => {
    const result = await service.exportFlowDefinition(
      'flow-guid',
      './exports/test-flow.json'
    );
    expect(result.success).toBe(true);
    expect(fs.existsSync('./exports/test-flow.json')).toBe(true);
  });

  it('should import flow from file', async () => {
    const result = await service.importFlowDefinition(
      './exports/test-flow.json',
      'Imported Flow'
    );
    expect(result.success).toBe(true);
    expect(result.warnings.length).toBeGreaterThan(0);
  });

  it('should export without metadata when includeMetadata=false', async () => {
    const result = await service.exportFlowDefinition(
      'flow-guid',
      './exports/definition-only.json',
      { includeMetadata: false }
    );
    const content = JSON.parse(fs.readFileSync('./exports/definition-only.json', 'utf8'));
    expect(content.metadata).toBeUndefined();
  });
});
```

---

### 2.4 compare-flow-definitions (NEW)

**Purpose:** Semantic comparison of two flow definitions, highlighting what changed in triggers, actions, connections, and parameters.

**Why consultants need this:** "It worked yesterday" is the most common flow support request. Being able to diff the current definition against a backup or against the same flow in another environment is critical for troubleshooting. Also essential for code review during ALM processes.

#### Tool Definition

```typescript
server.tool(
  "compare-flow-definitions",
  "Compare two Power Automate flow definitions and return a semantic diff. Identifies changes in triggers, actions, connections, and parameters. Useful for troubleshooting and ALM code review.",
  {
    sourceFlowId: z.string().describe("GUID of the first flow (or 'base' version)"),
    targetFlowId: z.string().describe("GUID of the second flow (or 'changed' version)"),
    detailLevel: z.enum(['summary', 'detailed']).optional().describe("Level of detail in diff output (default: summary)")
  },
  async ({ sourceFlowId, targetFlowId, detailLevel }: any) => { /* ... */ }
);
```

#### Expected Return

```json
{
  "sourceFlow": { "id": "...", "name": "Flow v1", "modifiedOn": "..." },
  "targetFlow": { "id": "...", "name": "Flow v2", "modifiedOn": "..." },
  "hasChanges": true,
  "summary": {
    "triggersChanged": false,
    "actionsAdded": ["Send_approval_email"],
    "actionsRemoved": [],
    "actionsModified": ["Update_record"],
    "connectionsChanged": false,
    "parametersChanged": true
  },
  "details": [
    { "path": "actions.Update_record.inputs.parameters.entityname", "source": "account", "target": "contact" },
    { "path": "actions.Send_approval_email", "change": "added" }
  ]
}
```

#### Implementation

1. Fetch both flow definitions via `getFlowDefinition()`
2. Parse `clientdata` JSON for both
3. Deep-compare `triggers`, `actions`, `connectionReferences`, `parameters` sections
4. Categorize changes as added/removed/modified

---

## Phase 3: Helper Tools

### 3.1 validate-flow-json

**Purpose:** Validate flow definition JSON before creation/update.

#### Tool Definition

```typescript
server.tool(
  "validate-flow-json",
  "Validate Power Automate flow definition JSON for correctness. Checks required structure, schema compliance, and connection references.",
  {
    clientData: z.string().describe("Flow definition JSON to validate (stringified)"),
    strictMode: z.boolean().optional().describe("Enable strict validation including connection reference validation (default: false)")
  },
  async ({ clientData, strictMode }: any) => {
    // Implementation
  }
);
```

#### Service Method

```typescript
interface ValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  metadata: {
    connectionReferencesCount: number;
    triggersCount: number;
    actionsCount: number;
  };
}

async validateFlowJson(
  clientData: string,
  strictMode: boolean = false
): Promise<ValidationResult> {
  const errors: string[] = [];
  const warnings: string[] = [];
  let parsed: any;

  // 1. Parse JSON
  try {
    parsed = JSON.parse(clientData);
  } catch (error) {
    return {
      isValid: false,
      errors: [`Invalid JSON: ${error instanceof Error ? error.message : String(error)}`],
      warnings: [],
      metadata: { connectionReferencesCount: 0, triggersCount: 0, actionsCount: 0 }
    };
  }

  // 2. Validate required structure
  if (!parsed.properties) {
    errors.push('Missing required field: properties');
  }

  if (!parsed.properties?.definition) {
    errors.push('Missing required field: properties.definition');
  }

  if (!parsed.properties?.connectionReferences) {
    warnings.push('Missing connectionReferences - flow may not have any connections');
  }

  // 3. Validate definition schema
  const definition = parsed.properties?.definition;
  if (definition) {
    if (!definition.$schema) {
      warnings.push('Missing $schema in definition');
    }

    if (!definition.triggers || Object.keys(definition.triggers).length === 0) {
      errors.push('Flow must have at least one trigger');
    }

    if (!definition.actions) {
      warnings.push('Flow has no actions');
    }
  }

  // 4. Strict mode: Validate connection references
  if (strictMode && parsed.properties?.connectionReferences) {
    for (const [refName, refData] of Object.entries(parsed.properties.connectionReferences)) {
      const ref = refData as any;
      if (!ref.connection?.connectionReferenceLogicalName) {
        warnings.push(`Connection reference '${refName}' missing connectionReferenceLogicalName`);
      }

      // TODO: Optionally validate connection exists in environment
      // This requires additional API call to Dataverse
    }
  }

  // 5. Extract metadata
  const metadata = {
    connectionReferencesCount: Object.keys(parsed.properties?.connectionReferences || {}).length,
    triggersCount: Object.keys(parsed.properties?.definition?.triggers || {}).length,
    actionsCount: Object.keys(parsed.properties?.definition?.actions || {}).length
  };

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    metadata
  };
}
```

#### Error Handling

No errors thrown - validation results returned in structured format.

#### Validation

N/A (this tool IS the validation)

#### Testing

```typescript
describe('validateFlowJson', () => {
  it('should validate correct flow JSON', async () => {
    const validJson = JSON.stringify({
      properties: {
        definition: {
          $schema: '...',
          triggers: { manual: { ... } },
          actions: { step1: { ... } }
        },
        connectionReferences: {}
      }
    });

    const result = await service.validateFlowJson(validJson);
    expect(result.isValid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('should detect missing required fields', async () => {
    const invalidJson = JSON.stringify({ properties: {} });

    const result = await service.validateFlowJson(invalidJson);
    expect(result.isValid).toBe(false);
    expect(result.errors).toContain('Missing required field: properties.definition');
  });

  it('should validate in strict mode', async () => {
    const jsonWithBadRefs = JSON.stringify({
      properties: {
        definition: { triggers: { manual: {} }, actions: {} },
        connectionReferences: {
          'bad_ref': { connection: {} } // Missing connectionReferenceLogicalName
        }
      }
    });

    const result = await service.validateFlowJson(jsonWithBadRefs, true);
    expect(result.warnings.length).toBeGreaterThan(0);
  });
});
```

---

### 3.2 update-connection-references

**Purpose:** Update connection references in an existing flow (swap connections).

#### Tool Definition

```typescript
server.tool(
  "update-connection-references",
  "Update connection references in a Power Automate flow. Useful for updating flows after connection changes or environment migration. Flow must be in Draft state.",
  {
    flowId: z.string().describe("GUID of the flow to update"),
    connectionMap: z.record(z.string()).describe(
      "Map of connection reference names to new connection reference logical names. " +
      "Format: {'connectionRefName': 'cr123_newconnectionref'}"
    )
  },
  async ({ flowId, connectionMap }: any) => {
    // Implementation
  }
);
```

#### Service Method

```typescript
interface UpdateConnectionReferencesResult {
  success: boolean;
  flowId: string;
  flowName: string;
  updatedReferencesCount: number;
  updatedReferences: string[];
}

async updateConnectionReferences(
  flowId: string,
  connectionMap: Record<string, string>
): Promise<UpdateConnectionReferencesResult> {
  // 1. Get current flow
  const flow = await this.getFlowDefinition(flowId);

  // 2. Check if flow is in Draft state
  if (flow.statecode !== 0) {
    throw new Error(
      `Flow '${flow.name}' must be in Draft state. Current state: ${flow.state}. Use deactivate-flow first.`
    );
  }

  // 3. Parse clientdata
  const definition = JSON.parse(flow.flowDefinition);

  // 4. Update connection references
  const updatedReferences: string[] = [];
  for (const [refName, newConnectionLogicalName] of Object.entries(connectionMap)) {
    if (definition.properties.connectionReferences[refName]) {
      definition.properties.connectionReferences[refName].connection.connectionReferenceLogicalName = newConnectionLogicalName;
      updatedReferences.push(refName);
    }
  }

  // 5. Update flow definition
  await this.makeRequest(
    `api/data/v9.2/workflows(${flowId})`,
    {
      method: 'PATCH',
      body: JSON.stringify({ clientdata: JSON.stringify(definition) })
    }
  );

  // 6. Audit log
  auditLogger.log({
    operation: 'update-connection-references',
    result: 'success',
    componentType: 'flow',
    componentName: flow.name,
    componentId: flowId,
    parameters: {
      updatedReferencesCount: updatedReferences.length,
      updatedReferences
    }
  });

  return {
    success: true,
    flowId,
    flowName: flow.name,
    updatedReferencesCount: updatedReferences.length,
    updatedReferences
  };
}
```

#### Error Handling

- Flow not found → `Error: Flow '${flowId}' not found`
- Flow is activated → `Error: Flow must be in Draft state`
- Connection reference not found in flow → Warning (not error), skip
- Invalid connection reference → Warning

#### Validation

- Flow must exist
- Flow must be in Draft state
- connectionMap must not be empty
- Connection references should exist (validate via API call in strict mode)

#### Testing

```typescript
describe('updateConnectionReferences', () => {
  it('should update connection references', async () => {
    const result = await service.updateConnectionReferences('flow-guid', {
      'shared_commondataserviceforapps': 'cr123_newconnection'
    });
    expect(result.success).toBe(true);
    expect(result.updatedReferencesCount).toBe(1);
  });

  it('should throw error if flow is activated', async () => {
    await expect(
      service.updateConnectionReferences('activated-flow-guid', {
        'shared_commondataserviceforapps': 'cr123_newconnection'
      })
    ).rejects.toThrow('must be in Draft state');
  });

  it('should skip non-existent references', async () => {
    const result = await service.updateConnectionReferences('flow-guid', {
      'non_existent_ref': 'cr123_newconnection'
    });
    expect(result.updatedReferencesCount).toBe(0);
  });
});
```

---

### 3.3 get-flow-template

**Purpose:** Retrieve pre-defined flow templates for common scenarios.

#### Tool Definition

```typescript
server.tool(
  "get-flow-template",
  "Get a pre-defined Power Automate flow template for common scenarios. Templates provide starter definitions that can be customized.",
  {
    templateType: z.enum([
      'manual-trigger',
      'dataverse-trigger-create',
      'dataverse-trigger-update',
      'scheduled-daily',
      'http-request',
      'approval'
    ]).describe("Type of template to retrieve")
  },
  async ({ templateType }: any) => {
    // Implementation
  }
);
```

#### Service Method

```typescript
interface FlowTemplate {
  templateType: string;
  name: string;
  description: string;
  clientData: string;  // Stringified JSON
  requiredConnectionReferences: Array<{
    name: string;
    apiName: string;
    description: string;
  }>;
  customizationInstructions: string[];
}

async getFlowTemplate(templateType: string): Promise<FlowTemplate> {
  // Predefined templates
  const templates: Record<string, FlowTemplate> = {
    'manual-trigger': {
      templateType: 'manual-trigger',
      name: 'Manual Trigger Flow',
      description: 'Simple flow triggered manually',
      clientData: JSON.stringify({
        properties: {
          connectionReferences: {},
          definition: {
            $schema: 'https://schema.management.azure.com/providers/Microsoft.Logic/schemas/2016-06-01/workflowdefinition.json#',
            contentVersion: '1.0.0.0',
            parameters: {},
            triggers: {
              manual: {
                type: 'Request',
                kind: 'Button',
                inputs: {
                  schema: {
                    type: 'object',
                    properties: {},
                    required: []
                  }
                }
              }
            },
            actions: {},
            outputs: {}
          }
        }
      }),
      requiredConnectionReferences: [],
      customizationInstructions: [
        'Add actions in the definition.actions section',
        'Define input schema in triggers.manual.inputs.schema if needed',
        'No connection references required for manual trigger'
      ]
    },

    'dataverse-trigger-create': {
      templateType: 'dataverse-trigger-create',
      name: 'Dataverse Create Trigger',
      description: 'Flow triggered when a Dataverse record is created',
      clientData: JSON.stringify({
        properties: {
          connectionReferences: {
            shared_commondataserviceforapps: {
              runtimeSource: 'embedded',
              connection: {
                connectionReferenceLogicalName: 'UPDATE_THIS'
              },
              api: {
                name: 'shared_commondataserviceforapps'
              }
            }
          },
          definition: {
            $schema: 'https://schema.management.azure.com/providers/Microsoft.Logic/schemas/2016-06-01/workflowdefinition.json#',
            contentVersion: '1.0.0.0',
            parameters: {
              '$connections': {
                defaultValue: {},
                type: 'Object'
              }
            },
            triggers: {
              when_a_record_is_created: {
                type: 'OpenApiConnectionWebhook',
                inputs: {
                  host: {
                    connectionName: 'shared_commondataserviceforapps',
                    operationId: 'SubscribeWebhookTrigger',
                    apiId: '/providers/Microsoft.PowerApps/apis/shared_commondataserviceforapps'
                  },
                  parameters: {
                    subscriptionRequest: {
                      message: 1,
                      entityname: 'UPDATE_ENTITY_NAME'
                    }
                  }
                }
              }
            },
            actions: {},
            outputs: {}
          }
        }
      }),
      requiredConnectionReferences: [
        {
          name: 'shared_commondataserviceforapps',
          apiName: 'shared_commondataserviceforapps',
          description: 'Microsoft Dataverse connector'
        }
      ],
      customizationInstructions: [
        'Update connectionReferenceLogicalName with your connection reference',
        'Update entityname in trigger to your target entity (e.g., "account", "contact")',
        'Add actions in the definition.actions section'
      ]
    },

    'scheduled-daily': {
      templateType: 'scheduled-daily',
      name: 'Daily Scheduled Flow',
      description: 'Flow that runs once per day at specified time',
      clientData: JSON.stringify({
        properties: {
          connectionReferences: {},
          definition: {
            $schema: 'https://schema.management.azure.com/providers/Microsoft.Logic/schemas/2016-06-01/workflowdefinition.json#',
            contentVersion: '1.0.0.0',
            parameters: {},
            triggers: {
              recurrence: {
                type: 'Recurrence',
                recurrence: {
                  frequency: 'Day',
                  interval: 1,
                  timeZone: 'UTC',
                  startTime: '2026-01-01T09:00:00Z'
                }
              }
            },
            actions: {},
            outputs: {}
          }
        }
      }),
      requiredConnectionReferences: [],
      customizationInstructions: [
        'Update timeZone to your preferred timezone',
        'Update startTime to your desired execution time',
        'Adjust interval for different frequencies',
        'Add actions in the definition.actions section'
      ]
    }

    // Add more templates as needed
  };

  const template = templates[templateType];
  if (!template) {
    throw new Error(`Template type '${templateType}' not found. Available: ${Object.keys(templates).join(', ')}`);
  }

  return template;
}
```

#### Error Handling

- Invalid template type → `Error: Template type '${templateType}' not found`

#### Validation

- Template type must be in enum list

#### Testing

```typescript
describe('getFlowTemplate', () => {
  it('should return manual trigger template', async () => {
    const template = await service.getFlowTemplate('manual-trigger');
    expect(template.templateType).toBe('manual-trigger');
    expect(template.requiredConnectionReferences).toHaveLength(0);
  });

  it('should return dataverse trigger template', async () => {
    const template = await service.getFlowTemplate('dataverse-trigger-create');
    expect(template.requiredConnectionReferences.length).toBeGreaterThan(0);
    expect(template.customizationInstructions.length).toBeGreaterThan(0);
  });

  it('should throw error for invalid template type', async () => {
    await expect(
      service.getFlowTemplate('invalid-template')
    ).rejects.toThrow('Template type');
  });
});
```

### 3.4 get-flow-dependencies (NEW)

**Purpose:** Parse a flow definition and extract everything it depends on — entities, connections, child flows, environment variables. Critical for impact analysis before making environment changes.

**Why consultants need this:** Before modifying a Dataverse table, deleting a connection, or migrating an environment, you need to know which flows will break. Today this requires manually opening every flow in the designer.

#### Tool Definition

```typescript
server.tool(
  "get-flow-dependencies",
  "Analyze a Power Automate flow and return all its dependencies: Dataverse entities, connectors, child flows, and environment variables. Essential for impact analysis.",
  {
    flowId: z.string().describe("GUID of the flow to analyze")
  },
  async ({ flowId }: any) => { /* ... */ }
);
```

#### Expected Return

```json
{
  "flowId": "...",
  "flowName": "...",
  "dependencies": {
    "connectors": [
      { "apiName": "shared_commondataserviceforapps", "displayName": "Microsoft Dataverse", "connectionRefLogicalName": "cr123_..." }
    ],
    "entities": ["account", "contact", "new_customtable"],
    "childFlows": [
      { "flowId": "child-guid", "name": "Child Flow Name", "type": "HTTP-triggered" }
    ],
    "environmentVariables": ["cr123_ApiBaseUrl", "cr123_NotificationEmail"],
    "customConnectors": []
  }
}
```

#### Implementation Approach

Parse `clientdata` JSON → walk `actions` tree → extract:
- `host.connectionName` from each action → connector used
- `parameters.entityname` from Dataverse actions → entity dependencies
- HTTP actions calling other flow URLs → child flow references
- `@parameters('environmentVariable:...')` expressions → env var dependencies

---

### 3.5 detect-flow-antipatterns (NEW)

**Purpose:** Analyze a flow definition for common mistakes and anti-patterns that cause performance issues, failures, or maintenance headaches.

**Why consultants need this:** Clients hand off flows with deeply nested conditions, Apply to Each loops without concurrency, no error handling, hardcoded URLs, and no timeouts. Catching these before they cause outages saves real money.

#### Tool Definition

```typescript
server.tool(
  "detect-flow-antipatterns",
  "Analyze a Power Automate flow for common anti-patterns and best practice violations. Returns issues with severity and remediation guidance.",
  {
    flowId: z.string().describe("GUID of the flow to analyze"),
    severity: z.enum(['all', 'high', 'medium']).optional().describe("Minimum severity to report (default: all)")
  },
  async ({ flowId, severity }: any) => { /* ... */ }
);
```

#### Checks to Implement

| Check | Severity | Description |
|-------|----------|-------------|
| No error handling | High | Actions without "Configure Run After" for failure paths |
| Apply to Each without concurrency | High | Loops default to sequential (1), should set concurrency |
| No timeout on HTTP calls | High | HTTP actions without explicit timeout → can hang indefinitely |
| Hardcoded URLs/values | Medium | Values that should be environment variables |
| Deeply nested conditions (>4 levels) | Medium | Hard to maintain, consider parallel branches |
| No description on flow | Medium | Governance: flows should have descriptions |
| No description on actions | Low | Complex actions should be documented |
| Large inline expressions | Medium | Expressions > 200 chars → extract to compose actions |
| Missing retry policy on HTTP actions | Medium | External calls should have retry policies |
| Flow not in a solution | Medium | Unmanaged flows can't be promoted via ALM |

#### Expected Return

```json
{
  "flowId": "...",
  "flowName": "...",
  "totalIssues": 5,
  "issues": [
    {
      "severity": "high",
      "check": "no-error-handling",
      "action": "Send_an_email",
      "message": "Action has no failure handling configured",
      "remediation": "Add 'Configure Run After' → 'has failed' branch to handle errors"
    }
  ],
  "score": 65,
  "summary": "3 high, 2 medium issues found"
}
```

---

## Phase 4: Governance & Troubleshooting (NEW)

These tools address the gaps consultants hit daily but rarely find in tooling: ownership transfers when people leave, access auditing for compliance, run analytics for SLA monitoring, and environment plumbing (connection references + environment variables).

### 4.1 transfer-flow-ownership

**Purpose:** Reassign ownership of a flow to a different user or team.

**Why consultants need this:** When a maker leaves the organization or changes roles, their flows become orphaned. Today this requires manual admin center work or PowerShell scripts. This is one of the most common governance requests.

#### Tool Definition

```typescript
server.tool(
  "transfer-flow-ownership",
  "Transfer ownership of a Power Automate flow to a different user or team. Use when flow owners leave the organization or ownership needs reassignment for governance.",
  {
    flowId: z.string().describe("GUID of the flow to transfer"),
    newOwnerId: z.string().describe("GUID of the new owner (systemuser or team)"),
    ownerType: z.enum(['systemuser', 'team']).optional().describe("Type of new owner (default: systemuser)")
  },
  async ({ flowId, newOwnerId, ownerType }: any) => { /* ... */ }
);
```

#### Implementation

Use `PATCH` on `workflows(flowId)` with `ownerid@odata.bind` set to `/systemusers(guid)` or `/teams(guid)`.

#### Error Handling

- Flow not found → standard error
- New owner not found → `Error: User/team '${newOwnerId}' not found`
- Permission denied → `Error: Insufficient permissions for ownership transfer (requires System Administrator or flow owner)`

---

### 4.2 share-flow

**Purpose:** Grant or revoke access to a flow for specific users or teams.

**Why consultants need this:** Flow sharing is essential for team collaboration and governance handoffs. Currently no programmatic way to manage this through MCP.

#### Tool Definition

```typescript
server.tool(
  "share-flow",
  "Share a Power Automate flow with a user or team, granting run or edit access. Also supports revoking access.",
  {
    flowId: z.string().describe("GUID of the flow to share"),
    principalId: z.string().describe("GUID of the user or team to share with"),
    principalType: z.enum(['systemuser', 'team']).describe("Type of principal"),
    accessRights: z.enum(['ReadAccess', 'WriteAccess', 'ReadAccess,WriteAccess']).describe(
      "Access level to grant. ReadAccess = can run, WriteAccess = can edit, both = full co-owner"
    ),
    revoke: z.boolean().optional().describe("Set to true to revoke access instead of granting (default: false)")
  },
  async ({ flowId, principalId, principalType, accessRights, revoke }: any) => { /* ... */ }
);
```

#### Implementation

- Grant: Use `GrantAccess` action on workflow entity
- Revoke: Use `RevokeAccess` action on workflow entity

---

### 4.3 get-flow-sharing

**Purpose:** List all users and teams that have access to a specific flow.

**Why consultants need this:** Compliance audits require knowing who can run or modify automation. Also useful when troubleshooting "user can't run this flow" issues.

#### Tool Definition

```typescript
server.tool(
  "get-flow-sharing",
  "List all users and teams that have access to a Power Automate flow, including their access level (read/write/owner).",
  {
    flowId: z.string().describe("GUID of the flow to check sharing for")
  },
  async ({ flowId }: any) => { /* ... */ }
);
```

#### Implementation

Query `principalobjectaccess` entity filtered by `objectid = flowId` and `objecttypecode = 'workflow'`. Returns principal IDs with their access masks.

---

### 4.4 analyze-flow-runs

**Purpose:** Aggregate flow run data into actionable statistics — success rates, failure patterns, duration trends.

**Why consultants need this:** SLA monitoring, identifying flaky flows, justifying optimization effort. The existing `get-flow-runs` returns raw run data; this tool produces the analysis a consultant would do in Excel.

#### Tool Definition

```typescript
server.tool(
  "analyze-flow-runs",
  "Analyze recent flow runs and return aggregate statistics: success/failure rates, average duration, most common errors, and trend data. Useful for SLA monitoring and identifying unreliable flows.",
  {
    flowId: z.string().describe("GUID of the flow to analyze"),
    days: z.number().optional().describe("Number of days to analyze (default: 30, max: 90)"),
    maxRuns: z.number().optional().describe("Maximum runs to analyze (default: 200)")
  },
  async ({ flowId, days, maxRuns }: any) => { /* ... */ }
);
```

#### Expected Return

```json
{
  "flowId": "...",
  "flowName": "...",
  "period": { "from": "2026-01-09", "to": "2026-02-08", "days": 30 },
  "totalRuns": 187,
  "successRate": 94.1,
  "statusBreakdown": { "Succeeded": 176, "Failed": 8, "Cancelled": 2, "Running": 1 },
  "averageDurationSeconds": 12.4,
  "p95DurationSeconds": 34.7,
  "topErrors": [
    { "error": "Resource not found", "count": 5, "lastOccurrence": "2026-02-07T14:30:00Z" },
    { "error": "Timeout exceeded", "count": 3, "lastOccurrence": "2026-02-05T09:15:00Z" }
  ],
  "dailyTrend": [
    { "date": "2026-02-08", "runs": 6, "succeeded": 6, "failed": 0 },
    { "date": "2026-02-07", "runs": 7, "succeeded": 6, "failed": 1 }
  ]
}
```

#### Implementation

Call existing `getFlowRuns()` with date filter → aggregate in memory → return structured statistics.

---

### 4.5 list-connection-references

**Purpose:** List all connection references in the current environment.

**Why consultants need this:** When creating or migrating flows, you need to know which connection references are available. The existing tools only show connection references embedded in a specific flow's definition — there's no way to discover what's available in the environment.

#### Tool Definition

```typescript
server.tool(
  "list-connection-references",
  "List all connection references in the current Dataverse environment. Shows connector type, status, and which solution they belong to. Essential for flow creation and migration.",
  {
    connectorFilter: z.string().optional().describe("Filter by connector API name (e.g., 'shared_commondataserviceforapps')"),
    solutionFilter: z.string().optional().describe("Filter by solution unique name")
  },
  async ({ connectorFilter, solutionFilter }: any) => { /* ... */ }
);
```

#### Implementation

Query `connectionreference` entity: `api/data/v9.2/connectionreferences?$select=connectionreferencelogicalname,connectorid,connectionreferencedisplayname,statuscode&$orderby=createdon desc`

---

### 4.6 list-environment-variables

**Purpose:** List all environment variable definitions and their current values.

**Why consultants need this:** Flows use environment variables for configuration (API URLs, email addresses, feature flags). When troubleshooting "why does this flow point to the wrong URL?" or when setting up a new environment, you need to see and manage these.

#### Tool Definition

```typescript
server.tool(
  "list-environment-variables",
  "List all environment variable definitions in the current Dataverse environment with their current and default values. Useful for flow configuration and environment setup.",
  {
    typeFilter: z.enum(['String', 'Number', 'Boolean', 'JSON', 'all']).optional().describe("Filter by variable type (default: all)"),
    nameFilter: z.string().optional().describe("Filter by display name (contains match)")
  },
  async ({ typeFilter, nameFilter }: any) => { /* ... */ }
);
```

#### Implementation

Query `environmentvariabledefinition` entity with `$expand=environmentvariablevalues` to get both definitions and current values in a single call.

---

### 4.7 update-environment-variable

**Purpose:** Update the value of an environment variable.

**Why consultants need this:** After environment migration or during configuration, environment variables need to be set to environment-specific values (different API URLs, different email addresses, etc.). This is tedious to do manually in the maker portal.

#### Tool Definition

```typescript
server.tool(
  "update-environment-variable",
  "Update the current value of a Dataverse environment variable. Creates the value record if it doesn't exist. Use for environment configuration and migration.",
  {
    variableName: z.string().describe("Schema name of the environment variable definition (e.g., 'cr123_ApiBaseUrl')"),
    value: z.string().describe("New value to set"),
    confirm: z.boolean().describe("Confirmation flag - must be true to proceed (safety check)")
  },
  async ({ variableName, value, confirm }: any) => { /* ... */ }
);
```

#### Implementation

1. Query `environmentvariabledefinition` by schema name
2. Check if `environmentvariablevalue` record exists for this definition
3. If exists → `PATCH` to update value
4. If not → `POST` to create new value record

---

## Technical Specifications

### API Endpoints Used

| Operation                  | Method | Endpoint                                              |
|----------------------------|--------|-------------------------------------------------------|
| Create flow                | POST   | `/api/data/v9.2/workflows`                           |
| Update flow                | PATCH  | `/api/data/v9.2/workflows(guid)`                     |
| Delete flow                | DELETE | `/api/data/v9.2/workflows(guid)`                     |
| Get flow                   | GET    | `/api/data/v9.2/workflows(guid)?$select=...`         |
| Activate/Deactivate flow   | POST   | `/api/data/v9.2/workflows(guid)/Microsoft.Dynamics.CRM.SetState` |
| Transfer ownership         | PATCH  | `/api/data/v9.2/workflows(guid)` with `ownerid@odata.bind` |
| Grant access               | POST   | `/api/data/v9.2/GrantAccess`                         |
| Revoke access              | POST   | `/api/data/v9.2/RevokeAccess`                        |
| List sharing               | GET    | `/api/data/v9.2/principalobjectaccessset?$filter=objectid eq guid` |
| Connection references      | GET    | `/api/data/v9.2/connectionreferences`                |
| Environment var defs       | GET    | `/api/data/v9.2/environmentvariabledefinitions`      |
| Environment var values     | GET/PATCH/POST | `/api/data/v9.2/environmentvariablevalues`    |

### Data Structures

#### Create Flow Payload

```json
{
  "workflowid": "uuid-here",
  "name": "Flow Name",
  "category": 5,
  "type": 1,
  "statecode": 0,
  "statuscode": 1,
  "primaryentity": "none",
  "clientdata": "{...}",
  "description": "Optional description"
}
```

#### SetState Payload (Activate/Deactivate)

```json
{
  "State": 1,        // 0 = Draft, 1 = Activated
  "Status": 2        // 1 = Draft, 2 = Activated
}
```

### Environment Variables

No new environment variables required. Uses existing PowerPlatform configuration:
- `POWERPLATFORM_URL`
- `POWERPLATFORM_CLIENT_ID`
- `POWERPLATFORM_CLIENT_SECRET`
- `POWERPLATFORM_TENANT_ID`

### Dependencies

- **Existing:** `@modelcontextprotocol/sdk`, `axios`, `zod`
- **New:** `fs` (Node.js built-in for export/import)

---

## Security & Validation

### Security Model

All flow tools require **powerplatform-customization** package installation, following the principle of least privilege established in v16:

| Package                                | Flow Operations Included |
|----------------------------------------|-------------------------|
| `@mcp-consultant-tools/powerplatform` (read-only) | ❌ No flow write operations |
| `@mcp-consultant-tools/powerplatform-customization` | ✅ All flow tools (Phase 1-3) |

### Permission Requirements

| Operation               | Required Dataverse Permissions                    |
|-------------------------|--------------------------------------------------|
| Create flow             | Create privilege on `workflow` entity            |
| Update flow             | Write privilege on `workflow` entity             |
| Delete flow             | Delete privilege on `workflow` entity            |
| Activate/Deactivate flow| Write privilege + Execute on SetState action     |
| Read flow               | Read privilege on `workflow` entity              |

### Validation Layers

1. **Tool-level validation** (Zod schemas)
   - Parameter types and formats
   - Required vs optional fields
   - GUID format validation

2. **Service-level validation**
   - Flow exists
   - Flow state (Draft for updates/deletes)
   - Connection references exist (optional strict mode)
   - JSON structure validity

3. **API-level validation** (Dataverse)
   - Final authority on data validity
   - Schema compliance
   - Business rule enforcement

### Audit Logging

All operations logged via `auditLogger`:

```typescript
auditLogger.log({
  operation: 'create-flow',
  result: 'success' | 'failure',
  componentType: 'flow',
  componentName: 'Flow Name',
  componentId: 'flow-guid',
  parameters: { /* operation-specific */ }
});
```

### Safety Mechanisms

1. **Confirmation flags** - delete-flow requires `confirm: true`
2. **State checks** - Update/delete require Draft state
3. **Idempotent operations** - Activate/deactivate skip if already in target state
4. **Bulk operation error handling** - continueOnError flag prevents cascading failures
5. **Template validation** - Template flows must exist before cloning
6. **File system safety** - Export creates directories recursively, import validates file existence

---

## Testing Strategy

### Unit Tests

**Location:** `packages/powerplatform-customization/src/__tests__/flow-tools.test.ts`

**Coverage targets:**
- Service methods: 100% code coverage
- Error paths: All error conditions tested
- Edge cases: Empty arrays, null values, invalid GUIDs
- Validation logic: All validation rules tested

**Mock strategy:**
- Mock `makeRequest` method for API calls
- Mock `fs` module for file operations
- Mock `crypto.randomUUID` for consistent GUID generation

### Integration Tests

**Location:** `packages/powerplatform-customization/src/__tests__/flow-tools.integration.test.ts`

**Prerequisites:**
- Live Dataverse environment
- Test environment variables configured
- Test flows created for cloning

**Test scenarios:**
1. Create flow from template → Activate → Deactivate → Delete
2. Clone flow → Update connection references → Activate
3. Export flow → Import flow → Validate identical
4. Bulk enable/disable multiple flows
5. Update flow definition → Validate changes
6. Get template → Create from template → Validate structure

### Manual Testing Checklist

Before release, manually verify:
- [ ] Create flow from UI-created template
- [ ] Clone flow with connection references
- [ ] Export/import flow between environments
- [ ] Bulk operations with 10+ flows
- [ ] Activate flow created programmatically (verify it runs)
- [ ] Update flow definition (verify changes reflected in UI)
- [ ] Delete flow (verify removed from UI)
- [ ] Error messages are clear and actionable
- [ ] Audit logs captured correctly

---

## Documentation Requirements

### Files to Update

#### 1. Code Documentation

| File                                              | Updates Required                                    |
|---------------------------------------------------|-----------------------------------------------------|
| `packages/powerplatform-customization/src/index.ts` | Add 11 new tool registrations                     |
| `packages/powerplatform-customization/src/PowerPlatformService.ts` | Add 11 new service methods |
| `packages/powerplatform-customization/README.md` | Update tool count (40 → 51)                         |

#### 2. User Documentation

| File                                              | Updates Required                                    |
|---------------------------------------------------|-----------------------------------------------------|
| `README.md`                                       | Update powerplatform-customization tool count       |
| `CLAUDE.md`                                       | Update tool count in monorepo section               |
| `docs/technical/POWERPLATFORM_TECHNICAL.md`       | Add "Flow Management" section with implementation details |
| `docs/documentation/powerplatform-customization.md` | Add comprehensive tool reference for all 11 tools |

#### 3. Release Documentation

| File                                              | Content Required                                    |
|---------------------------------------------------|-----------------------------------------------------|
| `docs/release_notes/v27.0.0-beta.1.md`           | Full feature description, use cases, examples       |

### Documentation Content Requirements

Each tool must be documented with:
- **Description:** What the tool does and why it's useful
- **Parameters:** Complete parameter table with types, descriptions, optional/required
- **Return value:** Structure and meaning of return data
- **Examples:** At least 2 real-world usage examples
- **Error scenarios:** Common errors and how to resolve them
- **Security notes:** Permission requirements, safety considerations

### Example Tool Documentation

```markdown
### create-flow

**Description:** Create a new Power Automate flow from an existing template flow. Uses template-based creation by copying an existing flow's definition and modifying it.

**Use Cases:**
- Environment migration (copy flows from DEV to TEST)
- Bulk flow provisioning (create multiple similar flows)
- Template-based development (standardized flow patterns)

**Parameters:**

| Parameter                    | Type            | Required | Description                                     |
|------------------------------|-----------------|----------|-------------------------------------------------|
| name                         | string          | Yes      | Display name for the new flow                   |
| templateFlowId               | string          | Yes      | GUID of the template flow to copy from          |
| description                  | string          | No       | Description for the new flow                    |
| state                        | 'draft'/'activated' | No   | Initial state (default: draft)                  |
| connectionReferenceMappings  | object          | No       | Map of connection references to update          |

**Returns:**

```json
{
  "success": true,
  "flowId": "new-flow-guid",
  "flowName": "My New Flow",
  "state": "draft",
  "connectionReferencesUpdated": 1,
  "warnings": []
}
```

**Examples:**

1. **Create flow in draft state:**
   ```json
   {
     "name": "Cloned Contact Flow",
     "templateFlowId": "existing-flow-guid-here"
   }
   ```

2. **Create flow with updated connections:**
   ```json
   {
     "name": "Migrated Flow",
     "templateFlowId": "source-flow-guid",
     "connectionReferenceMappings": {
       "shared_commondataserviceforapps": "cr123_target_env_connection"
     }
   }
   ```

**Error Scenarios:**

- `Template flow not found` → Verify templateFlowId is correct and accessible
- `Insufficient permissions` → Ensure service principal has Create privilege on workflow entity
- `Invalid connection reference` → Verify connection exists in target environment

**Security Notes:**
- Requires powerplatform-customization package installation
- Service principal must have Create privilege on workflow entity
- Flow created in Draft state by default (safe for testing)
```

---

## Release Strategy

### Beta Release (v27.0.0-beta.1)

**Timeline:** Week 1-2 of development cycle

**Scope:**
- Phase 1 tools only (5 tools): create-flow, delete-flow, clone-flow, activate-flow, deactivate-flow
- Unit tests complete
- Integration tests complete
- Documentation complete for Phase 1

**Beta testing checklist:**
```markdown
## Beta Test Checklist - v27.0.0-beta.1

### Installation
- [ ] npm install @mcp-consultant-tools/powerplatform-customization@beta succeeds
- [ ] All dependencies installed correctly
- [ ] No TypeScript compilation errors

### Phase 1 Tools
- [ ] create-flow: Create from template in draft state
- [ ] create-flow: Create with connection reference mappings
- [ ] clone-flow: Clone existing flow
- [ ] activate-flow: Activate draft flow
- [ ] deactivate-flow: Deactivate activated flow
- [ ] delete-flow: Delete draft flow (with confirmation)
- [ ] Error handling: All error messages clear and actionable

### Integration
- [ ] Flows created via API visible in Power Automate UI
- [ ] Flows activated via API can be triggered and run successfully
- [ ] Connection references updated correctly
- [ ] Audit logs captured for all operations

### Documentation
- [ ] All tools documented in docs/documentation/powerplatform-customization.md
- [ ] Examples work as written
- [ ] Error scenarios documented accurately
```

### Beta Release (v27.0.0-beta.2)

**Timeline:** Week 3-4 of development cycle

**Scope:**
- Phase 2 tools (6 tools): update-flow-definition, bulk-enable-flows, bulk-disable-flows, export-flow-definition, import-flow-definition, compare-flow-definitions
- All tests complete
- Documentation complete for Phase 2

### Beta Release (v27.0.0-beta.3)

**Timeline:** Week 5-6 of development cycle

**Scope:**
- Phase 3 tools (5 tools): validate-flow-json, update-connection-references, get-flow-template, get-flow-dependencies, detect-flow-antipatterns
- All tests complete
- Documentation complete for Phase 3

### Production Release (v27.0.0)

**Timeline:** Week 7-8 of development cycle

**Scope:**
- Phase 4 tools (7 tools): transfer-flow-ownership, share-flow, get-flow-sharing, analyze-flow-runs, list-connection-references, list-environment-variables, update-environment-variable
- All tests complete
- Complete documentation
- Manual testing complete
- Release notes finalized

**Release criteria:**
- [ ] All 23 tools implemented and tested
- [ ] Unit test coverage > 95%
- [ ] Integration tests passing
- [ ] Manual testing checklist complete
- [ ] Documentation complete and accurate
- [ ] Beta feedback incorporated
- [ ] No known critical bugs

### Publishing Process

```bash
# 1. Beta 1 (Phase 1)
cd packages/powerplatform-customization
npm version prerelease --preid=beta  # 26.0.0 → 27.0.0-beta.1
npm publish --tag beta
git push && git push --tags

# 2. Beta 2 (Phase 2)
npm version prerelease --preid=beta  # 27.0.0-beta.1 → 27.0.0-beta.2
npm publish --tag beta
git push && git push --tags

# 3. Production (Phase 3)
npm version minor  # 27.0.0-beta.2 → 27.0.0
npm publish        # Publishes to 'latest'
git push && git push --tags

# 4. Create GitHub release
gh release create v27.0.0 --title "Release v27.0.0: Flow Management Tools" --notes-file docs/release_notes/v27.0.0.md
```

---

## Risks & Mitigations

### Risk Matrix

| Risk                                    | Severity | Likelihood | Mitigation                                          |
|-----------------------------------------|----------|------------|-----------------------------------------------------|
| Flow definition JSON schema changes     | High     | Medium     | Template-based approach, validate before update     |
| Connection reference breaking           | High     | Medium     | Validation layer, clear error messages              |
| Flow corruption from invalid updates    | High     | Low        | Require Draft state, validate JSON before update    |
| API rate limiting                       | Medium   | Medium     | Implement retry logic, batch operations judiciously |
| Dataverse API breaking changes          | Medium   | Low        | Monitor Microsoft Learn docs, test with each release |
| File system permission issues (export/import) | Low | Medium   | Clear error messages, directory creation with recursive flag |
| User confusion (complex operations)     | Medium   | High       | Comprehensive documentation, examples, templates    |
| Security: Accidental flow deletion      | High     | Medium     | Require confirmation flag, audit logging            |
| Security: Unauthorized flow modification | High    | Low        | Rely on Azure AD permissions, audit logging         |
| Ownership transfer breaks flow connections | High  | Medium     | Warn user, validate connections post-transfer       |
| Sharing grants excessive permissions     | Medium   | Medium     | Default to ReadAccess, require explicit WriteAccess |
| Environment variable update breaks flows | High     | Medium     | Require confirmation flag, show dependent flows     |
| Anti-pattern detection false positives   | Low      | High       | Severity levels, allow suppression, clear guidance  |

### Specific Mitigations

#### 1. Flow Definition JSON Schema Changes

**Risk:** Microsoft updates flow schema, breaking our template-based approach.

**Mitigation:**
- Use template-based creation (copy existing flows) rather than hardcoded schemas
- Implement validate-flow-json tool for pre-flight validation
- Version templates (if schema changes, add new template version)
- Monitor Microsoft Learn documentation for schema updates
- Test with each major Power Platform release

#### 2. Connection Reference Breaking

**Risk:** Connection references become invalid after environment migration or connection deletion.

**Mitigation:**
- Implement update-connection-references tool for post-migration updates
- Validate connection references in strict mode
- Provide clear warning messages when connections may be invalid
- Document connection reference mapping process thoroughly
- Create flows in Draft state by default (requires explicit activation)

#### 3. Flow Corruption from Invalid Updates

**Risk:** Invalid clientdata update corrupts flow.

**Mitigation:**
- Enforce Draft state before updates (prevent corrupting active flows)
- Implement comprehensive JSON validation
- Backup original definition before update (audit log)
- Provide rollback instructions in documentation
- Test all update scenarios in integration tests

#### 4. API Rate Limiting

**Risk:** Bulk operations trigger Dataverse API rate limits.

**Mitigation:**
- Implement exponential backoff retry logic
- Add configurable delay between bulk operations
- Document recommended batch sizes (e.g., 50 flows per batch)
- Monitor API response headers for rate limit warnings
- Provide progress feedback for long-running bulk operations

#### 5. User Confusion

**Risk:** Users struggle to use complex flow tools effectively.

**Mitigation:**
- Provide comprehensive documentation with real-world examples
- Create get-flow-template tool for common scenarios
- Include clear error messages with actionable remediation steps
- Provide usage examples in release notes
- Create tutorial/walkthrough in documentation

---

## Implementation Checklist

### Phase 1: Essential Operations (Weeks 1-2) ✅ COMPLETE

- [x] **Service Methods**
  - [x] `createFlow()` - Implementation complete (delegated to WorkflowManagementService in core)
  - [x] `deleteFlow()` - Implementation complete
  - [x] `cloneFlow()` - Implementation complete
  - [x] `activateFlow()` - Extends existing activateWorkflow
  - [x] `deactivateFlow()` - Extends existing deactivateWorkflow

- [x] **Tool Registrations**
  - [x] `create-flow` - Tool registered in index.ts
  - [x] `delete-flow` - Tool registered in index.ts
  - [x] `clone-flow` - Tool registered in index.ts
  - [x] `activate-flow` - Tool registered in index.ts
  - [x] `deactivate-flow` - Tool registered in index.ts

- [x] **Testing**
  - [x] Unit tests: createFlow
  - [x] Unit tests: deleteFlow
  - [x] Unit tests: cloneFlow
  - [x] Unit tests: activate/deactivate flow
  - [x] Integration tests: Phase 1 tools
  - [x] Manual testing: Phase 1 checklist

- [x] **Documentation**
  - [x] Tool reference: create-flow
  - [x] Tool reference: delete-flow
  - [x] Tool reference: clone-flow
  - [x] Tool reference: activate-flow / deactivate-flow
  - [x] Update README.md tool count
  - [x] Update CLAUDE.md tool count
  - [x] Create release notes v27.0.0-beta.1

- [x] **Release**
  - [x] Publish v27.0.0-beta.1
  - [x] Beta testing complete
  - [x] Beta feedback incorporated

**Bonus tools also implemented in Phase 1 (not in original plan):**
- [x] `create-flow-from-def` - Create flow from raw clientdata JSON (no template required)
- [x] `get-flow-def-template` - Get pre-built flow definition templates
- [x] `get-flow-runs` - Get flow run history
- [x] `cancel-flow-run` - Cancel a running flow instance
- [x] `resubmit-flow-run` - Retry a failed flow run

### Phase 2: Advanced Operations (Weeks 3-4) ⚠️ PARTIAL (1/6)

- [ ] **Service Methods**
  - [x] `updateFlowDefinition()` - ✅ Implementation complete (with state management: deactivate→update→reactivate)
  - [ ] `bulkEnableFlows()` - ❌ NOT IMPLEMENTED
  - [ ] `bulkDisableFlows()` - ❌ NOT IMPLEMENTED
  - [ ] `exportFlowDefinition()` - ❌ NOT IMPLEMENTED
  - [ ] `importFlowDefinition()` - ❌ NOT IMPLEMENTED
  - [ ] `compareFlowDefinitions()` - ❌ NOT IMPLEMENTED (NEW)

- [ ] **Tool Registrations**
  - [x] `update-flow-definition` - ✅ Tool registered
  - [ ] `bulk-enable-flows` - ❌ NOT REGISTERED
  - [ ] `bulk-disable-flows` - ❌ NOT REGISTERED
  - [ ] `export-flow-definition` - ❌ NOT REGISTERED
  - [ ] `import-flow-definition` - ❌ NOT REGISTERED
  - [ ] `compare-flow-definitions` - ❌ NOT REGISTERED (NEW)

- [ ] **Testing**
  - [ ] Unit tests: Phase 2 service methods
  - [ ] Integration tests: Phase 2 tools
  - [ ] Manual testing: Phase 2 checklist

- [ ] **Documentation**
  - [ ] Tool reference: Phase 2 tools (6 tools)
  - [ ] Update documentation with export/import examples
  - [ ] Update release notes v27.0.0-beta.2

- [ ] **Release**
  - [ ] Publish v27.0.0-beta.2
  - [ ] Beta testing complete
  - [ ] Beta feedback incorporated

### Phase 3: Helper Tools (Weeks 5-6) ❌ NOT STARTED

- [ ] **Service Methods**
  - [ ] `validateFlowJson()` - ❌ NOT IMPLEMENTED
  - [ ] `updateConnectionReferences()` - ❌ NOT IMPLEMENTED
  - [ ] `getFlowTemplate()` - ❌ NOT IMPLEMENTED (note: `get-flow-def-template` partially covers this)
  - [ ] `getFlowDependencies()` - ❌ NOT IMPLEMENTED (NEW)
  - [ ] `detectFlowAntipatterns()` - ❌ NOT IMPLEMENTED (NEW)

- [ ] **Tool Registrations**
  - [ ] `validate-flow-json` - ❌ NOT REGISTERED
  - [ ] `update-connection-references` - ❌ NOT REGISTERED
  - [ ] `get-flow-template` - ❌ NOT REGISTERED
  - [ ] `get-flow-dependencies` - ❌ NOT REGISTERED (NEW)
  - [ ] `detect-flow-antipatterns` - ❌ NOT REGISTERED (NEW)

- [ ] **Templates**
  - [ ] Template: manual-trigger
  - [ ] Template: dataverse-trigger-create
  - [ ] Template: dataverse-trigger-update
  - [ ] Template: scheduled-daily
  - [ ] Template: http-request
  - [ ] Template: approval

- [ ] **Testing**
  - [ ] Unit tests: Phase 3 service methods
  - [ ] Integration tests: Phase 3 tools
  - [ ] Manual testing: Phase 3 checklist
  - [ ] End-to-end testing: All 3 phases

- [ ] **Documentation**
  - [ ] Tool reference: Phase 3 tools (5 tools)
  - [ ] Template documentation (usage examples)
  - [ ] Update release notes v27.0.0-beta.3

- [ ] **Release**
  - [ ] Publish v27.0.0-beta.3
  - [ ] Beta testing complete
  - [ ] Beta feedback incorporated

### Phase 4: Governance & Troubleshooting (Weeks 7-8) ❌ NOT STARTED (NEW)

- [ ] **Service Methods**
  - [ ] `transferFlowOwnership()` - ❌ NOT IMPLEMENTED
  - [ ] `shareFlow()` - ❌ NOT IMPLEMENTED
  - [ ] `getFlowSharing()` - ❌ NOT IMPLEMENTED
  - [ ] `analyzeFlowRuns()` - ❌ NOT IMPLEMENTED
  - [ ] `listConnectionReferences()` - ❌ NOT IMPLEMENTED
  - [ ] `listEnvironmentVariables()` - ❌ NOT IMPLEMENTED
  - [ ] `updateEnvironmentVariable()` - ❌ NOT IMPLEMENTED

- [ ] **Tool Registrations**
  - [ ] `transfer-flow-ownership` - ❌ NOT REGISTERED
  - [ ] `share-flow` - ❌ NOT REGISTERED
  - [ ] `get-flow-sharing` - ❌ NOT REGISTERED
  - [ ] `analyze-flow-runs` - ❌ NOT REGISTERED
  - [ ] `list-connection-references` - ❌ NOT REGISTERED
  - [ ] `list-environment-variables` - ❌ NOT REGISTERED
  - [ ] `update-environment-variable` - ❌ NOT REGISTERED

- [ ] **Testing**
  - [ ] Unit tests: Phase 4 service methods
  - [ ] Integration tests: Phase 4 tools
  - [ ] Manual testing: Phase 4 checklist
  - [ ] End-to-end testing: All 4 phases

- [ ] **Documentation**
  - [ ] Tool reference: Phase 4 tools (7 tools)
  - [ ] Governance workflow examples
  - [ ] Finalize release notes v27.0.0

- [ ] **Release**
  - [ ] Final testing complete
  - [ ] Documentation review complete
  - [ ] Publish v27.0.0 (production)
  - [ ] Create GitHub release
  - [ ] Announce on GitHub Discussions

---

## Success Metrics

### Quantitative Metrics

- **Code Coverage:** > 95% for flow-related service methods
- **Integration Test Success Rate:** 100% (all tests passing)
- **Beta Adoption:** > 10 beta testers provide feedback
- **Documentation Completeness:** 100% (all tools documented with examples)
- **Bug Reports:** < 5 critical bugs reported in beta

### Qualitative Metrics

- **User Feedback:** Positive sentiment on ease of use
- **Documentation Quality:** Users can complete tasks without asking questions
- **Error Message Clarity:** Users understand errors and know how to fix them
- **API Stability:** No breaking changes required after beta release

### Success Criteria for Release

- [ ] All 23 tools implemented and tested (currently 6/23)
- [ ] All integration tests passing
- [ ] Manual testing checklist 100% complete
- [ ] Documentation complete and accurate
- [ ] Beta feedback addressed
- [ ] No critical bugs
- [ ] Code coverage > 95%
- [ ] Release notes finalized

---

## Appendix

### A. Flow Definition Schema Reference

**Top-level structure:**
```json
{
  "properties": {
    "connectionReferences": { /* connections */ },
    "definition": { /* flow logic */ }
  }
}
```

**Connection reference structure:**
```json
{
  "shared_commondataserviceforapps": {
    "runtimeSource": "embedded",
    "connection": {
      "connectionReferenceLogicalName": "cr123_connection"
    },
    "api": {
      "name": "shared_commondataserviceforapps"
    }
  }
}
```

**Definition structure:**
```json
{
  "$schema": "https://schema.management.azure.com/providers/Microsoft.Logic/schemas/2016-06-01/workflowdefinition.json#",
  "contentVersion": "1.0.0.0",
  "parameters": { /* flow parameters */ },
  "triggers": { /* trigger definitions */ },
  "actions": { /* action definitions */ },
  "outputs": {}
}
```

### B. Dataverse Workflow Entity Fields

| Field              | Type        | Description                                    |
|--------------------|-------------|------------------------------------------------|
| workflowid         | GUID        | Primary key                                    |
| name               | string(100) | Flow display name                              |
| category           | int         | 0=Workflow, 5=Flow, 2=BusinessRule             |
| type               | int         | 1=Definition, 2=Activation                     |
| statecode          | int         | 0=Draft, 1=Activated, 2=Suspended              |
| statuscode         | int         | 1=Draft, 2=Activated                           |
| primaryentity      | string(100) | Target entity or "none"                        |
| clientdata         | text        | Flow definition JSON (stringified)             |
| description        | text        | User-facing description                        |
| ismanaged          | boolean     | Is managed solution component                  |
| createdon          | datetime    | Creation timestamp                             |
| modifiedon         | datetime    | Last modified timestamp                        |
| _ownerid_value     | GUID        | Owner reference                                |

### C. Common Flow Connector API Names

| Connector                      | API Name                                   |
|--------------------------------|--------------------------------------------|
| Microsoft Dataverse            | shared_commondataserviceforapps            |
| SharePoint                     | shared_sharepointonline                    |
| Office 365 Outlook             | shared_office365                           |
| Office 365 Users               | shared_office365users                      |
| Approvals                      | shared_approvals                           |
| Microsoft Teams                | shared_teams                               |
| HTTP                           | shared_webcontents                         |
| Azure Blob Storage             | shared_azureblob                           |
| SQL Server                     | shared_sql                                 |

### D. Useful Resources

- [Work with cloud flows using code - Microsoft Learn](https://learn.microsoft.com/en-us/power-automate/manage-flows-with-code)
- [Create Power Automate Cloud Flow Programmatically](https://blog.magnetismsolutions.com/blog/paulnieuwelaar/2021/04/20/create-power-automate-cloud-flow-programmatically-in-ms-dataverse)
- [Dataverse Web API Reference](https://learn.microsoft.com/en-us/power-apps/developer/data-platform/webapi/reference/workflow)
- [Flows - The Inner Workings: Dissecting Power Automate Flows](https://pnp.github.io/blog/post/flows-inner-workings-dissecting-power-automate-flows/)

---

**End of Implementation Plan**

*This plan will be updated as implementation progresses and new requirements emerge.*
