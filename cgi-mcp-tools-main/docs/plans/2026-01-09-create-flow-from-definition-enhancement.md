# Create Flow From Definition Enhancement Plan

**Version:** 1.0
**Date:** 2026-01-09
**Target Release:** v27.0.0 (or v28.0.0)
**Package:** `@mcp-consultant-tools/powerplatform-customization`
**Related Plan:** `flow-tools-implementation-plan.md`

## Problem Statement

The current `create-flow` tool **requires an existing template flow** to copy from:

```typescript
async createFlow(
  name: string,
  templateFlowId: string,  // ❌ REQUIRED - no way to create from scratch
  options: CreateFlowOptions = {}
): Promise<CreateFlowResult>
```

**This is a limitation of our implementation, NOT the API.**

According to [Microsoft Learn - Work with cloud flows using code](https://learn.microsoft.com/en-us/power-automate/manage-flows-with-code), flows can be created directly by providing the `clientdata` JSON:

```http
POST /api/data/v9.2/workflows
{
  "category": 5,
  "name": "My Flow",
  "type": 1,
  "primaryentity": "none",
  "clientdata": "{...flow definition JSON...}"
}
```

**User Impact:** In environments with no existing custom flows (only system flows), users cannot create flows programmatically.

---

## Proposed Solution

### New Tool: `create-flow-from-definition`

Create flows directly from a clientdata JSON definition, bypassing the template requirement.

### New Tool: `get-flow-definition-template`

Provide pre-built clientdata templates for common flow patterns (Dataverse triggers, conditions, update actions).

---

## Technical Design

### 1. New Service Method: `createFlowFromDefinition()`

**Location:** `packages/powerplatform-core/src/services/WorkflowManagementService.ts`

```typescript
interface CreateFlowFromDefinitionOptions {
  description?: string;
  primaryEntity?: string;  // Defaults to "none"
  state?: 'draft' | 'activated';
}

interface CreateFlowFromDefinitionResult {
  success: boolean;
  flowId: string;
  flowName: string;
  state: string;
  warnings: string[];
}

/**
 * Create a new Power Automate flow from a clientdata definition (no template required)
 */
async createFlowFromDefinition(
  name: string,
  clientData: string | object,  // Accept both stringified JSON and object
  options: CreateFlowFromDefinitionOptions = {}
): Promise<CreateFlowFromDefinitionResult> {
  // 1. Normalize clientData to string
  const clientDataString = typeof clientData === 'string'
    ? clientData
    : JSON.stringify(clientData);

  // 2. Validate JSON structure
  const validation = this.validateFlowClientData(clientDataString);
  if (!validation.isValid) {
    throw new Error(`Invalid flow definition: ${validation.errors.join(', ')}`);
  }

  // 3. Generate new flow ID
  const newFlowId = crypto.randomUUID();

  // 4. Create workflow record
  const createPayload = {
    workflowid: newFlowId,
    name: name,
    category: 5,                              // Cloud Flow
    type: 1,                                  // Definition
    statecode: options.state === 'activated' ? 1 : 0,
    statuscode: options.state === 'activated' ? 2 : 1,
    primaryentity: options.primaryEntity || 'none',
    clientdata: clientDataString,
    description: options.description || ''
  };

  // 5. Execute POST request
  await this.client.makeRequest(
    'api/data/v9.2/workflows',
    'POST',
    createPayload
  );

  // 6. Audit log
  auditLogger.log({
    operation: 'create-flow-from-definition',
    operationType: 'CREATE',
    componentType: 'flow',
    componentName: name,
    componentId: newFlowId,
    parameters: { state: options.state || 'draft' },
    success: true,
  });

  return {
    success: true,
    flowId: newFlowId,
    flowName: name,
    state: options.state || 'draft',
    warnings: validation.warnings
  };
}
```

### 2. New Service Method: `getFlowDefinitionTemplate()`

**Pre-built templates for common patterns:**

```typescript
type FlowTemplateType =
  | 'dataverse-on-create'
  | 'dataverse-on-update'
  | 'dataverse-on-delete'
  | 'scheduled-recurrence'
  | 'manual-trigger'
  | 'http-request';

interface FlowDefinitionTemplate {
  templateType: FlowTemplateType;
  name: string;
  description: string;
  clientData: object;  // The actual clientdata structure
  placeholders: Array<{
    path: string;           // JSON path to placeholder
    placeholder: string;    // e.g., "{{ENTITY_NAME}}"
    description: string;    // e.g., "Logical name of the entity to trigger on"
    example: string;        // e.g., "assurance_strikeaction"
  }>;
  connectionReferences: Array<{
    name: string;
    apiName: string;
    description: string;
    required: boolean;
  }>;
}

async getFlowDefinitionTemplate(
  templateType: FlowTemplateType
): Promise<FlowDefinitionTemplate> {
  // Return pre-built template with placeholders
}
```

### 3. Pre-Built Templates

#### Template: `dataverse-on-create`

Flow that triggers when a Dataverse record is created:

```json
{
  "properties": {
    "connectionReferences": {
      "shared_commondataserviceforapps": {
        "runtimeSource": "embedded",
        "connection": {},
        "api": {
          "name": "shared_commondataserviceforapps"
        }
      }
    },
    "definition": {
      "$schema": "https://schema.management.azure.com/providers/Microsoft.Logic/schemas/2016-06-01/workflowdefinition.json#",
      "contentVersion": "1.0.0.0",
      "parameters": {
        "$connections": { "defaultValue": {}, "type": "Object" },
        "$authentication": { "defaultValue": {}, "type": "SecureObject" }
      },
      "triggers": {
        "When_a_row_is_added": {
          "type": "OpenApiConnectionWebhook",
          "inputs": {
            "host": {
              "connectionName": "shared_commondataserviceforapps",
              "operationId": "SubscribeWebhookTrigger",
              "apiId": "/providers/Microsoft.PowerApps/apis/shared_commondataserviceforapps"
            },
            "parameters": {
              "subscriptionRequest/message": 1,
              "subscriptionRequest/entityname": "{{ENTITY_NAME}}",
              "subscriptionRequest/scope": 4
            },
            "authentication": "@parameters('$authentication')"
          }
        }
      },
      "actions": {}
    }
  },
  "schemaVersion": "1.0.0.0"
}
```

#### Template: `dataverse-on-create-with-condition-and-update`

Complete flow template for the user's original request (trigger on create, check field, update if empty):

```json
{
  "properties": {
    "connectionReferences": {
      "shared_commondataserviceforapps": {
        "runtimeSource": "embedded",
        "connection": {},
        "api": { "name": "shared_commondataserviceforapps" }
      }
    },
    "definition": {
      "$schema": "https://schema.management.azure.com/providers/Microsoft.Logic/schemas/2016-06-01/workflowdefinition.json#",
      "contentVersion": "1.0.0.0",
      "parameters": {
        "$connections": { "defaultValue": {}, "type": "Object" },
        "$authentication": { "defaultValue": {}, "type": "SecureObject" }
      },
      "triggers": {
        "When_a_row_is_added": {
          "type": "OpenApiConnectionWebhook",
          "inputs": {
            "host": {
              "connectionName": "shared_commondataserviceforapps",
              "operationId": "SubscribeWebhookTrigger",
              "apiId": "/providers/Microsoft.PowerApps/apis/shared_commondataserviceforapps"
            },
            "parameters": {
              "subscriptionRequest/message": 1,
              "subscriptionRequest/entityname": "{{ENTITY_NAME}}",
              "subscriptionRequest/scope": 4
            },
            "authentication": "@parameters('$authentication')"
          }
        }
      },
      "actions": {
        "Condition_-_Check_if_field_is_empty": {
          "type": "If",
          "expression": {
            "equals": [
              "@triggerOutputs()?['body/{{FIELD_LOGICAL_NAME}}']",
              "@null"
            ]
          },
          "actions": {
            "Update_row_-_Set_field_value": {
              "type": "OpenApiConnection",
              "inputs": {
                "host": {
                  "connectionName": "shared_commondataserviceforapps",
                  "operationId": "UpdateRecord",
                  "apiId": "/providers/Microsoft.PowerApps/apis/shared_commondataserviceforapps"
                },
                "parameters": {
                  "entityName": "{{ENTITY_NAME_PLURAL}}",
                  "recordId": "@triggerOutputs()?['body/{{PRIMARY_ID_FIELD}}']",
                  "item/{{FIELD_LOGICAL_NAME}}": "{{DEFAULT_VALUE}}"
                },
                "authentication": "@parameters('$authentication')"
              }
            }
          },
          "else": {
            "actions": {}
          },
          "runAfter": {}
        }
      }
    }
  },
  "schemaVersion": "1.0.0.0"
}
```

**Placeholders:**
| Placeholder | Description | Example |
|-------------|-------------|---------|
| `{{ENTITY_NAME}}` | Logical name (singular) | `assurance_strikeaction` |
| `{{ENTITY_NAME_PLURAL}}` | Plural name for API | `assurance_strikeactions` |
| `{{FIELD_LOGICAL_NAME}}` | Field to check/update | `assurance_teststring` |
| `{{PRIMARY_ID_FIELD}}` | Primary ID field | `assurance_strikeactionid` |
| `{{DEFAULT_VALUE}}` | Value to set if empty | `modified by agent created flow!` |

---

## Tool Definitions

### Tool: `create-flow-from-definition`

```typescript
server.tool(
  "create-flow-from-definition",
  "Create a new Power Automate flow from a clientdata JSON definition. " +
  "No template flow required - create flows from scratch. " +
  "Use get-flow-definition-template to get starter templates.",
  {
    name: z.string().describe("Display name for the new flow"),
    clientData: z.string().describe(
      "Flow definition JSON (stringified). Must include 'properties.definition' with triggers and actions. " +
      "Use get-flow-definition-template to get a starter template."
    ),
    description: z.string().optional().describe("Description for the new flow"),
    primaryEntity: z.string().optional().describe("Primary entity logical name (default: 'none')"),
    state: z.enum(['draft', 'activated']).optional().describe("Initial state (default: draft)")
  },
  async ({ name, clientData, description, primaryEntity, state }) => {
    const service = getPowerPlatformService();
    const result = await service.createFlowFromDefinition(name, clientData, {
      description,
      primaryEntity,
      state
    });
    return {
      content: [{ type: "text", text: JSON.stringify(result, null, 2) }]
    };
  }
);
```

### Tool: `get-flow-definition-template`

```typescript
server.tool(
  "get-flow-definition-template",
  "Get a pre-built Power Automate flow definition template. " +
  "Templates include placeholders that must be replaced before use. " +
  "Use with create-flow-from-definition to create flows from scratch.",
  {
    templateType: z.enum([
      'dataverse-on-create',
      'dataverse-on-update',
      'dataverse-on-delete',
      'dataverse-on-create-with-condition-and-update',
      'scheduled-recurrence',
      'manual-trigger',
      'http-request'
    ]).describe("Type of flow template to retrieve")
  },
  async ({ templateType }) => {
    const service = getPowerPlatformService();
    const template = await service.getFlowDefinitionTemplate(templateType);
    return {
      content: [{ type: "text", text: JSON.stringify(template, null, 2) }]
    };
  }
);
```

---

## Implementation Steps

### Phase 1: Core Implementation

- [ ] Add `createFlowFromDefinition()` method to `WorkflowManagementService`
- [ ] Add `validateFlowClientData()` helper method
- [ ] Register `create-flow-from-definition` tool in index.ts
- [ ] Add unit tests for new method
- [ ] Add integration test

### Phase 2: Templates

- [ ] Add `getFlowDefinitionTemplate()` method
- [ ] Implement templates:
  - [ ] `dataverse-on-create`
  - [ ] `dataverse-on-update`
  - [ ] `dataverse-on-delete`
  - [ ] `dataverse-on-create-with-condition-and-update`
  - [ ] `scheduled-recurrence`
  - [ ] `manual-trigger`
  - [ ] `http-request`
- [ ] Register `get-flow-definition-template` tool
- [ ] Add unit tests for templates
- [ ] Add integration test

### Phase 3: Documentation

- [ ] Update docs/documentation/powerplatform-customization.md
- [ ] Update docs/technical/POWERPLATFORM_TECHNICAL.md
- [ ] Update CLAUDE.md tool count
- [ ] Update README.md tool count
- [ ] Add to release notes

---

## Relationship to Existing Plan

This enhancement **extends** the existing `flow-tools-implementation-plan.md`:

| Existing Tool | Behavior | This Enhancement |
|---------------|----------|------------------|
| `create-flow` | Requires template flow | Keep as-is (simpler for cloning) |
| `get-flow-template` | Basic starter templates | Extend with more complete templates |
| **NEW** `create-flow-from-definition` | N/A | Creates flows without template |
| **NEW** `get-flow-definition-template` | N/A | Full clientdata templates with placeholders |

The existing `create-flow` tool remains useful for cloning scenarios. The new tools address the gap when no template flows exist.

---

## Success Criteria

1. **Can create flow without existing template** - Primary goal
2. **Templates cover common patterns** - Dataverse CRUD, scheduled, manual triggers
3. **Clear placeholder documentation** - Users understand what to replace
4. **Works in empty environments** - No dependency on existing custom flows
5. **Flows created are functional** - Can be activated and run successfully

---

## Files to Modify

| File | Changes |
|------|---------|
| `packages/powerplatform-core/src/services/WorkflowManagementService.ts` | Add `createFlowFromDefinition()`, `getFlowDefinitionTemplate()`, `validateFlowClientData()` |
| `packages/powerplatform-customization/src/PowerPlatformService.ts` | Add facade methods |
| `packages/powerplatform-customization/src/index.ts` | Register 2 new tools |
| `docs/documentation/powerplatform-customization.md` | Document new tools |
| `docs/technical/POWERPLATFORM_TECHNICAL.md` | Add implementation details |
| `CLAUDE.md` | Update tool count |
| `README.md` | Update tool count |
| `docs/release_notes/v27.0.0-beta.X.md` | Add feature description |

---

## References

- [Work with cloud flows using code - Microsoft Learn](https://learn.microsoft.com/en-us/power-automate/manage-flows-with-code)
- [Workflow table reference - Microsoft Learn](https://learn.microsoft.com/en-us/power-apps/developer/data-platform/reference/entities/workflow)
- [Create Power Automate Cloud Flow Programmatically - Magnetism Solutions](https://blog.magnetismsolutions.com/blog/paulnieuwelaar/2021/04/20/create-power-automate-cloud-flow-programmatically-in-ms-dataverse)
- [Existing flow-tools-implementation-plan.md](./flow-tools-implementation-plan.md)

---

**End of Enhancement Plan**
