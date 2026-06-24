# Automation Documentation Tools Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Enable AI agents to quickly find which flows/workflows modify specific Dataverse tables through auto-generated YAML metadata in descriptions.

**Architecture:** Two-tier approach: (1) Enhanced parsers extract `tablesModified` from flow/workflow definitions, (2) New tools in powerplatform package for search (read-only) and powerplatform-customization package for documentation (write operations). YAML metadata format preserves manual notes while enabling fast server-side filtering.

**Tech Stack:** TypeScript, Dataverse Web API (OData), Flow JSON parsing, Workflow XAML parsing, Zod schemas for MCP tool validation

---

## Phase 1: Parser Enhancements (powerplatform package)

### Task 1.1: Enhance parseFlowSummary - Add tablesModified extraction

**Files:**
- Modify: `packages/powerplatform/src/PowerPlatformService.ts` (parseFlowSummary method)
- Test: Manual testing with real flow definitions (no unit tests for this package per CLAUDE.md)

**Step 1: Locate parseFlowSummary method and change visibility**

Open: `packages/powerplatform/src/PowerPlatformService.ts`
Find: `private parseFlowSummary(` method (around line 800-900)
Change: `private parseFlowSummary(` to `public parseFlowSummary(` (needed for customization package to access)
Current return type: `{ triggerType, actions, connectors, hasConditions, hasLoops }`

**Step 2: Add tablesModified tracking for Dataverse actions**

After the existing action parsing logic, add:

```typescript
// Track tables modified by this flow
const tablesModified = new Set<string>();

// Extract tables from Dataverse write actions
for (const [actionName, action] of Object.entries(actions)) {
  const actionType = action.type;

  // Dataverse connector write actions
  if (actionType === 'OpenApiConnection' && action.inputs?.host?.operationId) {
    const operationId = action.inputs.host.operationId;
    if (['CreateRecord', 'UpdateRecord', 'DeleteRecord', 'UpsertRecord', 'AssociateRecords'].includes(operationId)) {
      const entityName = action.inputs?.parameters?.entityName;
      if (entityName && typeof entityName === 'string') {
        tablesModified.add(entityName.toLowerCase());
      }
    }
  }

  // HTTP actions calling Dataverse API
  if (actionType === 'Http' && action.inputs?.uri) {
    const uri = action.inputs.uri;
    const dataverseApiMatch = uri.match(/\/api\/data\/v\d+\.\d+\/([a-z_]+)/i);
    if (dataverseApiMatch && action.inputs.method && ['POST', 'PATCH', 'DELETE', 'PUT'].includes(action.inputs.method.toUpperCase())) {
      const entitySetName = dataverseApiMatch[1];
      tablesModified.add(entitySetName.toLowerCase());
    }
  }
}
```

**Step 3: Extract trigger information**

Add after tablesModified extraction:

```typescript
// Extract trigger information
let trigger = 'manual';
let triggerFields: string[] = [];

const triggerDefinition = flowDefinition?.properties?.definition?.triggers;
if (triggerDefinition) {
  const triggerKeys = Object.keys(triggerDefinition);
  if (triggerKeys.length > 0) {
    const firstTrigger = triggerDefinition[triggerKeys[0]];

    // Dataverse trigger (When a record is created/updated/deleted)
    if (firstTrigger.type === 'OpenApiConnectionWebhook' || firstTrigger.type === 'OpenApiConnection') {
      const entityName = firstTrigger.inputs?.parameters?.entityName;
      const operationId = firstTrigger.inputs?.host?.operationId || '';

      if (entityName) {
        if (operationId.includes('Create')) {
          trigger = `${entityName}.create`;
        } else if (operationId.includes('Update')) {
          trigger = `${entityName}.update`;
          // Extract trigger fields (filtering attributes)
          const filterExpression = firstTrigger.inputs?.parameters?.filterExpression;
          if (filterExpression && typeof filterExpression === 'string') {
            // Simple extraction of field names from OData filter
            const fieldMatches = filterExpression.matchAll(/([a-z_]+)\s*(?:eq|ne|gt|lt|ge|le)/gi);
            for (const match of fieldMatches) {
              triggerFields.push(match[1]);
            }
          }
        } else if (operationId.includes('Delete')) {
          trigger = `${entityName}.delete`;
        }
      }
    }
    // Recurrence trigger
    else if (firstTrigger.type === 'Recurrence') {
      trigger = 'scheduled';
    }
    // Manual trigger
    else if (firstTrigger.type === 'Request' || firstTrigger.type === 'manual') {
      trigger = 'manual';
    }
  }
}
```

**Step 4: Update return type and return statement**

Change return type from:
```typescript
private parseFlowSummary(flowDefinition: any): {
  triggerType: string;
  actions: string[];
  connectors: string[];
  hasConditions: boolean;
  hasLoops: boolean;
}
```

To:
```typescript
private parseFlowSummary(flowDefinition: any): {
  triggerType: string;
  actions: string[];
  connectors: string[];
  hasConditions: boolean;
  hasLoops: boolean;
  tablesModified: string[];
  trigger: string;
  triggerFields: string[];
}
```

Update return statement:
```typescript
return {
  triggerType,
  actions: actionsList,
  connectors: Array.from(connectorsUsed),
  hasConditions,
  hasLoops,
  tablesModified: Array.from(tablesModified),
  trigger,
  triggerFields
};
```

**Step 5: Build and verify compilation**

```bash
cd packages/powerplatform
npm run build
```

Expected: Build succeeds with no TypeScript errors

**Step 6: Commit parser enhancement**

```bash
git add packages/powerplatform/src/PowerPlatformService.ts
git commit -m "feat(powerplatform): enhance parseFlowSummary to extract tablesModified, trigger, triggerFields"
```

---

### Task 1.2: Enhance parseWorkflowXamlSummary - Add tablesModified extraction

**Files:**
- Modify: `packages/powerplatform/src/PowerPlatformService.ts` (parseWorkflowXamlSummary method)

**Step 1: Locate parseWorkflowXamlSummary method and change visibility**

Open: `packages/powerplatform/src/PowerPlatformService.ts`
Find: `private parseWorkflowXamlSummary(` method
Change: `private parseWorkflowXamlSummary(` to `public parseWorkflowXamlSummary(` (needed for customization package to access)

**Step 2: Add tablesModified extraction from XAML**

After existing entity action counting, add:

```typescript
// Extract tables modified from EntitySchemaName attributes
const tablesModified = new Set<string>();

// Pattern: <CreateEntity EntitySchemaName="contact" ...>
const createEntityMatches = xaml.matchAll(/<CreateEntity[^>]+EntitySchemaName="([^"]+)"/g);
for (const match of createEntityMatches) {
  tablesModified.add(match[1].toLowerCase());
}

// Pattern: <UpdateEntity EntitySchemaName="account" ...>
const updateEntityMatches = xaml.matchAll(/<UpdateEntity[^>]+EntitySchemaName="([^"]+)"/g);
for (const match of updateEntityMatches) {
  tablesModified.add(match[1].toLowerCase());
}

// Pattern: <AssignEntity EntitySchemaName="..." ...>
const assignEntityMatches = xaml.matchAll(/<AssignEntity[^>]+EntitySchemaName="([^"]+)"/g);
for (const match of assignEntityMatches) {
  tablesModified.add(match[1].toLowerCase());
}

// Pattern: <SetState EntitySchemaName="..." ...>
const setStateMatches = xaml.matchAll(/<SetState[^>]+EntitySchemaName="([^"]+)"/g);
for (const match of setStateMatches) {
  tablesModified.add(match[1].toLowerCase());
}
```

**Step 3: Extract trigger information from XAML**

Add after tablesModified extraction:

```typescript
// Extract trigger information
let trigger = 'manual';
let triggerFields: string[] = [];

// Check if workflow is triggered automatically
const triggerOnCreateMatch = xaml.match(/<TriggerOnCreate>([^<]+)<\/TriggerOnCreate>/);
const triggerOnDeleteMatch = xaml.match(/<TriggerOnDelete>([^<]+)<\/TriggerOnDelete>/);
const primaryEntityMatch = xaml.match(/<PrimaryEntity>([^<]+)<\/PrimaryEntity>/);

if (primaryEntityMatch) {
  const primaryEntity = primaryEntityMatch[1];

  if (triggerOnCreateMatch && triggerOnCreateMatch[1] === 'true') {
    trigger = `${primaryEntity}.create`;
  } else if (triggerOnDeleteMatch && triggerOnDeleteMatch[1] === 'true') {
    trigger = `${primaryEntity}.delete`;
  } else {
    // Default to update trigger for automatic workflows
    const triggerOnUpdateMatch = xaml.match(/<TriggerOnUpdate>([^<]+)<\/TriggerOnUpdate>/);
    if (triggerOnUpdateMatch && triggerOnUpdateMatch[1] === 'true') {
      trigger = `${primaryEntity}.update`;

      // Extract filtering attributes (trigger fields)
      const filteringAttributesMatch = xaml.match(/<FilteringAttributes>([^<]+)<\/FilteringAttributes>/);
      if (filteringAttributesMatch) {
        const attrs = filteringAttributesMatch[1].split(',').map(a => a.trim()).filter(a => a);
        triggerFields = attrs;
      }
    } else {
      trigger = 'manual';
    }
  }
}
```

**Step 4: Update return type and return statement**

Change return type from:
```typescript
private parseWorkflowXamlSummary(xaml: string): {
  createEntityCount: number;
  updateEntityCount: number;
  assignEntityCount: number;
  setStateCount: number;
}
```

To:
```typescript
private parseWorkflowXamlSummary(xaml: string): {
  createEntityCount: number;
  updateEntityCount: number;
  assignEntityCount: number;
  setStateCount: number;
  tablesModified: string[];
  trigger: string;
  triggerFields: string[];
}
```

Update return statement:
```typescript
return {
  createEntityCount,
  updateEntityCount,
  assignEntityCount,
  setStateCount,
  tablesModified: Array.from(tablesModified),
  trigger,
  triggerFields
};
```

**Step 5: Build and verify compilation**

```bash
cd packages/powerplatform
npm run build
```

Expected: Build succeeds with no TypeScript errors

**Step 6: Commit parser enhancement**

```bash
git add packages/powerplatform/src/PowerPlatformService.ts
git commit -m "feat(powerplatform): enhance parseWorkflowXamlSummary to extract tablesModified, trigger, triggerFields"
```

---

## Phase 2: Update Tools (powerplatform-customization package)

### Task 2.1: Add updateWorkflowDescription service method

**Files:**
- Modify: `packages/powerplatform-customization/src/PowerPlatformService.ts`

**Step 1: Add updateWorkflowDescription method**

Add method after existing workflow methods:

```typescript
/**
 * Update a workflow's description field
 * @param workflowId GUID of the workflow
 * @param description New description content
 * @returns Previous and new description
 */
async updateWorkflowDescription(
  workflowId: string,
  description: string
): Promise<{
  success: boolean;
  previousDescription: string;
  newDescription: string;
}> {
  const accessToken = await this.getAccessToken();

  // First, get current description for audit trail
  const getResponse = await fetch(
    `${this.baseUrl}/api/data/v9.2/workflows(${workflowId})?$select=description`,
    {
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Accept': 'application/json',
        'OData-MaxVersion': '4.0',
        'OData-Version': '4.0'
      }
    }
  );

  if (!getResponse.ok) {
    throw new Error(`Failed to fetch workflow: ${getResponse.status} ${getResponse.statusText}`);
  }

  const currentData = await getResponse.json();
  const previousDescription = currentData.description || '';

  // Update description
  const updateResponse = await fetch(
    `${this.baseUrl}/api/data/v9.2/workflows(${workflowId})`,
    {
      method: 'PATCH',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'OData-MaxVersion': '4.0',
        'OData-Version': '4.0'
      },
      body: JSON.stringify({ description })
    }
  );

  if (!updateResponse.ok) {
    const errorText = await updateResponse.text();
    throw new Error(`Failed to update workflow description: ${updateResponse.status} ${errorText}`);
  }

  return {
    success: true,
    previousDescription,
    newDescription: description
  };
}
```

**Step 2: Build and verify compilation**

```bash
cd packages/powerplatform-customization
npm run build
```

Expected: Build succeeds

**Step 3: Commit service method**

```bash
git add packages/powerplatform-customization/src/PowerPlatformService.ts
git commit -m "feat(powerplatform-customization): add updateWorkflowDescription method"
```

---

### Task 2.2: Add updateFlowDescription service method

**Files:**
- Modify: `packages/powerplatform-customization/src/PowerPlatformService.ts`

**Step 1: Add updateFlowDescription method**

Add method after updateWorkflowDescription:

```typescript
/**
 * Update a Power Automate flow's description field
 * @param flowId GUID of the flow (workflowid in workflows entity)
 * @param description New description content
 * @returns Previous and new description
 */
async updateFlowDescription(
  flowId: string,
  description: string
): Promise<{
  success: boolean;
  previousDescription: string;
  newDescription: string;
}> {
  // Flows and workflows share the same entity and update mechanism
  // The only difference is category (5 = flow, 0 = workflow)
  return this.updateWorkflowDescription(flowId, description);
}
```

**Step 2: Build and verify compilation**

```bash
cd packages/powerplatform-customization
npm run build
```

Expected: Build succeeds

**Step 3: Commit service method**

```bash
git add packages/powerplatform-customization/src/PowerPlatformService.ts
git commit -m "feat(powerplatform-customization): add updateFlowDescription method (delegates to updateWorkflowDescription)"
```

---

### Task 2.3: Register update-workflow-description tool

**Files:**
- Modify: `packages/powerplatform-customization/src/index.ts`

**Step 1: Add Zod schema for update-workflow-description**

Add after existing tool schemas:

```typescript
const UpdateWorkflowDescriptionSchema = z.object({
  workflowId: z.string().describe('GUID of the workflow'),
  description: z.string().describe('New description content')
});
```

**Step 2: Register update-workflow-description tool**

Add in tool registration section:

```typescript
server.tool(
  'update-workflow-description',
  'Update a classic workflow\'s description field',
  UpdateWorkflowDescriptionSchema,
  async (args) => {
    const service = getPowerPlatformCustomizationService();
    const result = await service.updateWorkflowDescription(
      args.workflowId,
      args.description
    );

    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify(result, null, 2)
      }]
    };
  }
);
```

**Step 3: Build and verify compilation**

```bash
cd packages/powerplatform-customization
npm run build
```

Expected: Build succeeds

**Step 4: Commit tool registration**

```bash
git add packages/powerplatform-customization/src/index.ts
git commit -m "feat(powerplatform-customization): register update-workflow-description tool"
```

---

### Task 2.4: Register update-flow-description tool

**Files:**
- Modify: `packages/powerplatform-customization/src/index.ts`

**Step 1: Add Zod schema for update-flow-description**

Add after UpdateWorkflowDescriptionSchema:

```typescript
const UpdateFlowDescriptionSchema = z.object({
  flowId: z.string().describe('GUID of the flow (workflowid)'),
  description: z.string().describe('New description content')
});
```

**Step 2: Register update-flow-description tool**

Add after update-workflow-description tool:

```typescript
server.tool(
  'update-flow-description',
  'Update a Power Automate flow\'s description field',
  UpdateFlowDescriptionSchema,
  async (args) => {
    const service = getPowerPlatformCustomizationService();
    const result = await service.updateFlowDescription(
      args.flowId,
      args.description
    );

    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify(result, null, 2)
      }]
    };
  }
);
```

**Step 3: Build and verify compilation**

```bash
cd packages/powerplatform-customization
npm run build
```

Expected: Build succeeds

**Step 4: Commit tool registration**

```bash
git add packages/powerplatform-customization/src/index.ts
git commit -m "feat(powerplatform-customization): register update-flow-description tool"
```

---

## Phase 3: Document Tool (powerplatform-customization package)

### Task 3.1: Add YAML generation helper

**Files:**
- Modify: `packages/powerplatform-customization/src/PowerPlatformService.ts`

**Step 1: Add generateAutomationYaml helper method**

Add private helper method:

```typescript
/**
 * Generate YAML metadata block for automation documentation
 */
private generateAutomationYaml(analysis: {
  tablesModified: string[];
  trigger: string;
  triggerFields: string[];
  actions: string[];
}): string {
  const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD

  return `[AUTO-DOCS:v1]
tables_modified: ${analysis.tablesModified.join(', ') || 'none'}
trigger: ${analysis.trigger}
trigger_fields: ${analysis.triggerFields.join(', ') || 'none'}
actions: ${analysis.actions.join(', ')}
analyzed: ${today}
---`;
}
```

**Step 2: Build and verify**

```bash
cd packages/powerplatform-customization
npm run build
```

Expected: Build succeeds

**Step 3: Commit helper**

```bash
git add packages/powerplatform-customization/src/PowerPlatformService.ts
git commit -m "feat(powerplatform-customization): add generateAutomationYaml helper"
```

---

### Task 3.2: Add description merging helper

**Files:**
- Modify: `packages/powerplatform-customization/src/PowerPlatformService.ts`

**Step 1: Add mergeDescriptionWithYaml helper method**

Add private helper method:

```typescript
/**
 * Merge YAML metadata with existing description, preserving manual notes
 */
private mergeDescriptionWithYaml(
  yamlBlock: string,
  existingDescription: string
): string {
  // Case 1: Empty description
  if (!existingDescription || existingDescription.trim() === '') {
    return `${yamlBlock}\n[Manual notes below this line are preserved on re-analysis]`;
  }

  // Case 2: Has [AUTO-DOCS: tag - extract and preserve content after ---
  const autoDocsMatch = existingDescription.match(/\[AUTO-DOCS:v\d+\]([\s\S]*?)^---$/m);
  if (autoDocsMatch) {
    const separatorIndex = existingDescription.indexOf('---', autoDocsMatch.index!);
    const manualNotes = existingDescription.substring(separatorIndex + 3).trim();

    if (manualNotes) {
      return `${yamlBlock}\n${manualNotes}`;
    } else {
      return `${yamlBlock}\n[Manual notes below this line are preserved on re-analysis]`;
    }
  }

  // Case 3: Has content but no [AUTO-DOCS: tag - treat entire content as manual notes
  return `${yamlBlock}\n${existingDescription.trim()}`;
}
```

**Step 2: Build and verify**

```bash
cd packages/powerplatform-customization
npm run build
```

Expected: Build succeeds

**Step 3: Commit helper**

```bash
git add packages/powerplatform-customization/src/PowerPlatformService.ts
git commit -m "feat(powerplatform-customization): add mergeDescriptionWithYaml helper"
```

---

### Task 3.3: Add documentAutomation service method

**Files:**
- Modify: `packages/powerplatform-customization/src/PowerPlatformService.ts`

**Step 1: Import PowerPlatformService from base package**

Add at top of file:

```typescript
import { PowerPlatformService as PowerPlatformReadOnlyService } from '@mcp-consultant-tools/powerplatform';
```

**Step 2: Add documentAutomation method**

Add method:

```typescript
/**
 * Analyze and document a flow or workflow with YAML metadata
 * @param automationId GUID of the flow or workflow
 * @param type Optional type specification ('flow' | 'workflow')
 * @returns Analysis results and description update status
 */
async documentAutomation(
  automationId: string,
  type?: 'flow' | 'workflow'
): Promise<{
  analysis: {
    tablesModified: string[];
    trigger: string;
    triggerFields: string[];
    actions: string[];
  };
  descriptionUpdated: boolean;
  previousDescription: string;
  newDescription: string;
}> {
  const accessToken = await this.getAccessToken();

  // Fetch automation to detect type and get current description
  const response = await fetch(
    `${this.baseUrl}/api/data/v9.2/workflows(${automationId})?$select=category,description,clientdata`,
    {
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Accept': 'application/json',
        'OData-MaxVersion': '4.0',
        'OData-Version': '4.0'
      }
    }
  );

  if (!response.ok) {
    throw new Error(`Failed to fetch automation: ${response.status} ${response.statusText}`);
  }

  const automation = await response.json();
  const previousDescription = automation.description || '';

  // Detect type if not provided (category 5 = flow, 0 = workflow)
  const detectedType = type || (automation.category === 5 ? 'flow' : 'workflow');

  let analysis: any;

  if (detectedType === 'flow') {
    // Parse flow definition from clientdata
    if (!automation.clientdata) {
      throw new Error('Flow has no clientdata (definition)');
    }

    const flowDefinition = JSON.parse(automation.clientdata);

    // Use enhanced parser from base package
    const readOnlyService = new PowerPlatformReadOnlyService(
      this.baseUrl,
      this.clientId,
      this.clientSecret,
      this.tenantId
    );

    // Call public method from base package
    const summary = readOnlyService.parseFlowSummary(flowDefinition);

    analysis = {
      tablesModified: summary.tablesModified,
      trigger: summary.trigger,
      triggerFields: summary.triggerFields,
      actions: summary.actions
    };
  } else {
    // Fetch workflow XAML
    const xamlResponse = await fetch(
      `${this.baseUrl}/api/data/v9.2/workflows(${automationId})?$select=xaml`,
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Accept': 'application/json',
          'OData-MaxVersion': '4.0',
          'OData-Version': '4.0'
        }
      }
    );

    if (!xamlResponse.ok) {
      throw new Error(`Failed to fetch workflow XAML: ${xamlResponse.status}`);
    }

    const xamlData = await xamlResponse.json();

    if (!xamlData.xaml) {
      throw new Error('Workflow has no XAML definition');
    }

    // Use enhanced parser from base package
    const readOnlyService = new PowerPlatformReadOnlyService(
      this.baseUrl,
      this.clientId,
      this.clientSecret,
      this.tenantId
    );

    const summary = readOnlyService.parseWorkflowXamlSummary(xamlData.xaml);

    // Get action types from XAML
    const actions: string[] = [];
    if (summary.createEntityCount > 0) actions.push('create_record');
    if (summary.updateEntityCount > 0) actions.push('update_record');
    if (summary.assignEntityCount > 0) actions.push('assign_record');
    if (summary.setStateCount > 0) actions.push('set_state');

    analysis = {
      tablesModified: summary.tablesModified,
      trigger: summary.trigger,
      triggerFields: summary.triggerFields,
      actions
    };
  }

  // Generate YAML and merge with existing description
  const yamlBlock = this.generateAutomationYaml(analysis);
  const newDescription = this.mergeDescriptionWithYaml(yamlBlock, previousDescription);

  // Update description
  const updateResult = await this.updateWorkflowDescription(automationId, newDescription);

  return {
    analysis,
    descriptionUpdated: updateResult.success,
    previousDescription: updateResult.previousDescription,
    newDescription: updateResult.newDescription
  };
}
```

**Step 3: Build and verify compilation**

```bash
cd packages/powerplatform-customization
npm run build
```

Expected: Build succeeds

**Step 4: Commit service method**

```bash
git add packages/powerplatform-customization/src/PowerPlatformService.ts
git commit -m "feat(powerplatform-customization): add documentAutomation method with YAML generation"
```

---

### Task 3.4: Register document-automation tool

**Files:**
- Modify: `packages/powerplatform-customization/src/index.ts`

**Step 1: Add Zod schema**

Add schema:

```typescript
const DocumentAutomationSchema = z.object({
  automationId: z.string().describe('GUID of the flow or workflow'),
  type: z.enum(['flow', 'workflow']).optional().describe('Type of automation (auto-detected if not provided)')
});
```

**Step 2: Register tool**

Add tool registration:

```typescript
server.tool(
  'document-automation',
  'Analyze a flow or workflow and update its description with YAML metadata (tables modified, trigger, actions)',
  DocumentAutomationSchema,
  async (args) => {
    const service = getPowerPlatformCustomizationService();
    const result = await service.documentAutomation(
      args.automationId,
      args.type
    );

    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify(result, null, 2)
      }]
    };
  }
);
```

**Step 3: Build and verify**

```bash
cd packages/powerplatform-customization
npm run build
```

Expected: Build succeeds

**Step 4: Commit tool registration**

```bash
git add packages/powerplatform-customization/src/index.ts
git commit -m "feat(powerplatform-customization): register document-automation tool"
```

---

## Phase 4: Search Tools (powerplatform package)

### Task 4.1: Add findDocumentedAutomationsByTable service method

**Files:**
- Modify: `packages/powerplatform/src/PowerPlatformService.ts`

**Step 1: Add findDocumentedAutomationsByTable method**

Add method:

```typescript
/**
 * Find automations with YAML metadata indicating they modify a specific table
 * Fast server-side search using OData contains() filter
 */
async findDocumentedAutomationsByTable(
  tableName: string,
  options: {
    includeFlows?: boolean;
    includeWorkflows?: boolean;
    activeOnly?: boolean;
  } = {}
): Promise<{
  matches: Array<{
    id: string;
    name: string;
    type: 'flow' | 'workflow';
    tablesModified: string[];
    trigger: string;
    description: string;
  }>;
  undocumentedCount: number;
  searchedCount: number;
}> {
  const {
    includeFlows = true,
    includeWorkflows = true,
    activeOnly = true
  } = options;

  const accessToken = await this.getAccessToken();

  // Build filter
  const filters: string[] = [];

  // Filter by type (category)
  const categoryFilters: string[] = [];
  if (includeFlows) categoryFilters.push('category eq 5');
  if (includeWorkflows) categoryFilters.push('category eq 0');
  if (categoryFilters.length > 0) {
    filters.push(`(${categoryFilters.join(' or ')})`);
  }

  // Filter by state (active only)
  if (activeOnly) {
    filters.push('statecode eq 1'); // 1 = activated
  }

  // Filter by documentation presence
  filters.push("contains(description, 'tables_modified:')");
  filters.push(`contains(description, '${tableName}')`);

  const filterString = filters.join(' and ');

  // Query documented automations
  const documentedResponse = await fetch(
    `${this.baseUrl}/api/data/v9.2/workflows?$select=workflowid,name,category,description&$filter=${encodeURIComponent(filterString)}`,
    {
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Accept': 'application/json',
        'OData-MaxVersion': '4.0',
        'OData-Version': '4.0',
        'Prefer': 'odata.maxpagesize=500'
      }
    }
  );

  if (!documentedResponse.ok) {
    throw new Error(`Failed to query documented automations: ${documentedResponse.status}`);
  }

  const documentedData = await documentedResponse.json();

  // Query all automations (to count undocumented)
  const allFilters = filters.filter(f => !f.includes('tables_modified') && !f.includes(tableName));
  const allFilterString = allFilters.join(' and ');

  const allResponse = await fetch(
    `${this.baseUrl}/api/data/v9.2/workflows?$select=workflowid&$filter=${encodeURIComponent(allFilterString)}`,
    {
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Accept': 'application/json',
        'OData-MaxVersion': '4.0',
        'OData-Version': '4.0',
        'Prefer': 'odata.maxpagesize=500'
      }
    }
  );

  if (!allResponse.ok) {
    throw new Error(`Failed to query all automations: ${allResponse.status}`);
  }

  const allData = await allResponse.json();

  // Parse documented automations to extract metadata
  const matches = documentedData.value.map((workflow: any) => {
    // Extract tables_modified from YAML block
    const tablesModifiedMatch = workflow.description?.match(/tables_modified:\s*([^\n]+)/);
    const tablesModified = tablesModifiedMatch
      ? tablesModifiedMatch[1].split(',').map((t: string) => t.trim()).filter((t: string) => t && t !== 'none')
      : [];

    // Extract trigger
    const triggerMatch = workflow.description?.match(/trigger:\s*([^\n]+)/);
    const trigger = triggerMatch ? triggerMatch[1].trim() : 'unknown';

    return {
      id: workflow.workflowid,
      name: workflow.name,
      type: workflow.category === 5 ? 'flow' as const : 'workflow' as const,
      tablesModified,
      trigger,
      description: workflow.description || ''
    };
  });

  return {
    matches,
    undocumentedCount: allData.value.length - documentedData.value.length,
    searchedCount: allData.value.length
  };
}
```

**Step 2: Build and verify**

```bash
cd packages/powerplatform
npm run build
```

Expected: Build succeeds

**Step 3: Commit service method**

```bash
git add packages/powerplatform/src/PowerPlatformService.ts
git commit -m "feat(powerplatform): add findDocumentedAutomationsByTable method"
```

---

### Task 4.2: Add analyzeUndocumentedAutomations service method

**Files:**
- Modify: `packages/powerplatform/src/PowerPlatformService.ts`

**Step 1: Add analyzeUndocumentedAutomations method**

Add method:

```typescript
/**
 * Deep analysis of automations lacking YAML metadata
 * Fetches and parses definitions to find which tables they modify
 */
async analyzeUndocumentedAutomations(
  tableName: string,
  options: {
    includeFlows?: boolean;
    includeWorkflows?: boolean;
    activeOnly?: boolean;
    maxToAnalyze?: number;
  } = {}
): Promise<{
  matches: Array<{
    id: string;
    name: string;
    type: 'flow' | 'workflow';
    tablesModified: string[];
    trigger: string;
    documented: false;
  }>;
  analyzedCount: number;
  skippedCount: number;
}> {
  const {
    includeFlows = true,
    includeWorkflows = true,
    activeOnly = true,
    maxToAnalyze = 50
  } = options;

  const accessToken = await this.getAccessToken();

  // Build filter for undocumented automations
  const filters: string[] = [];

  // Filter by type
  const categoryFilters: string[] = [];
  if (includeFlows) categoryFilters.push('category eq 5');
  if (includeWorkflows) categoryFilters.push('category eq 0');
  if (categoryFilters.length > 0) {
    filters.push(`(${categoryFilters.join(' or ')})`);
  }

  // Filter by state
  if (activeOnly) {
    filters.push('statecode eq 1');
  }

  // Exclude documented automations
  filters.push("not contains(description, '[AUTO-DOCS:')");

  const filterString = filters.join(' and ');

  // Query undocumented automations
  const response = await fetch(
    `${this.baseUrl}/api/data/v9.2/workflows?$select=workflowid,name,category,clientdata,xaml&$filter=${encodeURIComponent(filterString)}&$top=${maxToAnalyze}`,
    {
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Accept': 'application/json',
        'OData-MaxVersion': '4.0',
        'OData-Version': '4.0'
      }
    }
  );

  if (!response.ok) {
    throw new Error(`Failed to query undocumented automations: ${response.status}`);
  }

  const data = await response.json();
  const automations = data.value;

  // Parse each automation and filter by tableName
  const matches: any[] = [];
  let analyzedCount = 0;

  for (const automation of automations) {
    analyzedCount++;

    let summary: any;
    const isFlow = automation.category === 5;

    try {
      if (isFlow && automation.clientdata) {
        const flowDefinition = JSON.parse(automation.clientdata);
        summary = this.parseFlowSummary(flowDefinition);
      } else if (!isFlow && automation.xaml) {
        summary = this.parseWorkflowXamlSummary(automation.xaml);
      } else {
        continue; // Skip if no definition available
      }

      // Check if this automation modifies the target table
      if (summary.tablesModified.includes(tableName.toLowerCase())) {
        matches.push({
          id: automation.workflowid,
          name: automation.name,
          type: isFlow ? 'flow' as const : 'workflow' as const,
          tablesModified: summary.tablesModified,
          trigger: summary.trigger,
          documented: false
        });
      }
    } catch (error) {
      // Skip automations that fail to parse
      console.error(`Failed to parse automation ${automation.workflowid}:`, error);
    }
  }

  // Check if there are more automations beyond maxToAnalyze
  const countResponse = await fetch(
    `${this.baseUrl}/api/data/v9.2/workflows?$filter=${encodeURIComponent(filterString)}&$count=true&$top=0`,
    {
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Accept': 'application/json',
        'OData-MaxVersion': '4.0',
        'OData-Version': '4.0'
      }
    }
  );

  let totalCount = analyzedCount;
  if (countResponse.ok) {
    const countData = await countResponse.json();
    totalCount = countData['@odata.count'] || analyzedCount;
  }

  return {
    matches,
    analyzedCount,
    skippedCount: Math.max(0, totalCount - analyzedCount)
  };
}
```

**Step 2: Build and verify**

```bash
cd packages/powerplatform
npm run build
```

Expected: Build succeeds

**Step 3: Commit service method**

```bash
git add packages/powerplatform/src/PowerPlatformService.ts
git commit -m "feat(powerplatform): add analyzeUndocumentedAutomations method with deep parsing"
```

---

### Task 4.3: Register find-documented-automations-by-table tool

**Files:**
- Modify: `packages/powerplatform/src/index.ts`

**Step 1: Add Zod schema**

Add schema:

```typescript
const FindDocumentedAutomationsByTableSchema = z.object({
  tableName: z.string().describe('Table logical name (e.g., "contact")'),
  includeFlows: z.boolean().optional().describe('Include Power Automate flows (default: true)'),
  includeWorkflows: z.boolean().optional().describe('Include classic workflows (default: true)'),
  activeOnly: z.boolean().optional().describe('Only include active automations (default: true)')
});
```

**Step 2: Register tool**

Add tool registration:

```typescript
server.tool(
  'find-documented-automations-by-table',
  'Fast search for automations with YAML metadata indicating they modify a specific table',
  FindDocumentedAutomationsByTableSchema,
  async (args) => {
    const service = getPowerPlatformService();
    const result = await service.findDocumentedAutomationsByTable(
      args.tableName,
      {
        includeFlows: args.includeFlows,
        includeWorkflows: args.includeWorkflows,
        activeOnly: args.activeOnly
      }
    );

    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify(result, null, 2)
      }]
    };
  }
);
```

**Step 3: Build and verify**

```bash
cd packages/powerplatform
npm run build
```

Expected: Build succeeds

**Step 4: Commit tool registration**

```bash
git add packages/powerplatform/src/index.ts
git commit -m "feat(powerplatform): register find-documented-automations-by-table tool"
```

---

### Task 4.4: Register analyze-undocumented-automations tool

**Files:**
- Modify: `packages/powerplatform/src/index.ts`

**Step 1: Add Zod schema**

Add schema:

```typescript
const AnalyzeUndocumentedAutomationsSchema = z.object({
  tableName: z.string().describe('Table to search for modifications'),
  includeFlows: z.boolean().optional().describe('Include Power Automate flows (default: true)'),
  includeWorkflows: z.boolean().optional().describe('Include classic workflows (default: true)'),
  activeOnly: z.boolean().optional().describe('Only include active automations (default: true)'),
  maxToAnalyze: z.number().optional().describe('Maximum number of automations to analyze (default: 50)')
});
```

**Step 2: Register tool**

Add tool registration:

```typescript
server.tool(
  'analyze-undocumented-automations',
  'Deep analysis of automations lacking YAML metadata to find which modify a specific table',
  AnalyzeUndocumentedAutomationsSchema,
  async (args) => {
    const service = getPowerPlatformService();
    const result = await service.analyzeUndocumentedAutomations(
      args.tableName,
      {
        includeFlows: args.includeFlows,
        includeWorkflows: args.includeWorkflows,
        activeOnly: args.activeOnly,
        maxToAnalyze: args.maxToAnalyze
      }
    );

    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify(result, null, 2)
      }]
    };
  }
);
```

**Step 3: Build and verify**

```bash
cd packages/powerplatform
npm run build
```

Expected: Build succeeds

**Step 4: Commit tool registration**

```bash
git add packages/powerplatform/src/index.ts
git commit -m "feat(powerplatform): register analyze-undocumented-automations tool"
```

---

## Phase 5: Documentation Updates

### Task 5.1: Update powerplatform package documentation

**Files:**
- Modify: `docs/documentation/POWERPLATFORM.md`

**Step 1: Update tool count in header**

Find the line with tool count (e.g., "38 tools") and update to "40 tools"

**Step 2: Add find-documented-automations-by-table documentation**

Add to automation/workflow section:

```markdown
#### find-documented-automations-by-table

Fast search for automations with YAML metadata indicating they modify a specific table.

**Parameters:**
- `tableName` (string, required) - Table logical name (e.g., 'contact')
- `includeFlows` (boolean, optional) - Include Power Automate flows (default: true)
- `includeWorkflows` (boolean, optional) - Include classic workflows (default: true)
- `activeOnly` (boolean, optional) - Only include active automations (default: true)

**Returns:**
- `matches` - Array of automations with YAML metadata
- `undocumentedCount` - Number of automations without YAML metadata
- `searchedCount` - Total automations checked

**Example:**
```json
{
  "tableName": "contact"
}
```

**Use case:** Quickly find which flows/workflows modify a specific table without parsing all definitions.
```

**Step 3: Add analyze-undocumented-automations documentation**

Add after find-documented-automations-by-table:

```markdown
#### analyze-undocumented-automations

Deep analysis of automations lacking YAML metadata to find which modify a specific table.

**Parameters:**
- `tableName` (string, required) - Table to search for modifications
- `includeFlows` (boolean, optional) - Include Power Automate flows (default: true)
- `includeWorkflows` (boolean, optional) - Include classic workflows (default: true)
- `activeOnly` (boolean, optional) - Only include active automations (default: true)
- `maxToAnalyze` (number, optional) - Maximum number to analyze (default: 50)

**Returns:**
- `matches` - Array of undocumented automations that modify the table
- `analyzedCount` - Number of automations analyzed
- `skippedCount` - Number skipped if exceeded maxToAnalyze

**Example:**
```json
{
  "tableName": "contact",
  "maxToAnalyze": 100
}
```

**Use case:** Find undocumented automations that modify a table. Use after find-documented-automations-by-table returns undocumentedCount > 0.
```

**Step 4: Add usage example for investigation workflow**

Add to usage examples section:

```markdown
### Investigating Automation Changes

**Scenario:** A contact record was modified, but you don't know which automation caused it.

**Workflow:**

1. **Fast search documented automations:**
```json
{
  "tableName": "contact"
}
```
Tool: `find-documented-automations-by-table`

2. **If undocumentedCount > 0, deep search:**
```json
{
  "tableName": "contact"
}
```
Tool: `analyze-undocumented-automations`

3. **Review matches and investigate specific automation**

4. **Optional: Document the automation for future searches**
```

**Step 5: Commit documentation**

```bash
git add docs/documentation/POWERPLATFORM.md
git commit -m "docs(powerplatform): add find-documented-automations-by-table and analyze-undocumented-automations tools"
```

---

### Task 5.2: Update powerplatform-customization package documentation

**Files:**
- Modify: `docs/documentation/POWERPLATFORM_CUSTOMIZATION.md`

**Step 1: Update tool count in header**

Find tool count (e.g., "40 tools") and update to "43 tools"

**Step 2: Add update-workflow-description documentation**

Add to workflow section:

```markdown
#### update-workflow-description

Update a classic workflow's description field.

**Parameters:**
- `workflowId` (string, required) - GUID of the workflow
- `description` (string, required) - New description content

**Returns:**
- `success` - Boolean indicating success
- `previousDescription` - Previous description (for audit/rollback)
- `newDescription` - New description

**Example:**
```json
{
  "workflowId": "12345678-1234-1234-1234-123456789012",
  "description": "Updated workflow description"
}
```

**Security:** Requires powerplatform-customization package (not production-safe).
```

**Step 3: Add update-flow-description documentation**

Add after update-workflow-description:

```markdown
#### update-flow-description

Update a Power Automate flow's description field.

**Parameters:**
- `flowId` (string, required) - GUID of the flow
- `description` (string, required) - New description content

**Returns:**
- `success` - Boolean indicating success
- `previousDescription` - Previous description (for audit/rollback)
- `newDescription` - New description

**Example:**
```json
{
  "flowId": "12345678-1234-1234-1234-123456789012",
  "description": "Updated flow description"
}
```

**Security:** Requires powerplatform-customization package (not production-safe).
```

**Step 4: Add document-automation documentation**

Add after update-flow-description:

```markdown
#### document-automation

Analyze a flow or workflow and update its description with YAML metadata.

**Parameters:**
- `automationId` (string, required) - GUID of the flow or workflow
- `type` ('flow' | 'workflow', optional) - Type of automation (auto-detected if not provided)

**Returns:**
- `analysis` - Extracted metadata (tablesModified, trigger, triggerFields, actions)
- `descriptionUpdated` - Boolean indicating description was updated
- `previousDescription` - Previous description
- `newDescription` - New description with YAML metadata

**Example:**
```json
{
  "automationId": "12345678-1234-1234-1234-123456789012"
}
```

**YAML Format:**
```yaml
[AUTO-DOCS:v1]
tables_modified: contact, account
trigger: account.update
trigger_fields: revenue, ownerid
actions: update_record, send_email
analyzed: 2026-01-05
---
[Manual notes below this line are preserved on re-analysis]
```

**Use case:** Auto-document all flows for fast table-based searching. Manual notes are preserved on re-documentation.

**Security:** Requires powerplatform-customization package (not production-safe).
```

**Step 5: Add usage example for auto-documentation workflow**

Add to usage examples section:

```markdown
### Auto-Documenting All Flows

**Scenario:** Document all flows so they're searchable by table name.

**Workflow:**

1. **List all flows:**
Tool: `list-flows`

2. **For each flow, document it:**
```json
{
  "automationId": "{flowId}"
}
```
Tool: `document-automation`

3. **Verify documentation:**
```json
{
  "tableName": "contact"
}
```
Tool: `find-documented-automations-by-table` (from powerplatform package)
```

**Step 6: Commit documentation**

```bash
git add docs/documentation/POWERPLATFORM_CUSTOMIZATION.md
git commit -m "docs(powerplatform-customization): add update-workflow-description, update-flow-description, document-automation tools"
```

---

### Task 5.3: Update README.md

**Files:**
- Modify: `README.md`

**Step 1: Update powerplatform tool count**

Find: `powerplatform` package with tool count (e.g., "38 tools")
Update to: "40 tools"

**Step 2: Update powerplatform-customization tool count**

Find: `powerplatform-customization` package with tool count (e.g., "40 tools")
Update to: "43 tools"

**Step 3: Commit**

```bash
git add README.md
git commit -m "docs: update tool counts for powerplatform (40) and powerplatform-customization (43)"
```

---

### Task 5.4: Update CLAUDE.md

**Files:**
- Modify: `CLAUDE.md`

**Step 1: Update monorepo architecture section**

Find the monorepo architecture table with tool counts
Update:
- `powerplatform` from "38 tools" to "40 tools"
- `powerplatform-customization` from "40 tools" to "43 tools"

**Step 2: Verify character count**

```bash
wc -c CLAUDE.md
```

Expected: < 40,000 characters

**Step 3: Commit**

```bash
git add CLAUDE.md
git commit -m "docs: update tool counts in monorepo architecture section"
```

---

### Task 5.5: Update PowerPlatform technical documentation

**Files:**
- Modify: `docs/technical/POWERPLATFORM_TECHNICAL.md`

**Step 1: Add automation documentation section**

Add new section at end of file:

```markdown
## Automation Documentation

### Problem

Agents can't easily determine which flow/workflow modified a Dataverse record because:
- Trigger table differs from modified table (e.g., flow triggers on account but modifies contact)
- Descriptions are typically empty or outdated
- No efficient way to search "what modifies contact table?"

### Solution

Auto-document automations with structured YAML metadata in description field.

### YAML Format Specification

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

**Field Priority (for 100k character limit):**
1. `tables_modified` - Most critical, never truncated
2. `trigger` - Table and event that starts the automation
3. `trigger_fields` - Specific fields that trigger
4. `actions` - Summary of action types
5. `analyzed` - Date of last analysis

**Version Tag:** `[AUTO-DOCS:v1]` allows future format changes

### Parser Enhancements

**parseFlowSummary** - Enhanced to extract:
- `tablesModified` from Dataverse write actions (CreateRecord, UpdateRecord, etc.)
- `tablesModified` from HTTP calls to Dataverse API
- `trigger` from trigger definition (e.g., "account.update")
- `triggerFields` from OData filter expressions

**parseWorkflowXamlSummary** - Enhanced to extract:
- `tablesModified` from EntitySchemaName attributes in XAML
- `trigger` from TriggerOnCreate/Update/Delete + PrimaryEntity
- `triggerFields` from FilteringAttributes element

### Description Merging Logic

**Empty description:**
```
YAML block + "---" + placeholder
```

**Has [AUTO-DOCS: tag:**
```
Extract content after "---"
Replace YAML block
Reattach manual notes
```

**Has content but no tag:**
```
Prepend YAML block + "---"
Append entire existing content as manual notes
```

### Tools

**Read-Only (powerplatform package):**
- `find-documented-automations-by-table` - Fast OData filter search
- `analyze-undocumented-automations` - Deep parse of undocumented

**Write Operations (powerplatform-customization package):**
- `update-workflow-description` - Update workflow description field
- `update-flow-description` - Update flow description field
- `document-automation` - Orchestrates analysis + YAML generation + update
```

**Step 2: Commit**

```bash
git add docs/technical/POWERPLATFORM_TECHNICAL.md
git commit -m "docs(technical): add automation documentation section with YAML format and parser details"
```

---

### Task 5.6: Update release notes

**Files:**
- Modify: `docs/release_notes/v25.0.0-beta.1.md` (or create if doesn't exist)

**Step 1: Create or update release notes**

Add to "New Features" section:

```markdown
### Automation Documentation Tools (PowerPlatform)

**Problem:** Agents couldn't easily find which flows/workflows modify specific Dataverse tables.

**Solution:** Auto-document automations with YAML metadata in descriptions for fast table-based searching.

**New Tools (powerplatform package - read-only):**
- `find-documented-automations-by-table` - Fast server-side search of YAML metadata
- `analyze-undocumented-automations` - Deep parse of automations lacking YAML metadata

**New Tools (powerplatform-customization package):**
- `update-workflow-description` - Update workflow description field
- `update-flow-description` - Update flow description field
- `document-automation` - Analyze automation and generate YAML metadata

**Parser Enhancements:**
- `parseFlowSummary` now extracts `tablesModified`, `trigger`, `triggerFields`
- `parseWorkflowXamlSummary` now extracts `tablesModified`, `trigger`, `triggerFields`

**YAML Format:**
```yaml
[AUTO-DOCS:v1]
tables_modified: contact, account
trigger: account.update
trigger_fields: revenue, ownerid
actions: update_record, send_email
analyzed: 2026-01-05
---
[Manual notes preserved on re-analysis]
```

**Typical Workflow:**
1. Call `find-documented-automations-by-table(tableName: 'contact')`
2. If undocumentedCount > 0, call `analyze-undocumented-automations`
3. Optionally call `document-automation` to add YAML for future searches
```

**Step 2: Commit**

```bash
git add docs/release_notes/v25.0.0-beta.1.md
git commit -m "docs(release): add automation documentation tools to v25.0.0-beta.1 release notes"
```

---

## Final Tasks

### Task 6.1: Build all packages

**Step 1: Build from workspace root**

```bash
npm run build
```

Expected: All packages build successfully

**Step 2: Verify TypeScript compilation**

Expected: No TypeScript errors across all packages

---

### Task 6.2: Test locally (manual)

**Step 1: Start MCP server**

```bash
cd packages/meta
node build/index.js
```

**Step 2: Configure MCP client with test environment**

Add to Claude Desktop config or MCP client:
```json
{
  "mcpServers": {
    "mcp-consultant-tools": {
      "command": "node",
      "args": ["/absolute/path/to/packages/meta/build/index.js"],
      "env": {
        "POWERPLATFORM_URL": "https://test.crm.dynamics.com",
        "POWERPLATFORM_CLIENT_ID": "test-client-id",
        "POWERPLATFORM_CLIENT_SECRET": "test-secret",
        "POWERPLATFORM_TENANT_ID": "test-tenant-id"
      }
    }
  }
}
```

**Step 3: Test new tools**

Test each tool:
1. `find-documented-automations-by-table` with a real table name
2. `analyze-undocumented-automations` with a real table name
3. `update-workflow-description` with a test workflow
4. `update-flow-description` with a test flow
5. `document-automation` with a test automation

**Step 4: Verify YAML format**

Check that YAML is correctly generated and manual notes are preserved

---

### Task 6.3: Create pull request

**Step 1: Push branch**

```bash
git push origin release/25.0
```

**Step 2: Create PR**

Title: "feat: automation documentation tools (v25.0.0-beta.1)"

Description:
```markdown
## Summary

Implements automation documentation tools to enable agents to quickly find which flows/workflows modify specific Dataverse tables.

## New Features

**PowerPlatform Package (read-only, +2 tools):**
- `find-documented-automations-by-table` - Fast server-side YAML search
- `analyze-undocumented-automations` - Deep parse of undocumented automations

**PowerPlatform Customization Package (+3 tools):**
- `update-workflow-description` - Update workflow description
- `update-flow-description` - Update flow description
- `document-automation` - Auto-generate YAML metadata

**Parser Enhancements:**
- Enhanced `parseFlowSummary` to extract tablesModified, trigger, triggerFields
- Enhanced `parseWorkflowXamlSummary` to extract tablesModified, trigger, triggerFields

## YAML Format

Automations are documented with structured YAML metadata:

```yaml
[AUTO-DOCS:v1]
tables_modified: contact, account
trigger: account.update
trigger_fields: revenue, ownerid
actions: update_record, send_email
analyzed: 2026-01-05
---
[Manual notes preserved on re-analysis]
```

## Documentation

- Updated tool counts in README.md, CLAUDE.md
- Added tool documentation to powerplatform and powerplatform-customization docs
- Added technical documentation in POWERPLATFORM_TECHNICAL.md
- Updated release notes

## Testing

Manual testing completed:
- [ ] find-documented-automations-by-table
- [ ] analyze-undocumented-automations
- [ ] update-workflow-description
- [ ] update-flow-description
- [ ] document-automation
- [ ] YAML format generation
- [ ] Manual notes preservation
```

**Step 3: Review and merge**

Wait for review, address feedback, merge to main

---

## Execution Handoff

Plan complete and saved to `docs/plans/2026-01-05-automation-documentation-implementation-plan.md`. Two execution options:

**1. Subagent-Driven (this session)** - I dispatch fresh subagent per task, review between tasks, fast iteration

**2. Parallel Session (separate)** - Open new session with executing-plans, batch execution with checkpoints

Which approach would you like to use?
