# ADO Work Item Checklist Tools - Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add 8 MCP tools to the azure-devops package for reading, updating, and reporting on work item checklists from the `mohitbagra/workitem-checklist` ADO extension.

**Architecture:** Follows the existing Service-Tool-CLI pattern. A new `ChecklistService` class handles all Extension Data API calls via a new `extRequest()` method on `AzureDevOpsClient`. The service depends on `WorkItemService` for work item type resolution and WIQL queries (for the report tool). Write operations are gated behind the existing `AZUREDEVOPS_ENABLE_WORK_ITEM_WRITE` flag.

**Tech Stack:** TypeScript, Zod, Commander.js, Azure DevOps Extension Data REST API (`extmgmt.dev.azure.com`)

**Key Reference:** The investigation report at the top of this conversation contains all API details, data models, and endpoint patterns.

---

## Task 1: Extend AzureDevOpsClient with Extension Management API Support

**Files:**
- Modify: `packages/azure-devops/src/azure-devops-client.ts:11-34` (add field + constructor init)
- Modify: `packages/azure-devops/src/azure-devops-client.ts:157-177` (add convenience methods)

**Step 1: Add `_extMgmtUrl` field and constructor init**

In `azure-devops-client.ts`, add the new field alongside `_searchUrl`:

```typescript
private readonly _extMgmtUrl: string;
```

In the constructor, after `this._searchUrl = ...` (line 29), add:

```typescript
this._extMgmtUrl = `https://extmgmt.dev.azure.com/${this._config.organization}`;
```

Add a getter alongside the existing `baseUrl` getter (after line 46):

```typescript
/** Read-only access to extension management URL */
get extMgmtUrl(): string { return this._extMgmtUrl; }
```

**Step 2: Add `extRequest<T>()` method**

Add after the `requestRaw()` method (after line 155), before the convenience methods:

```typescript
/**
 * Make an authenticated request to the Azure DevOps Extension Management API.
 * Uses extmgmt.dev.azure.com instead of dev.azure.com.
 */
async extRequest<T>(
  endpoint: string,
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE' = 'GET',
  data?: any,
  customHeaders?: Record<string, string>
): Promise<T> {
  try {
    const url = `${this._extMgmtUrl}/${endpoint}`;

    const response = await axios({
      method,
      url,
      headers: {
        'Authorization': this._authHeader,
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        ...customHeaders
      },
      data
    });

    return response.data as T;
  } catch (error: any) {
    const errorDetails = error.response?.data?.message || error.response?.data || error.message;
    console.error('Azure DevOps Extension Management API request failed:', {
      endpoint,
      method,
      status: error.response?.status,
      statusText: error.response?.statusText,
      error: errorDetails
    });

    if (error.response?.status === 401) {
      throw new Error('Azure DevOps authentication failed. Please check your PAT token and permissions.');
    }
    if (error.response?.status === 403) {
      throw new Error('Azure DevOps access denied. Please check your PAT scopes and project permissions.');
    }
    if (error.response?.status === 404) {
      throw new Error(`Azure DevOps extension resource not found: ${endpoint}`);
    }

    throw new Error(`Azure DevOps Extension Management API request failed: ${error.message} - ${JSON.stringify(errorDetails)}`);
  }
}
```

**Step 3: Build and verify**

Run: `npm run build --workspace=packages/azure-devops`
Expected: Clean compilation, no errors.

**Step 4: Commit**

```bash
git add packages/azure-devops/src/azure-devops-client.ts
git commit -m "feat(azure-devops): add extRequest() for Extension Management API"
```

---

## Task 2: Add Checklist Type Definitions

**Files:**
- Modify: `packages/azure-devops/src/models/api-types.ts` (append types at end)

**Step 1: Add checklist types**

Append to the end of `api-types.ts`:

```typescript
// ═══════════════════════════════════════════════════════════════════════════════
// CHECKLIST TYPE DEFINITIONS (mohitbagra/workitem-checklist extension)
// ═══════════════════════════════════════════════════════════════════════════════

export type ChecklistItemState = 'New' | 'In Progress' | 'Blocked' | 'N/A' | 'Completed';

export interface ChecklistIdentityRef {
  id?: string;
  displayName: string;
  uniqueName?: string;
  imageUrl?: string;
}

export interface IChecklistItem {
  id: string;
  text: string;
  required?: boolean;
  state: ChecklistItemState;
  completedBy?: ChecklistIdentityRef;
  completedDate?: string;
  labels?: string[];
}

export interface IChecklist {
  id: string;
  __etag?: number;
  checklistItems: IChecklistItem[];
}

export interface MergedChecklistItem extends IChecklistItem {
  /** Whether this item comes from the WIT template (true) or is a custom item (false) */
  isTemplateItem: boolean;
}

export interface MergedChecklist {
  workItemId: number;
  workItemType: string;
  project: string;
  templateItemCount: number;
  completedCount: number;
  totalCount: number;
  completionPercent: number;
  items: MergedChecklistItem[];
}

export interface ChecklistTemplateSummary {
  workItemType: string;
  itemCount: number;
  requiredCount: number;
}

export interface ChecklistReportEntry {
  workItemId: number;
  title: string;
  state: string;
  assignedTo: string | null;
  workItemType: string;
  totalItems: number;
  completedItems: number;
  completionPercent: number;
  incompleteRequired: number;
  incompleteItems: string[];
}

export interface ChecklistReport {
  project: string;
  workItemType: string | null;
  workItemState: string | null;
  totalWorkItems: number;
  fullyComplete: number;
  partiallyComplete: number;
  notStarted: number;
  entries: ChecklistReportEntry[];
}
```

**Step 2: Build and verify**

Run: `npm run build --workspace=packages/azure-devops`
Expected: Clean compilation.

**Step 3: Commit**

```bash
git add packages/azure-devops/src/models/api-types.ts
git commit -m "feat(azure-devops): add checklist type definitions"
```

---

## Task 3: Create ChecklistService

**Files:**
- Create: `packages/azure-devops/src/services/checklist-service.ts`

**Step 1: Create the service file**

Create `packages/azure-devops/src/services/checklist-service.ts` with the following content. This is the core business logic — all 8 tools delegate to methods here.

```typescript
/**
 * Checklist Service - Read/write operations for the mohitbagra/workitem-checklist extension.
 *
 * Uses the Azure DevOps Extension Data Service REST API (extmgmt.dev.azure.com).
 * Data is stored in extension-scoped collections, NOT in work item fields.
 *
 * Collections:
 * - DefaultCheckList: Per-work-item state overrides (org-level)
 * - dcwit_{projectId}: Per-work-item-type default templates (org-level)
 * - CheckListItems: Custom shared/personal checklist items
 */
import type { AzureDevOpsClient } from '../azure-devops-client.js';
import type { WorkItemService } from './work-item-service.js';
import type {
  IChecklist,
  IChecklistItem,
  ChecklistItemState,
  MergedChecklist,
  MergedChecklistItem,
  ChecklistTemplateSummary,
  ChecklistReport,
  ChecklistReportEntry,
} from '../models/index.js';

const EXTENSION_PUBLISHER = 'mohitbagra';
const EXTENSION_ID = 'workitem-checklist';
const API_VERSION = '7.1-preview.1';

export class ChecklistService {
  private projectIdCache = new Map<string, string>();

  constructor(
    private readonly client: AzureDevOpsClient,
    private readonly workItemService: WorkItemService,
  ) {}

  // ─── Helpers ───────────────────────────────────────────────────────────────

  /**
   * Build the Extension Data API path for a collection under Default scope.
   */
  private extPath(collection: string, scope: 'Default' | 'User/Me' = 'Default'): string {
    return `_apis/ExtensionManagement/InstalledExtensions/${EXTENSION_PUBLISHER}/${EXTENSION_ID}/Data/Scopes/${scope}/Current/Collections/${collection}`;
  }

  /**
   * Resolve project name → project GUID (cached).
   */
  private async resolveProjectId(project: string): Promise<string> {
    const cached = this.projectIdCache.get(project);
    if (cached) return cached;

    const resp = await this.client.get<{ id: string }>(
      `_apis/projects/${encodeURIComponent(project)}?api-version=${this.client.apiVersion}`
    );
    this.projectIdCache.set(project, resp.id);
    return resp.id;
  }

  /**
   * Template collection name for a project.
   */
  private async templateCollection(project: string): Promise<string> {
    const projectId = await this.resolveProjectId(project);
    return `dcwit_${projectId}`;
  }

  /**
   * Fetch a single extension document. Returns null on 404.
   */
  private async getDocument(collection: string, documentId: string): Promise<IChecklist | null> {
    try {
      return await this.client.extRequest<IChecklist>(
        `${this.extPath(collection)}/Documents/${encodeURIComponent(documentId)}?api-version=${API_VERSION}`
      );
    } catch (error: any) {
      if (error.message?.includes('not found')) return null;
      throw error;
    }
  }

  /**
   * List all documents in a collection. Returns empty array on 404 (collection doesn't exist).
   */
  private async listDocuments(collection: string): Promise<IChecklist[]> {
    try {
      const resp = await this.client.extRequest<{ value: IChecklist[] } | IChecklist[]>(
        `${this.extPath(collection)}/Documents?api-version=${API_VERSION}`
      );
      return Array.isArray(resp) ? resp : (resp.value ?? []);
    } catch (error: any) {
      if (error.message?.includes('not found')) return [];
      throw error;
    }
  }

  /**
   * Upsert (PUT) a document. Uses __etag: -1 for force overwrite.
   */
  private async upsertDocument(collection: string, doc: IChecklist): Promise<IChecklist> {
    return this.client.extRequest<IChecklist>(
      `${this.extPath(collection)}/Documents?api-version=${API_VERSION}`,
      'PUT',
      { ...doc, __etag: -1 }
    );
  }

  /**
   * Delete a document. Returns true if deleted, false if not found.
   */
  private async deleteDocument(collection: string, documentId: string): Promise<boolean> {
    try {
      await this.client.extRequest<void>(
        `${this.extPath(collection)}/Documents/${encodeURIComponent(documentId)}?api-version=${API_VERSION}`,
        'DELETE'
      );
      return true;
    } catch (error: any) {
      if (error.message?.includes('not found')) return false;
      throw error;
    }
  }

  /**
   * Merge template items with override items.
   * Template provides: text, required, labels.
   * Override provides: state, completedBy, completedDate.
   * Matched by ID (case-insensitive).
   */
  private mergeItems(
    templateItems: IChecklistItem[],
    overrideItems: IChecklistItem[],
  ): MergedChecklistItem[] {
    const overrideMap = new Map<string, IChecklistItem>();
    for (const item of overrideItems) {
      overrideMap.set(item.id.toLowerCase(), item);
    }

    // Start with template items, apply overrides
    const merged: MergedChecklistItem[] = templateItems.map(tItem => {
      const override = overrideMap.get(tItem.id.toLowerCase());
      return {
        id: tItem.id,
        text: tItem.text,
        required: tItem.required ?? true,
        state: override?.state ?? 'New' as ChecklistItemState,
        completedBy: override?.completedBy,
        completedDate: override?.completedDate,
        labels: tItem.labels,
        isTemplateItem: true,
      };
    });

    // Add override items that are NOT in the template (custom items stored in DefaultCheckList)
    const templateIds = new Set(templateItems.map(t => t.id.toLowerCase()));
    for (const oItem of overrideItems) {
      if (!templateIds.has(oItem.id.toLowerCase())) {
        merged.push({
          ...oItem,
          required: oItem.required ?? false,
          isTemplateItem: false,
        });
      }
    }

    return merged;
  }

  private checkWriteEnabled(): void {
    if (!this.client.config.enableWorkItemWrite) {
      throw new Error(
        'Checklist write operations are disabled. Set AZUREDEVOPS_ENABLE_WORK_ITEM_WRITE=true to enable.'
      );
    }
  }

  // ─── Public API ────────────────────────────────────────────────────────────

  /**
   * Get merged checklist for a work item (template + overrides).
   */
  async getChecklist(project: string, workItemId: number): Promise<MergedChecklist> {
    this.client.validateProject(project);

    // 1. Get work item to determine type
    const wi = await this.workItemService.getWorkItem(project, workItemId);
    const workItemType = wi.fields['System.WorkItemType'];

    // 2. Fetch template for this work item type
    const templateCollection = await this.templateCollection(project);
    const template = await this.getDocument(templateCollection, workItemType);
    const templateItems = template?.checklistItems ?? [];

    // 3. Fetch overrides for this work item
    const overrides = await this.getDocument('DefaultCheckList', String(workItemId));
    const overrideItems = overrides?.checklistItems ?? [];

    // 4. Also fetch shared custom items (CheckListItems collection)
    const sharedCustom = await this.getDocument('CheckListItems', String(workItemId));
    const sharedCustomItems = sharedCustom?.checklistItems ?? [];

    // 5. Merge: template + overrides, then append shared custom items
    const merged = this.mergeItems(templateItems, overrideItems);

    // Add shared custom items (these are NOT template items)
    for (const item of sharedCustomItems) {
      // Avoid duplicates if somehow present in overrides
      if (!merged.some(m => m.id.toLowerCase() === item.id.toLowerCase())) {
        merged.push({
          ...item,
          required: item.required ?? false,
          isTemplateItem: false,
        });
      }
    }

    const completedCount = merged.filter(i => i.state === 'Completed').length;

    return {
      workItemId,
      workItemType,
      project,
      templateItemCount: templateItems.length,
      completedCount,
      totalCount: merged.length,
      completionPercent: merged.length > 0 ? Math.round((completedCount / merged.length) * 100) : 100,
      items: merged,
    };
  }

  /**
   * Get the default template for a work item type.
   */
  async getTemplate(project: string, workItemType: string): Promise<IChecklist | null> {
    this.client.validateProject(project);
    const collection = await this.templateCollection(project);
    return this.getDocument(collection, workItemType);
  }

  /**
   * List all checklist templates in a project.
   */
  async listTemplates(project: string): Promise<ChecklistTemplateSummary[]> {
    this.client.validateProject(project);
    const collection = await this.templateCollection(project);
    const docs = await this.listDocuments(collection);

    return docs.map(doc => ({
      workItemType: doc.id,
      itemCount: doc.checklistItems.length,
      requiredCount: doc.checklistItems.filter(i => i.required !== false).length,
    }));
  }

  /**
   * Update the state of a specific checklist item on a work item.
   * Creates the DefaultCheckList document if it doesn't exist.
   */
  async updateItemState(
    project: string,
    workItemId: number,
    itemId: string,
    state: ChecklistItemState,
    completedByDisplayName?: string,
  ): Promise<MergedChecklist> {
    this.client.validateProject(project);
    this.checkWriteEnabled();

    // Get current overrides (or start fresh)
    const overrides = await this.getDocument('DefaultCheckList', String(workItemId));
    const items = overrides?.checklistItems ? [...overrides.checklistItems] : [];

    // Find the item or create a new override entry
    const idx = items.findIndex(i => i.id.toLowerCase() === itemId.toLowerCase());

    const updatedItem: IChecklistItem = {
      id: itemId,
      text: idx >= 0 ? items[idx].text : '', // text comes from template on merge
      required: idx >= 0 ? items[idx].required : undefined,
      state,
      completedBy: state === 'Completed' ? {
        displayName: completedByDisplayName || 'MCP Automation',
      } : undefined,
      completedDate: state === 'Completed' ? new Date().toISOString() : undefined,
    };

    if (idx >= 0) {
      items[idx] = updatedItem;
    } else {
      items.push(updatedItem);
    }

    await this.upsertDocument('DefaultCheckList', {
      id: String(workItemId),
      checklistItems: items,
    });

    // Return the updated merged view
    return this.getChecklist(project, workItemId);
  }

  /**
   * Add a custom item to a work item's shared checklist.
   */
  async addItem(
    project: string,
    workItemId: number,
    text: string,
    required: boolean = false,
  ): Promise<MergedChecklist> {
    this.client.validateProject(project);
    this.checkWriteEnabled();

    if (text.length > 128) {
      throw new Error(`Checklist item text exceeds 128 character limit (${text.length} chars).`);
    }

    const existing = await this.getDocument('CheckListItems', String(workItemId));
    const items = existing?.checklistItems ? [...existing.checklistItems] : [];

    items.push({
      id: Date.now().toString(),
      text,
      required,
      state: 'New' as ChecklistItemState,
    });

    await this.upsertDocument('CheckListItems', {
      id: String(workItemId),
      checklistItems: items,
    });

    return this.getChecklist(project, workItemId);
  }

  /**
   * Remove a custom item from a work item's shared checklist.
   */
  async removeItem(
    project: string,
    workItemId: number,
    itemId: string,
  ): Promise<MergedChecklist> {
    this.client.validateProject(project);
    this.checkWriteEnabled();

    const existing = await this.getDocument('CheckListItems', String(workItemId));
    if (!existing) {
      throw new Error(`No custom checklist items found for work item ${workItemId}.`);
    }

    const filtered = existing.checklistItems.filter(
      i => i.id.toLowerCase() !== itemId.toLowerCase()
    );

    if (filtered.length === existing.checklistItems.length) {
      throw new Error(`Checklist item '${itemId}' not found in custom items for work item ${workItemId}.`);
    }

    if (filtered.length === 0) {
      // Delete the document entirely (empty collections auto-delete)
      await this.deleteDocument('CheckListItems', String(workItemId));
    } else {
      await this.upsertDocument('CheckListItems', {
        id: String(workItemId),
        checklistItems: filtered,
      });
    }

    return this.getChecklist(project, workItemId);
  }

  /**
   * Update the default checklist template for a work item type.
   * Replaces the entire template with the provided items.
   */
  async updateTemplate(
    project: string,
    workItemType: string,
    items: Array<{ text: string; required?: boolean; labels?: string[] }>,
  ): Promise<IChecklist> {
    this.client.validateProject(project);
    this.checkWriteEnabled();

    for (const item of items) {
      if (item.text.length > 128) {
        throw new Error(`Checklist item text exceeds 128 character limit: "${item.text.substring(0, 50)}..."`);
      }
    }

    const collection = await this.templateCollection(project);

    // Get existing template to preserve item IDs where text matches
    const existing = await this.getDocument(collection, workItemType);
    const existingMap = new Map<string, string>();
    if (existing) {
      for (const item of existing.checklistItems) {
        existingMap.set(item.text.toLowerCase(), item.id);
      }
    }

    const checklistItems: IChecklistItem[] = items.map(item => ({
      id: existingMap.get(item.text.toLowerCase()) || Date.now().toString() + Math.random().toString(36).slice(2, 6),
      text: item.text,
      required: item.required ?? true,
      state: 'New' as ChecklistItemState,
      labels: item.labels,
    }));

    const doc: IChecklist = {
      id: workItemType,
      checklistItems,
    };

    return this.upsertDocument(collection, doc);
  }

  /**
   * Get a report of checklist completion across work items.
   * Cross-references DefaultCheckList data with ADO work items.
   */
  async getReport(
    project: string,
    workItemType?: string,
    workItemState?: string,
    maxResults: number = 200,
  ): Promise<ChecklistReport> {
    this.client.validateProject(project);

    // 1. Build WIQL query for work items
    const conditions = [`[System.TeamProject] = '${project}'`];
    if (workItemType) {
      conditions.push(`[System.WorkItemType] = '${workItemType}'`);
    }
    if (workItemState) {
      conditions.push(`[System.State] = '${workItemState}'`);
    }

    const wiql = `SELECT [System.Id] FROM WorkItems WHERE ${conditions.join(' AND ')} ORDER BY [System.ChangedDate] DESC`;

    const queryResult = await this.workItemService.queryWorkItems(project, wiql, maxResults);
    const workItems: any[] = queryResult.workItems || [];

    if (workItems.length === 0) {
      return {
        project,
        workItemType: workItemType || null,
        workItemState: workItemState || null,
        totalWorkItems: 0,
        fullyComplete: 0,
        partiallyComplete: 0,
        notStarted: 0,
        entries: [],
      };
    }

    // 2. Get all DefaultCheckList documents
    const overrideDocs = await this.listDocuments('DefaultCheckList');
    const overrideMap = new Map<string, IChecklist>();
    for (const doc of overrideDocs) {
      overrideMap.set(doc.id, doc);
    }

    // 3. Build a type→template cache
    const templateCache = new Map<string, IChecklistItem[]>();

    // 4. Build report entries
    const entries: ChecklistReportEntry[] = [];

    for (const wi of workItems) {
      const wiType = wi.fields?.['System.WorkItemType'] ?? wi.type;
      const wiId = wi.id;

      // Get template for this type (cached)
      if (!templateCache.has(wiType)) {
        const tmpl = await this.getTemplate(project, wiType);
        templateCache.set(wiType, tmpl?.checklistItems ?? []);
      }
      const templateItems = templateCache.get(wiType)!;

      if (templateItems.length === 0) continue; // Skip types with no template

      // Merge with overrides
      const overrideDoc = overrideMap.get(String(wiId));
      const overrideItems = overrideDoc?.checklistItems ?? [];
      const merged = this.mergeItems(templateItems, overrideItems);

      const completedCount = merged.filter(i => i.state === 'Completed').length;
      const incompleteRequired = merged.filter(
        i => i.state !== 'Completed' && i.required
      ).length;
      const incompleteItems = merged
        .filter(i => i.state !== 'Completed')
        .map(i => `[${i.state}] ${i.text}`);

      entries.push({
        workItemId: wiId,
        title: wi.fields?.['System.Title'] ?? wi.title ?? '',
        state: wi.fields?.['System.State'] ?? wi.state ?? '',
        assignedTo: wi.fields?.['System.AssignedTo']?.displayName
          ?? wi.fields?.['System.AssignedTo']
          ?? wi.assignedTo
          ?? null,
        workItemType: wiType,
        totalItems: merged.length,
        completedItems: completedCount,
        completionPercent: Math.round((completedCount / merged.length) * 100),
        incompleteRequired,
        incompleteItems,
      });
    }

    // Sort by completion (least complete first)
    entries.sort((a, b) => a.completionPercent - b.completionPercent);

    const fullyComplete = entries.filter(e => e.completionPercent === 100).length;
    const notStarted = entries.filter(e => e.completedItems === 0).length;

    return {
      project,
      workItemType: workItemType || null,
      workItemState: workItemState || null,
      totalWorkItems: entries.length,
      fullyComplete,
      partiallyComplete: entries.length - fullyComplete - notStarted,
      notStarted,
      entries,
    };
  }
}
```

**Step 2: Export from barrel**

Add to `packages/azure-devops/src/services/index.ts`:

```typescript
export { ChecklistService } from './checklist-service.js';
```

**Step 3: Build and verify**

Run: `npm run build --workspace=packages/azure-devops`
Expected: Clean compilation.

**Step 4: Commit**

```bash
git add packages/azure-devops/src/services/checklist-service.ts packages/azure-devops/src/services/index.ts
git commit -m "feat(azure-devops): add ChecklistService for extension data CRUD"
```

---

## Task 4: Wire ChecklistService into ServiceContext

**Files:**
- Modify: `packages/azure-devops/src/types.ts:6-23`
- Modify: `packages/azure-devops/src/context-factory.ts:9-77`

**Step 1: Update types.ts**

Add import (after line 12):
```typescript
import type { ChecklistService } from './services/checklist-service.js';
```

Add to ServiceContext interface (after line 22, before the closing `}`):
```typescript
  readonly checklist: ChecklistService;
```

**Step 2: Update context-factory.ts**

Add to imports (in the import block from `./services/index.js`, after `ConfigurationService`):
```typescript
  ChecklistService,
```

Add null singleton (after line 65):
```typescript
  let checklist: ChecklistService | null = null;
```

Add lazy getter (after the `configuration` getter, before the closing `};`):
```typescript
    get checklist() { return checklist ??= new ChecklistService(getClient(), workItem ??= new WorkItemService(getClient())); },
```

**Step 3: Build and verify**

Run: `npm run build --workspace=packages/azure-devops`
Expected: Clean compilation.

**Step 4: Commit**

```bash
git add packages/azure-devops/src/types.ts packages/azure-devops/src/context-factory.ts
git commit -m "feat(azure-devops): wire ChecklistService into ServiceContext"
```

---

## Task 5: Add Tool Examples

**Files:**
- Modify: `packages/azure-devops/src/tool-examples.ts` (append at end)

**Step 1: Add checklist example arrays**

Append to the end of `tool-examples.ts`:

```typescript
// ========================================
// Checklist Examples
// ========================================

export const CHECKLIST_STATE_EXAMPLES = [
  { label: "Mark as completed", value: "Completed" },
  { label: "Mark as in progress", value: "In Progress" },
  { label: "Mark as blocked", value: "Blocked" },
  { label: "Mark as not applicable", value: "N/A" },
  { label: "Reset to new", value: "New" },
];

export const CHECKLIST_WIT_EXAMPLES = [
  { label: "User Story checklist", value: "User Story" },
  { label: "Bug checklist", value: "Bug" },
  { label: "Task checklist", value: "Task" },
  { label: "Feature checklist", value: "Feature" },
];

export const CHECKLIST_REPORT_EXAMPLES = [
  { label: "All active User Stories", value: 'workItemType: "User Story", workItemState: "Active"' },
  { label: "All bugs in testing", value: 'workItemType: "Bug", workItemState: "Testing"' },
  { label: "Everything in project", value: 'project: "MyProject"' },
];

export const CHECKLIST_TEMPLATE_ITEMS_EXAMPLES = [
  {
    label: "Simple checklist",
    value: '[{"text": "Update documentation", "required": true}, {"text": "Add tests", "required": true}]'
  },
  {
    label: "With optional item",
    value: '[{"text": "Update release notes", "required": true}, {"text": "Update wiki", "required": false}]'
  },
];
```

**Step 2: Build and verify**

Run: `npm run build --workspace=packages/azure-devops`
Expected: Clean compilation.

**Step 3: Commit**

```bash
git add packages/azure-devops/src/tool-examples.ts
git commit -m "feat(azure-devops): add checklist tool examples"
```

---

## Task 6: Create Checklist Tools (MCP Tool Registration)

**Files:**
- Create: `packages/azure-devops/src/tools/checklist-tools.ts`
- Modify: `packages/azure-devops/src/tools/index.ts`

**Step 1: Create checklist-tools.ts**

Create `packages/azure-devops/src/tools/checklist-tools.ts`:

```typescript
/**
 * Checklist Tools - 8 tools for ADO work item checklists
 *
 * Read tools (always available):
 * - get-checklist: Merged checklist for a work item
 * - get-checklist-template: Default template for a work item type
 * - list-checklist-templates: All templates in a project
 * - get-checklist-report: Completion report across work items
 *
 * Write tools (require AZUREDEVOPS_ENABLE_WORK_ITEM_WRITE=true):
 * - update-checklist-item: Update state of a checklist item
 * - add-checklist-item: Add custom item to shared checklist
 * - remove-checklist-item: Remove custom item from shared checklist
 * - update-checklist-template: Modify a WIT default template
 */
import { z } from 'zod';
import type { ServiceContext } from '../types.js';
import {
  descWithExamples,
  CHECKLIST_STATE_EXAMPLES,
  CHECKLIST_WIT_EXAMPLES,
  CHECKLIST_REPORT_EXAMPLES,
  CHECKLIST_TEMPLATE_ITEMS_EXAMPLES,
} from '../tool-examples.js';

export function registerChecklistTools(server: any, ctx: ServiceContext): void {

  // ─── Read Tools ──────────────────────────────────────────────────────────

  server.tool(
    "get-checklist",
    "Get the merged checklist for a work item. Combines the WIT default template with per-work-item state overrides and custom items. Shows completion status for each item.",
    {
      project: z.string().describe("The project name"),
      workItemId: z.number().describe("The work item ID"),
    },
    async ({ project, workItemId }: any) => {
      try {
        const result = await ctx.checklist.getChecklist(project, workItemId);
        const summary = result.items.map(i =>
          `${i.state === 'Completed' ? '[x]' : '[ ]'} ${i.text} (${i.state})${i.required ? ' *required*' : ''}${i.isTemplateItem ? '' : ' [custom]'}`
        ).join('\n');
        return {
          content: [{
            type: "text",
            text: `Checklist for ${result.workItemType} #${workItemId} — ${result.completionPercent}% complete (${result.completedCount}/${result.totalCount})\n\n${summary}\n\nFull data:\n${JSON.stringify(result, null, 2)}`
          }]
        };
      } catch (error: any) {
        console.error("Error getting checklist:", error);
        return { content: [{ type: "text", text: `Failed to get checklist: ${error.message}` }], isError: true };
      }
    }
  );

  server.tool(
    "get-checklist-template",
    "Get the default checklist template for a work item type in a project. Templates define the standard checklist items that appear on all work items of that type.",
    {
      project: z.string().describe("The project name"),
      workItemType: z.string().describe(
        descWithExamples("The work item type name", CHECKLIST_WIT_EXAMPLES)
      ),
    },
    async ({ project, workItemType }: any) => {
      try {
        const result = await ctx.checklist.getTemplate(project, workItemType);
        if (!result) {
          return { content: [{ type: "text", text: `No checklist template found for '${workItemType}' in project '${project}'.` }] };
        }
        const summary = result.checklistItems.map(i =>
          `- ${i.text}${i.required !== false ? ' (required)' : ' (optional)'}`
        ).join('\n');
        return {
          content: [{
            type: "text",
            text: `Checklist template for '${workItemType}' (${result.checklistItems.length} items):\n\n${summary}\n\nFull data:\n${JSON.stringify(result, null, 2)}`
          }]
        };
      } catch (error: any) {
        console.error("Error getting checklist template:", error);
        return { content: [{ type: "text", text: `Failed to get checklist template: ${error.message}` }], isError: true };
      }
    }
  );

  server.tool(
    "list-checklist-templates",
    "List all checklist templates configured in a project. Shows which work item types have checklist templates and how many items each has.",
    {
      project: z.string().describe("The project name"),
    },
    async ({ project }: any) => {
      try {
        const result = await ctx.checklist.listTemplates(project);
        if (result.length === 0) {
          return { content: [{ type: "text", text: `No checklist templates found in project '${project}'.` }] };
        }
        const summary = result.map(t =>
          `- ${t.workItemType}: ${t.itemCount} items (${t.requiredCount} required)`
        ).join('\n');
        return {
          content: [{
            type: "text",
            text: `Checklist templates in '${project}' (${result.length} types):\n\n${summary}\n\nFull data:\n${JSON.stringify(result, null, 2)}`
          }]
        };
      } catch (error: any) {
        console.error("Error listing checklist templates:", error);
        return { content: [{ type: "text", text: `Failed to list checklist templates: ${error.message}` }], isError: true };
      }
    }
  );

  server.tool(
    "get-checklist-report",
    "Get a completion report for checklists across work items. Cross-references checklist data with ADO work items to show which items have incomplete checklists. Results sorted by completion (least complete first).",
    {
      project: z.string().describe("The project name"),
      workItemType: z.string().optional().describe(
        descWithExamples("Filter by work item type", CHECKLIST_WIT_EXAMPLES)
      ),
      workItemState: z.string().optional().describe(
        descWithExamples("Filter by work item state (e.g., 'Active', 'Testing', 'Resolved')", CHECKLIST_REPORT_EXAMPLES)
      ),
      maxResults: z.number().optional().describe("Maximum work items to include (default: 200)"),
    },
    async ({ project, workItemType, workItemState, maxResults }: any) => {
      try {
        const result = await ctx.checklist.getReport(project, workItemType, workItemState, maxResults || 200);
        if (result.totalWorkItems === 0) {
          return { content: [{ type: "text", text: `No work items found matching the criteria in project '${project}'.` }] };
        }
        const summary = [
          `Checklist Report — ${result.totalWorkItems} work items`,
          `  Complete: ${result.fullyComplete} | Partial: ${result.partiallyComplete} | Not started: ${result.notStarted}`,
          '',
          ...result.entries.slice(0, 20).map(e =>
            `#${e.workItemId} ${e.title} — ${e.completionPercent}% (${e.completedItems}/${e.totalItems})${e.incompleteRequired > 0 ? ` ⚠ ${e.incompleteRequired} required incomplete` : ''}`
          ),
          result.entries.length > 20 ? `\n... and ${result.entries.length - 20} more (see full data)` : '',
        ].join('\n');

        return {
          content: [{
            type: "text",
            text: `${summary}\n\nFull data:\n${JSON.stringify(result, null, 2)}`
          }]
        };
      } catch (error: any) {
        console.error("Error getting checklist report:", error);
        return { content: [{ type: "text", text: `Failed to get checklist report: ${error.message}` }], isError: true };
      }
    }
  );

  // ─── Write Tools ─────────────────────────────────────────────────────────

  server.tool(
    "update-checklist-item",
    "Update the state of a checklist item on a work item. When setting to 'Completed', automatically records who completed it and when. Requires AZUREDEVOPS_ENABLE_WORK_ITEM_WRITE=true.",
    {
      project: z.string().describe("The project name"),
      workItemId: z.number().describe("The work item ID"),
      itemId: z.string().describe("The checklist item ID (from get-checklist response)"),
      state: z.enum(["New", "In Progress", "Blocked", "N/A", "Completed"]).describe(
        descWithExamples("The new state for the checklist item", CHECKLIST_STATE_EXAMPLES)
      ),
      completedByDisplayName: z.string().optional().describe("Display name for completedBy (defaults to 'MCP Automation'). Only used when state is 'Completed'."),
    },
    async ({ project, workItemId, itemId, state, completedByDisplayName }: any) => {
      try {
        const result = await ctx.checklist.updateItemState(project, workItemId, itemId, state, completedByDisplayName);
        return {
          content: [{
            type: "text",
            text: `Updated checklist item '${itemId}' on work item #${workItemId} to '${state}'.\n\nUpdated checklist (${result.completionPercent}% complete):\n${JSON.stringify(result, null, 2)}`
          }]
        };
      } catch (error: any) {
        console.error("Error updating checklist item:", error);
        return { content: [{ type: "text", text: `Failed to update checklist item: ${error.message}` }], isError: true };
      }
    }
  );

  server.tool(
    "add-checklist-item",
    "Add a custom checklist item to a work item's shared checklist. Custom items are visible to all users. Max 128 characters. Requires AZUREDEVOPS_ENABLE_WORK_ITEM_WRITE=true.",
    {
      project: z.string().describe("The project name"),
      workItemId: z.number().describe("The work item ID"),
      text: z.string().describe("The checklist item text (max 128 characters)"),
      required: z.boolean().optional().describe("Whether the item is required (default: false)"),
    },
    async ({ project, workItemId, text, required }: any) => {
      try {
        const result = await ctx.checklist.addItem(project, workItemId, text, required);
        return {
          content: [{
            type: "text",
            text: `Added custom checklist item to work item #${workItemId}.\n\nUpdated checklist (${result.completionPercent}% complete):\n${JSON.stringify(result, null, 2)}`
          }]
        };
      } catch (error: any) {
        console.error("Error adding checklist item:", error);
        return { content: [{ type: "text", text: `Failed to add checklist item: ${error.message}` }], isError: true };
      }
    }
  );

  server.tool(
    "remove-checklist-item",
    "Remove a custom checklist item from a work item's shared checklist. Only custom items can be removed (not template items). Requires AZUREDEVOPS_ENABLE_WORK_ITEM_WRITE=true.",
    {
      project: z.string().describe("The project name"),
      workItemId: z.number().describe("The work item ID"),
      itemId: z.string().describe("The checklist item ID to remove (from get-checklist response, must be a custom item)"),
    },
    async ({ project, workItemId, itemId }: any) => {
      try {
        const result = await ctx.checklist.removeItem(project, workItemId, itemId);
        return {
          content: [{
            type: "text",
            text: `Removed checklist item '${itemId}' from work item #${workItemId}.\n\nUpdated checklist (${result.completionPercent}% complete):\n${JSON.stringify(result, null, 2)}`
          }]
        };
      } catch (error: any) {
        console.error("Error removing checklist item:", error);
        return { content: [{ type: "text", text: `Failed to remove checklist item: ${error.message}` }], isError: true };
      }
    }
  );

  server.tool(
    "update-checklist-template",
    "Update the default checklist template for a work item type. Replaces all template items. Changes affect all work items of that type immediately. Requires AZUREDEVOPS_ENABLE_WORK_ITEM_WRITE=true.",
    {
      project: z.string().describe("The project name"),
      workItemType: z.string().describe(
        descWithExamples("The work item type name", CHECKLIST_WIT_EXAMPLES)
      ),
      items: z.string().describe(
        descWithExamples(
          "JSON array of template items. Each item: {text: string, required?: boolean}. Max 128 chars per item.",
          CHECKLIST_TEMPLATE_ITEMS_EXAMPLES
        )
      ),
    },
    async ({ project, workItemType, items }: any) => {
      try {
        const parsedItems = JSON.parse(items);
        if (!Array.isArray(parsedItems)) {
          throw new Error('items must be a JSON array');
        }
        const result = await ctx.checklist.updateTemplate(project, workItemType, parsedItems);
        return {
          content: [{
            type: "text",
            text: `Updated checklist template for '${workItemType}' (${result.checklistItems.length} items).\n\n${JSON.stringify(result, null, 2)}`
          }]
        };
      } catch (error: any) {
        console.error("Error updating checklist template:", error);
        return { content: [{ type: "text", text: `Failed to update checklist template: ${error.message}` }], isError: true };
      }
    }
  );
}
```

**Step 2: Update tools/index.ts**

Add import (after line 7):
```typescript
import { registerChecklistTools } from './checklist-tools.js';
```

Add call in `registerAllTools()` (after line 20, before the comment):
```typescript
  registerChecklistTools(server, ctx);
```

Update tool count comment (line 23) to:
```typescript
  // 1 config + 9 wiki + 10 work-item + 6 PR-read + 3 build + 2 variable-group + 8 sync + 8 checklist = 47
  const baseToolsCount = 47;
```

Add barrel export (after line 36):
```typescript
export { registerChecklistTools } from './checklist-tools.js';
```

**Step 3: Build and verify**

Run: `npm run build --workspace=packages/azure-devops`
Expected: Clean compilation.

**Step 4: Commit**

```bash
git add packages/azure-devops/src/tools/checklist-tools.ts packages/azure-devops/src/tools/index.ts
git commit -m "feat(azure-devops): add 8 checklist MCP tools"
```

---

## Task 7: Create Checklist CLI Commands

**Files:**
- Create: `packages/azure-devops/src/cli/commands/checklist-commands.ts`
- Modify: `packages/azure-devops/src/cli/commands/index.ts`

**Step 1: Create checklist-commands.ts**

Create `packages/azure-devops/src/cli/commands/checklist-commands.ts`:

```typescript
/**
 * Checklist CLI Commands - 8 commands for ADO work item checklists
 */

import type { Command } from 'commander';
import { getGlobalFlags, handleCliError } from '@mcp-consultant-tools/core';
import type { ServiceContext } from '../../types.js';
import { outputResult } from '../output.js';

export function registerChecklistCommands(program: Command, ctx: ServiceContext): void {
  const checklist = program.command('checklist').description('Work item checklist operations');

  checklist
    .command('get')
    .description('Get merged checklist for a work item')
    .argument('<project>', 'Project name')
    .argument('<workItemId>', 'Work item ID')
    .action(async (project: string, workItemId: string) => {
      try {
        const result = await ctx.checklist.getChecklist(project, parseInt(workItemId));
        const summary = `Checklist for #${workItemId}: ${(result as any).completionPercent}% complete (${(result as any).completedCount}/${(result as any).totalCount})`;
        outputResult({ fileName: `checklist-${workItemId}`, data: result, summary }, getGlobalFlags(program));
      } catch (error) { handleCliError(error, 'get checklist'); }
    });

  checklist
    .command('template')
    .description('Get checklist template for a work item type')
    .argument('<project>', 'Project name')
    .argument('<workItemType>', 'Work item type (e.g., "User Story", "Bug")')
    .action(async (project: string, workItemType: string) => {
      try {
        const result = await ctx.checklist.getTemplate(project, workItemType);
        const summary = result
          ? `Template for '${workItemType}': ${result.checklistItems.length} items`
          : `No template found for '${workItemType}'`;
        outputResult({ fileName: `checklist-template-${workItemType.replace(/\s+/g, '-').toLowerCase()}`, data: result, summary }, getGlobalFlags(program));
      } catch (error) { handleCliError(error, 'get checklist template'); }
    });

  checklist
    .command('templates')
    .description('List all checklist templates in a project')
    .argument('<project>', 'Project name')
    .action(async (project: string) => {
      try {
        const result = await ctx.checklist.listTemplates(project);
        const summary = `${result.length} checklist template(s) in '${project}'`;
        outputResult({ fileName: `checklist-templates-${project}`, data: result, summary }, getGlobalFlags(program));
      } catch (error) { handleCliError(error, 'list checklist templates'); }
    });

  checklist
    .command('report')
    .description('Get checklist completion report across work items')
    .argument('<project>', 'Project name')
    .option('-t, --type <type>', 'Filter by work item type')
    .option('-s, --state <state>', 'Filter by work item state')
    .option('-m, --max <n>', 'Maximum results', '200')
    .action(async (project: string, opts: any) => {
      try {
        const result = await ctx.checklist.getReport(project, opts.type, opts.state, parseInt(opts.max));
        const r = result as any;
        const summary = `Checklist report: ${r.totalWorkItems} items — ${r.fullyComplete} complete, ${r.partiallyComplete} partial, ${r.notStarted} not started`;
        outputResult({ fileName: `checklist-report-${project}`, data: result, summary }, getGlobalFlags(program));
      } catch (error) { handleCliError(error, 'get checklist report'); }
    });

  checklist
    .command('update-item')
    .description('Update checklist item state on a work item')
    .argument('<project>', 'Project name')
    .argument('<workItemId>', 'Work item ID')
    .argument('<itemId>', 'Checklist item ID')
    .argument('<state>', 'New state')
    .option('--completed-by <name>', 'Display name for completedBy')
    .action(async (project: string, workItemId: string, itemId: string, state: string, opts: any) => {
      try {
        const result = await ctx.checklist.updateItemState(project, parseInt(workItemId), itemId, state as any, opts.completedBy);
        outputResult({ fileName: `checklist-${workItemId}-updated`, data: result, summary: `Updated item '${itemId}' to '${state}'` }, getGlobalFlags(program));
      } catch (error) { handleCliError(error, 'update checklist item'); }
    });

  checklist
    .command('add-item')
    .description('Add custom checklist item to a work item')
    .argument('<project>', 'Project name')
    .argument('<workItemId>', 'Work item ID')
    .argument('<text>', 'Item text (max 128 chars)')
    .option('-r, --required', 'Mark as required')
    .action(async (project: string, workItemId: string, text: string, opts: any) => {
      try {
        const result = await ctx.checklist.addItem(project, parseInt(workItemId), text, opts.required || false);
        outputResult({ fileName: `checklist-${workItemId}-added`, data: result, summary: `Added item to #${workItemId}` }, getGlobalFlags(program));
      } catch (error) { handleCliError(error, 'add checklist item'); }
    });

  checklist
    .command('remove-item')
    .description('Remove custom checklist item from a work item')
    .argument('<project>', 'Project name')
    .argument('<workItemId>', 'Work item ID')
    .argument('<itemId>', 'Checklist item ID to remove')
    .action(async (project: string, workItemId: string, itemId: string) => {
      try {
        const result = await ctx.checklist.removeItem(project, parseInt(workItemId), itemId);
        outputResult({ fileName: `checklist-${workItemId}-removed`, data: result, summary: `Removed item '${itemId}' from #${workItemId}` }, getGlobalFlags(program));
      } catch (error) { handleCliError(error, 'remove checklist item'); }
    });

  checklist
    .command('update-template')
    .description('Update checklist template for a work item type')
    .argument('<project>', 'Project name')
    .argument('<workItemType>', 'Work item type')
    .argument('<items>', 'JSON array of items: [{"text": "...", "required": true}]')
    .action(async (project: string, workItemType: string, items: string) => {
      try {
        const parsedItems = JSON.parse(items);
        const result = await ctx.checklist.updateTemplate(project, workItemType, parsedItems);
        outputResult({
          fileName: `checklist-template-${workItemType.replace(/\s+/g, '-').toLowerCase()}-updated`,
          data: result,
          summary: `Updated template for '${workItemType}' (${result.checklistItems.length} items)`
        }, getGlobalFlags(program));
      } catch (error) { handleCliError(error, 'update checklist template'); }
    });
}
```

**Step 2: Update cli/commands/index.ts**

Add import (after line 13):
```typescript
import { registerChecklistCommands } from './checklist-commands.js';
```

Add call in `registerAllCommands()` (after line 22, before the closing `}`):
```typescript
  registerChecklistCommands(program, ctx);
```

Add barrel export (after line 31):
```typescript
export { registerChecklistCommands } from './checklist-commands.js';
```

**Step 3: Build and verify**

Run: `npm run build --workspace=packages/azure-devops`
Expected: Clean compilation.

**Step 4: Verify CLI help**

Run: `node packages/azure-devops/build/cli.js checklist --help`
Expected: Shows checklist subcommands (get, template, templates, report, update-item, add-item, remove-item, update-template).

**Step 5: Commit**

```bash
git add packages/azure-devops/src/cli/commands/checklist-commands.ts packages/azure-devops/src/cli/commands/index.ts
git commit -m "feat(azure-devops): add checklist CLI commands"
```

---

## Task 8: Update Documentation

**Files:**
- Modify: `packages/azure-devops/CLAUDE.md`
- Modify: Root `CLAUDE.md` (tool count in architecture table)

**Step 1: Update package CLAUDE.md**

In `packages/azure-devops/CLAUDE.md`, update the tools count at the top from:
```
- **Tools:** 39 tools (46 with PR write enabled), 4 prompts
```
to:
```
- **Tools:** 47 tools (54 with PR write enabled), 4 prompts
```

Add a new section before the "## Reference" section:

```markdown
## Checklist Tools (v28+)

Read/write tools for the `mohitbagra/workitem-checklist` Azure DevOps extension. Checklists are stored in the Extension Data Service, not in work item fields.

**Read tools (always available):**
- `get-checklist` - Get merged checklist for a work item (template + overrides + custom items)
- `get-checklist-template` - Get default template for a work item type
- `list-checklist-templates` - List all templates in a project
- `get-checklist-report` - Completion report across work items (cross-references with ADO work items)

**Write tools (require `AZUREDEVOPS_ENABLE_WORK_ITEM_WRITE=true`):**
- `update-checklist-item` - Update state of a checklist item (New/In Progress/Blocked/N/A/Completed)
- `add-checklist-item` - Add custom item to shared checklist
- `remove-checklist-item` - Remove custom item from shared checklist
- `update-checklist-template` - Update default template for a work item type

**Usage:**
```bash
# Get checklist for a work item
get-checklist(project="MyProject", workItemId=1055)

# Mark item as completed
update-checklist-item(project="MyProject", workItemId=1055, itemId="1748659733038", state="Completed")

# Get completion report for all active User Stories
get-checklist-report(project="MyProject", workItemType="User Story", workItemState="Active")
```

**Key concepts:**
- Templates define standard items per work item type (e.g., all User Stories get the same checklist)
- Overrides store per-work-item state (completed, in progress, etc.)
- Custom items are additional items added to specific work items
- The merge-on-read pattern combines template + overrides + custom items at read time
```

**Step 2: Update root CLAUDE.md tool count**

In the root `CLAUDE.md`, update the azure-devops line in the architecture table from:
```
│   ├── azure-devops/                   # Azure DevOps (46 tools)
```
to:
```
│   ├── azure-devops/                   # Azure DevOps (54 tools)
```

**Step 3: Commit**

```bash
git add packages/azure-devops/CLAUDE.md CLAUDE.md
git commit -m "docs: update documentation for checklist tools"
```

---

## Task 9: Full Build + MCP Local Test

**Step 1: Full monorepo build**

Run: `npm run build`
Expected: All packages compile successfully.

**Step 2: Verify all CLIs still work**

Run:
```bash
for pkg in azure-devops azure-devops-admin powerplatform powerplatform-customization powerplatform-data figma application-insights log-analytics azure-sql service-bus sharepoint github-enterprise azure-b2c azure-data-factory azure-management azure-storage rest-api teams; do
  node packages/$pkg/build/cli.js --help > /dev/null 2>&1 && echo "OK: $pkg" || echo "FAIL: $pkg"
done
```
Expected: All OK.

**Step 3: Test checklist tools with MCP local tester**

Use the `mcp-local-tester` agent to test:
1. `get-checklist-template` with a known project and work item type
2. `list-checklist-templates` with a known project
3. `get-checklist` with a known work item ID

These are read-only tools that don't require the write flag.

**Step 4: Final commit (if any fixes needed)**

Fix any issues found during testing and commit.

---

## Summary

| Task | Description | New Files | Modified Files |
|------|-------------|-----------|----------------|
| 1 | Client `extRequest()` | — | `azure-devops-client.ts` |
| 2 | Checklist types | — | `models/api-types.ts` |
| 3 | ChecklistService | `services/checklist-service.ts` | `services/index.ts` |
| 4 | Wire ServiceContext | — | `types.ts`, `context-factory.ts` |
| 5 | Tool examples | — | `tool-examples.ts` |
| 6 | MCP tools | `tools/checklist-tools.ts` | `tools/index.ts` |
| 7 | CLI commands | `cli/commands/checklist-commands.ts` | `cli/commands/index.ts` |
| 8 | Documentation | — | `CLAUDE.md` (root + package) |
| 9 | Full build + test | — | — |
