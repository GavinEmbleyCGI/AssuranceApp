# ADO Project Management Tools — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add 7 project management tools (list, get, get-properties, create, update, delete) to azure-devops-admin, plus wildcard `*` support for `AZUREDEVOPS_PROJECTS` in both ADO packages.

**Architecture:** New `project` domain in azure-devops-admin following the existing service-tool-cli pattern. Project tools are org-scoped and bypass the project allowlist. Async operations (create/delete) poll until complete.

**Tech Stack:** TypeScript, Zod, Commander.js, Azure DevOps REST API v7.1

**Design Doc:** `docs/plans/2026-02-27-ado-project-management-tools-design.md`

---

### Task 1: Add wildcard support to AdminClient.validateProject()

**Files:**
- Modify: `packages/azure-devops-admin/src/services/admin-client.ts:39-43`

**Step 1: Edit validateProject()**

Change the `validateProject` method in `AdminClient` to short-circuit when the projects list contains `*`:

```typescript
validateProject(project: string): void {
  if (this.config.projects.includes('*')) return;
  if (!this.config.projects.includes(project)) {
    throw new Error(`Project '${project}' is not in the allowed projects list. Allowed projects: ${this.config.projects.join(', ')}`);
  }
}
```

**Step 2: Build to verify**

Run: `npm run build --workspace=packages/azure-devops-admin`
Expected: Clean build, no errors.

**Step 3: Commit**

```bash
git add packages/azure-devops-admin/src/services/admin-client.ts
git commit -m "feat(azure-devops-admin): add wildcard (*) support to project allowlist"
```

---

### Task 2: Add wildcard support to AzureDevOpsClient.validateProject()

**Files:**
- Modify: `packages/azure-devops/src/azure-devops-client.ts:56-60`

**Step 1: Edit validateProject()**

Same one-line change in the main azure-devops package:

```typescript
validateProject(project: string): void {
  if (this._config.projects.includes('*')) return;
  if (!this._config.projects.includes(project)) {
    throw new Error(`Project '${project}' is not in the allowed projects list. Allowed projects: ${this._config.projects.join(', ')}`);
  }
}
```

**Step 2: Build to verify**

Run: `npm run build --workspace=packages/azure-devops`
Expected: Clean build, no errors.

**Step 3: Commit**

```bash
git add packages/azure-devops/src/azure-devops-client.ts
git commit -m "feat(azure-devops): add wildcard (*) support to project allowlist"
```

---

### Task 3: Add ProjectService tier flags to types.ts

**Files:**
- Modify: `packages/azure-devops-admin/src/types.ts`

**Step 1: Add config fields**

Add to `AzureDevOpsAdminConfig` interface (after `enableClassificationNodeDelete`):

```typescript
  // Project operations
  enableProjectUpsert?: boolean;
  enableProjectDelete?: boolean;
```

**Step 2: Add tier flags**

Add to `TierFlags` interface:

```typescript
  // Project tier flags
  enableProjectUpsert: boolean;
  enableProjectDelete: boolean;
```

**Step 3: Add ProjectService to ServiceContext**

First add the import at the top of the file:

```typescript
import type { ProjectService } from './services/project-service.js';
```

Then add to `ServiceContext` interface (before `readonly tierFlags`):

```typescript
  readonly projects: ProjectService;
```

**Step 4: Build to verify (expect fail — ProjectService doesn't exist yet)**

Run: `npm run build --workspace=packages/azure-devops-admin`
Expected: Fail — `Cannot find module './services/project-service.js'`. This is expected.

**Step 5: Commit**

```bash
git add packages/azure-devops-admin/src/types.ts
git commit -m "feat(azure-devops-admin): add project service types and tier flags"
```

---

### Task 4: Create ProjectService

**Files:**
- Create: `packages/azure-devops-admin/src/services/project-service.ts`

**Step 1: Write the service**

Create `packages/azure-devops-admin/src/services/project-service.ts`:

```typescript
/**
 * Project operations for Azure DevOps Admin.
 * Org-scoped: does NOT call validateProject() — projects are the things being managed.
 */
import type { AdminClient } from './admin-client.js';
import type { AdoApiCollectionResponse } from '../types.js';

interface OperationStatus {
  id: string;
  status: string;
  resultMessage?: string;
  _links?: any;
}

export class ProjectService {
  constructor(private client: AdminClient) {}

  /**
   * List all projects in the organization.
   */
  async listProjects(
    stateFilter?: string,
    top?: number,
    skip?: number
  ): Promise<any> {
    const params = new URLSearchParams();
    params.set('api-version', this.client.apiVersion);
    if (stateFilter) params.set('stateFilter', stateFilter);
    if (top) params.set('$top', String(top));
    if (skip) params.set('$skip', String(skip));

    const response = await this.client.makeRequest<AdoApiCollectionResponse<any>>(
      `_apis/projects?${params.toString()}`
    );

    return {
      totalCount: response.count ?? response.value.length,
      projects: response.value.map((p: any) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        state: p.state,
        visibility: p.visibility,
        lastUpdateTime: p.lastUpdateTime,
        url: p.url,
      })),
    };
  }

  /**
   * Get a single project by name or ID, including capabilities.
   */
  async getProject(projectId: string): Promise<any> {
    const response = await this.client.makeRequest<any>(
      `_apis/projects/${encodeURIComponent(projectId)}?includeCapabilities=true&api-version=${this.client.apiVersion}`
    );

    return {
      id: response.id,
      name: response.name,
      description: response.description,
      state: response.state,
      visibility: response.visibility,
      lastUpdateTime: response.lastUpdateTime,
      capabilities: {
        versionControl: response.capabilities?.versioncontrol?.sourceControlType,
        processTemplate: response.capabilities?.processTemplate?.templateName,
      },
    };
  }

  /**
   * Get extended project properties.
   */
  async getProjectProperties(projectId: string): Promise<any> {
    const response = await this.client.makeRequest<any>(
      `_apis/projects/${encodeURIComponent(projectId)}/properties?api-version=7.1-preview.1`
    );

    const properties: Record<string, string> = {};
    if (response.value) {
      for (const prop of response.value) {
        properties[prop.name] = prop.value;
      }
    }

    return { projectId, properties };
  }

  /**
   * Create a new project. Polls until the operation completes.
   */
  async createProject(
    name: string,
    description?: string,
    visibility?: string,
    processTemplate?: string,
    versionControl?: string
  ): Promise<any> {
    // Resolve process template name to ID
    const templateId = await this.resolveProcessTemplateId(processTemplate || 'Agile');

    const body = {
      name,
      description: description || '',
      visibility: visibility || 'private',
      capabilities: {
        versioncontrol: {
          sourceControlType: versionControl || 'Git',
        },
        processTemplate: {
          templateTypeId: templateId,
        },
      },
    };

    const operation = await this.client.makeRequest<OperationStatus>(
      `_apis/projects?api-version=${this.client.apiVersion}`,
      'POST',
      body
    );

    // Poll until complete
    const result = await this.pollOperation(operation.id);

    return {
      operationId: operation.id,
      status: result.status,
      name,
      description: description || '',
      visibility: visibility || 'private',
      processTemplate: processTemplate || 'Agile',
      versionControl: versionControl || 'Git',
    };
  }

  /**
   * Update a project's name and/or description.
   */
  async updateProject(
    projectId: string,
    updates: { name?: string; description?: string }
  ): Promise<any> {
    const response = await this.client.makeRequest<any>(
      `_apis/projects/${encodeURIComponent(projectId)}?api-version=${this.client.apiVersion}`,
      'PATCH',
      updates,
      undefined,
      'application/json'
    );

    // Update may return an operation (async) or the project directly
    if (response.id && response.status) {
      const result = await this.pollOperation(response.id);
      return { operationId: response.id, status: result.status, projectId, ...updates };
    }

    return {
      id: response.id,
      name: response.name,
      description: response.description,
      projectId,
    };
  }

  /**
   * Delete a project. Polls until the operation completes.
   */
  async deleteProject(projectId: string): Promise<any> {
    // First resolve to GUID if a name was provided
    const project = await this.getProject(projectId);

    const operation = await this.client.makeRequest<OperationStatus>(
      `_apis/projects/${project.id}?api-version=${this.client.apiVersion}`,
      'DELETE'
    );

    const result = await this.pollOperation(operation.id);

    return {
      operationId: operation.id,
      status: result.status,
      projectId: project.id,
      projectName: project.name,
      deleted: result.status === 'succeeded',
    };
  }

  /**
   * Resolve a process template name (e.g., "Agile") to its GUID.
   */
  private async resolveProcessTemplateId(templateName: string): Promise<string> {
    const response = await this.client.makeRequest<AdoApiCollectionResponse<any>>(
      `_apis/process/processes?api-version=${this.client.apiVersion}`
    );

    const match = response.value.find(
      (p: any) => p.name.toLowerCase() === templateName.toLowerCase()
    );

    if (!match) {
      const available = response.value.map((p: any) => p.name).join(', ');
      throw new Error(
        `Process template '${templateName}' not found. Available templates: ${available}`
      );
    }

    return match.typeId;
  }

  /**
   * Poll an async operation until it completes or times out.
   */
  private async pollOperation(
    operationId: string,
    timeoutMs: number = 60000,
    intervalMs: number = 2000
  ): Promise<OperationStatus> {
    const start = Date.now();

    while (Date.now() - start < timeoutMs) {
      const op = await this.client.makeRequest<OperationStatus>(
        `_apis/operations/${operationId}?api-version=${this.client.apiVersion}`
      );

      if (op.status === 'succeeded') {
        return op;
      }
      if (op.status === 'failed' || op.status === 'cancelled') {
        throw new Error(
          `Operation ${operationId} ${op.status}: ${op.resultMessage || 'no details'}`
        );
      }

      // Wait before polling again
      await new Promise(resolve => setTimeout(resolve, intervalMs));
    }

    throw new Error(`Operation ${operationId} timed out after ${timeoutMs / 1000}s`);
  }
}
```

**Step 2: Export from services barrel**

Add to `packages/azure-devops-admin/src/services/index.ts`:

```typescript
export { ProjectService } from './project-service.js';
```

**Step 3: Build to verify (expect fail — not yet wired into ServiceContext)**

Run: `npm run build --workspace=packages/azure-devops-admin`
Expected: Fail — index.ts and context-factory.ts don't return `projects` getter yet.

**Step 4: Commit**

```bash
git add packages/azure-devops-admin/src/services/project-service.ts packages/azure-devops-admin/src/services/index.ts
git commit -m "feat(azure-devops-admin): add ProjectService with full CRUD + async polling"
```

---

### Task 5: Wire ProjectService into index.ts and context-factory.ts

**Files:**
- Modify: `packages/azure-devops-admin/src/index.ts`
- Modify: `packages/azure-devops-admin/src/context-factory.ts`

**Step 1: Update index.ts**

Add import (after the ArtifactFeedService import on line 23):

```typescript
import { ProjectService } from './services/project-service.js';
```

Add config flags (after `enableClassificationNodeDelete` on line 63):

```typescript
        enableProjectUpsert: process.env.AZUREDEVOPS_ENABLE_PROJECT_UPSERT === "true",
        enableProjectDelete: process.env.AZUREDEVOPS_ENABLE_PROJECT_DELETE === "true",
```

Add tier flags (after `enableClassificationNodeDelete` on line 87):

```typescript
    enableProjectUpsert: process.env.AZUREDEVOPS_ENABLE_PROJECT_UPSERT === "true",
    enableProjectDelete: process.env.AZUREDEVOPS_ENABLE_PROJECT_DELETE === "true",
```

Add getter (after `artifactFeeds` getter, before `tierFlags`):

```typescript
    get projects() { return new ProjectService(getClient()); },
```

**Step 2: Update context-factory.ts**

Mirror the same changes. Add import (after ArtifactFeedService import):

```typescript
import { ProjectService } from './services/project-service.js';
```

Add config flags (after `enableClassificationNodeDelete`):

```typescript
        enableProjectUpsert: process.env.AZUREDEVOPS_ENABLE_PROJECT_UPSERT === 'true',
        enableProjectDelete: process.env.AZUREDEVOPS_ENABLE_PROJECT_DELETE === 'true',
```

Add tier flags (after `enableClassificationNodeDelete`):

```typescript
    enableProjectUpsert: process.env.AZUREDEVOPS_ENABLE_PROJECT_UPSERT === 'true',
    enableProjectDelete: process.env.AZUREDEVOPS_ENABLE_PROJECT_DELETE === 'true',
```

Add getter (after `artifactFeeds` getter, before `tierFlags`):

```typescript
    get projects() { return new ProjectService(getClient()); },
```

**Step 3: Update AdminClient constructor defaults**

In `packages/azure-devops-admin/src/services/admin-client.ts`, add defaults in the constructor (after `enableClassificationNodeDelete` line 30):

```typescript
      enableProjectUpsert: config.enableProjectUpsert ?? false,
      enableProjectDelete: config.enableProjectDelete ?? false,
```

**Step 4: Build to verify**

Run: `npm run build --workspace=packages/azure-devops-admin`
Expected: Clean build. All types now satisfied.

**Step 5: Commit**

```bash
git add packages/azure-devops-admin/src/index.ts packages/azure-devops-admin/src/context-factory.ts packages/azure-devops-admin/src/services/admin-client.ts
git commit -m "feat(azure-devops-admin): wire ProjectService into ServiceContext and tier flags"
```

---

### Task 6: Add project tool examples

**Files:**
- Modify: `packages/azure-devops-admin/src/tool-examples.ts`

**Step 1: Add examples**

Append to end of `tool-examples.ts`:

```typescript

/** Process template types for project creation */
export const PROJECT_PROCESS_EXAMPLES = [
  { label: 'Agile process (default)', value: 'Agile' },
  { label: 'Scrum process', value: 'Scrum' },
  { label: 'Basic process', value: 'Basic' },
  { label: 'CMMI process', value: 'CMMI' },
];

/** Project visibility options */
export const PROJECT_VISIBILITY_EXAMPLES = [
  { label: 'Organization members only (default)', value: 'private' },
  { label: 'Public (visible to everyone)', value: 'public' },
];

/** Project state filter for listing */
export const PROJECT_STATE_FILTER_EXAMPLES = [
  { label: 'All states', value: 'all' },
  { label: 'Active projects (default)', value: 'wellFormed' },
  { label: 'Being created', value: 'createPending' },
  { label: 'Being deleted', value: 'deleting' },
];

/** Version control type for project creation */
export const PROJECT_VERSION_CONTROL_EXAMPLES = [
  { label: 'Git (default)', value: 'Git' },
  { label: 'Team Foundation Version Control', value: 'Tfvc' },
];
```

**Step 2: Build to verify**

Run: `npm run build --workspace=packages/azure-devops-admin`
Expected: Clean build.

**Step 3: Commit**

```bash
git add packages/azure-devops-admin/src/tool-examples.ts
git commit -m "feat(azure-devops-admin): add project tool examples"
```

---

### Task 7: Create project MCP tools

**Files:**
- Create: `packages/azure-devops-admin/src/tools/project-tools.ts`

**Step 1: Write the tools file**

Create `packages/azure-devops-admin/src/tools/project-tools.ts`:

```typescript
/**
 * Project tools - read-only, upsert (Tier 2), and delete (Tier 3).
 * Org-scoped: these tools do NOT take a project parameter for scoping.
 */
import { z } from 'zod';
import type { ServiceContext } from '../types.js';
import {
  descWithExamples,
  PROJECT_PROCESS_EXAMPLES,
  PROJECT_VISIBILITY_EXAMPLES,
  PROJECT_STATE_FILTER_EXAMPLES,
  PROJECT_VERSION_CONTROL_EXAMPLES,
} from '../tool-examples.js';

export function registerProjectTools(server: any, ctx: ServiceContext): { readonly: number; upsert: number; delete: number } {
  let readonlyCount = 0;
  let upsertCount = 0;
  let deleteCount = 0;

  // ========================================
  // PROJECT READ-ONLY TOOLS
  // ========================================
  server.tool(
    "list-projects",
    "List all projects in the Azure DevOps organization. Returns project name, state, visibility, and last update time.",
    {
      stateFilter: z.string().optional().describe(
        descWithExamples("Filter by project state (default: wellFormed)", PROJECT_STATE_FILTER_EXAMPLES)
      ),
      top: z.number().optional().describe("Maximum number of projects to return"),
      skip: z.number().optional().describe("Number of projects to skip (for pagination)"),
    },
    async ({ stateFilter, top, skip }: any) => {
      try {
        const result = await ctx.projects.listProjects(stateFilter, top, skip);
        return { content: [{ type: "text", text: `Projects in organization:\n\n${JSON.stringify(result, null, 2)}` }] };
      } catch (error: any) {
        console.error("Error listing projects:", error);
        return { content: [{ type: "text", text: `Failed to list projects: ${error.message}` }], isError: true };
      }
    }
  );
  readonlyCount++;

  server.tool(
    "get-project",
    "Get detailed information about a project including version control type and process template.",
    {
      projectId: z.string().describe("Project name or ID (GUID)"),
    },
    async ({ projectId }: any) => {
      try {
        const result = await ctx.projects.getProject(projectId);
        return { content: [{ type: "text", text: `Project '${projectId}':\n\n${JSON.stringify(result, null, 2)}` }] };
      } catch (error: any) {
        console.error("Error getting project:", error);
        return { content: [{ type: "text", text: `Failed to get project: ${error.message}` }], isError: true };
      }
    }
  );
  readonlyCount++;

  server.tool(
    "get-project-properties",
    "Get extended project properties (process template ID, system capabilities, etc.).",
    {
      projectId: z.string().describe("Project name or ID (GUID)"),
    },
    async ({ projectId }: any) => {
      try {
        const result = await ctx.projects.getProjectProperties(projectId);
        return { content: [{ type: "text", text: `Properties for '${projectId}':\n\n${JSON.stringify(result, null, 2)}` }] };
      } catch (error: any) {
        console.error("Error getting project properties:", error);
        return { content: [{ type: "text", text: `Failed to get project properties: ${error.message}` }], isError: true };
      }
    }
  );
  readonlyCount++;

  // ========================================
  // PROJECT UPSERT TOOLS (Tier 2)
  // ========================================
  if (ctx.tierFlags.enableProjectUpsert) {
    server.tool(
      "create-project",
      "Create a new Azure DevOps project. Polls until the operation completes (~5-30 seconds). (requires AZUREDEVOPS_ENABLE_PROJECT_UPSERT=true)",
      {
        name: z.string().describe("Project name (must be unique in the organization)"),
        description: z.string().optional().describe("Project description"),
        visibility: z.string().optional().describe(
          descWithExamples("Project visibility (default: private)", PROJECT_VISIBILITY_EXAMPLES)
        ),
        processTemplate: z.string().optional().describe(
          descWithExamples("Process template name (default: Agile)", PROJECT_PROCESS_EXAMPLES)
        ),
        versionControl: z.string().optional().describe(
          descWithExamples("Version control type (default: Git)", PROJECT_VERSION_CONTROL_EXAMPLES)
        ),
      },
      async ({ name, description, visibility, processTemplate, versionControl }: any) => {
        try {
          const result = await ctx.projects.createProject(name, description, visibility, processTemplate, versionControl);
          return { content: [{ type: "text", text: `Created project '${name}':\n\n${JSON.stringify(result, null, 2)}` }] };
        } catch (error: any) {
          console.error("Error creating project:", error);
          return { content: [{ type: "text", text: `Failed to create project: ${error.message}` }], isError: true };
        }
      }
    );
    upsertCount++;

    server.tool(
      "update-project",
      "Update a project's name and/or description. (requires AZUREDEVOPS_ENABLE_PROJECT_UPSERT=true)",
      {
        projectId: z.string().describe("Project name or ID (GUID)"),
        name: z.string().optional().describe("New project name"),
        description: z.string().optional().describe("New project description"),
      },
      async ({ projectId, name, description }: any) => {
        try {
          const updates: any = {};
          if (name !== undefined) updates.name = name;
          if (description !== undefined) updates.description = description;
          const result = await ctx.projects.updateProject(projectId, updates);
          return { content: [{ type: "text", text: `Updated project '${projectId}':\n\n${JSON.stringify(result, null, 2)}` }] };
        } catch (error: any) {
          console.error("Error updating project:", error);
          return { content: [{ type: "text", text: `Failed to update project: ${error.message}` }], isError: true };
        }
      }
    );
    upsertCount++;
  }

  // ========================================
  // PROJECT DELETE TOOLS (Tier 3)
  // ========================================
  if (ctx.tierFlags.enableProjectDelete) {
    server.tool(
      "delete-project",
      "DESTRUCTIVE: Permanently delete an Azure DevOps project and all its data. This cannot be undone. Polls until the operation completes. (requires AZUREDEVOPS_ENABLE_PROJECT_DELETE=true)",
      {
        projectId: z.string().describe("Project name or ID (GUID) to delete"),
      },
      async ({ projectId }: any) => {
        try {
          const result = await ctx.projects.deleteProject(projectId);
          return { content: [{ type: "text", text: `Deleted project '${projectId}':\n\n${JSON.stringify(result, null, 2)}` }] };
        } catch (error: any) {
          console.error("Error deleting project:", error);
          return { content: [{ type: "text", text: `Failed to delete project: ${error.message}` }], isError: true };
        }
      }
    );
    deleteCount++;
  }

  return { readonly: readonlyCount, upsert: upsertCount, delete: deleteCount };
}
```

**Step 2: Register in tools barrel**

Add import to `packages/azure-devops-admin/src/tools/index.ts` (after `registerArtifactFeedTools` import):

```typescript
import { registerProjectTools } from './project-tools.js';
```

Add to the `groups` array (after `registerArtifactFeedTools(server, ctx)`):

```typescript
    registerProjectTools(server, ctx),
```

Add barrel export at the bottom:

```typescript
export { registerProjectTools } from './project-tools.js';
```

**Step 3: Build to verify**

Run: `npm run build --workspace=packages/azure-devops-admin`
Expected: Clean build.

**Step 4: Commit**

```bash
git add packages/azure-devops-admin/src/tools/project-tools.ts packages/azure-devops-admin/src/tools/index.ts
git commit -m "feat(azure-devops-admin): add project MCP tools (3 read-only + 2 upsert + 1 delete)"
```

---

### Task 8: Create project CLI commands

**Files:**
- Create: `packages/azure-devops-admin/src/cli/commands/project-commands.ts`

**Step 1: Write the CLI commands**

Create `packages/azure-devops-admin/src/cli/commands/project-commands.ts`:

```typescript
/**
 * Project CLI Commands - list, get, properties, create, update, delete
 */

import type { Command } from 'commander';
import { getGlobalFlags, handleCliError } from '@mcp-consultant-tools/core';
import type { ServiceContext } from '../../types.js';
import { outputResult } from '../output.js';

export function registerProjectCommands(program: Command, ctx: ServiceContext): void {
  const proj = program.command('project').alias('p').description('Project operations');

  proj
    .command('list')
    .description('List all projects in the organization')
    .option('-s, --state <filter>', 'State filter (all, wellFormed, createPending, deleting)')
    .option('-t, --top <n>', 'Maximum number of results')
    .option('--skip <n>', 'Number to skip (pagination)')
    .action(async (opts: any) => {
      try {
        const result = await ctx.projects.listProjects(
          opts.state,
          opts.top ? parseInt(opts.top) : undefined,
          opts.skip ? parseInt(opts.skip) : undefined
        );
        outputResult(
          { fileName: 'projects-list', data: result, summary: `Found ${result.totalCount} projects` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'list projects'); }
    });

  proj
    .command('get')
    .description('Get project details including capabilities')
    .argument('<projectId>', 'Project name or ID')
    .action(async (projectId: string) => {
      try {
        const result = await ctx.projects.getProject(projectId);
        outputResult(
          { fileName: `project-${projectId}`, data: result, summary: `Project: ${result.name}` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'get project'); }
    });

  proj
    .command('properties')
    .description('Get extended project properties')
    .argument('<projectId>', 'Project name or ID')
    .action(async (projectId: string) => {
      try {
        const result = await ctx.projects.getProjectProperties(projectId);
        outputResult(
          { fileName: `project-props-${projectId}`, data: result, summary: `Properties for '${projectId}'` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'get project properties'); }
    });

  proj
    .command('create')
    .description('Create a new project (polls until complete)')
    .argument('<name>', 'Project name')
    .option('-d, --description <text>', 'Project description')
    .option('-v, --visibility <type>', 'Visibility: private or public', 'private')
    .option('--process <template>', 'Process template: Agile, Scrum, Basic, CMMI', 'Agile')
    .option('--vcs <type>', 'Version control: Git or Tfvc', 'Git')
    .action(async (name: string, opts: any) => {
      try {
        const result = await ctx.projects.createProject(
          name, opts.description, opts.visibility, opts.process, opts.vcs
        );
        outputResult(
          { fileName: `project-created-${name}`, data: result, summary: `Created project '${name}'` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'create project'); }
    });

  proj
    .command('update')
    .description('Update a project name and/or description')
    .argument('<projectId>', 'Project name or ID')
    .option('-n, --name <name>', 'New project name')
    .option('-d, --description <text>', 'New project description')
    .action(async (projectId: string, opts: any) => {
      try {
        const updates: any = {};
        if (opts.name) updates.name = opts.name;
        if (opts.description) updates.description = opts.description;
        const result = await ctx.projects.updateProject(projectId, updates);
        outputResult(
          { fileName: `project-updated-${projectId}`, data: result, summary: `Updated project '${projectId}'` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'update project'); }
    });

  proj
    .command('delete')
    .description('Delete a project (DESTRUCTIVE, polls until complete)')
    .argument('<projectId>', 'Project name or ID')
    .action(async (projectId: string) => {
      try {
        const result = await ctx.projects.deleteProject(projectId);
        outputResult(
          { fileName: `project-deleted-${projectId}`, data: result, summary: `Deleted project '${projectId}'` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'delete project'); }
    });
}
```

**Step 2: Register in CLI barrel**

Add import to `packages/azure-devops-admin/src/cli/commands/index.ts` (after `registerArtifactFeedCommands` import):

```typescript
import { registerProjectCommands } from './project-commands.js';
```

Add to `registerAllCommands()` (after `registerArtifactFeedCommands`):

```typescript
  registerProjectCommands(program, ctx);
```

Add barrel export at the bottom:

```typescript
export { registerProjectCommands } from './project-commands.js';
```

**Step 3: Build to verify**

Run: `npm run build --workspace=packages/azure-devops-admin`
Expected: Clean build.

**Step 4: Verify CLI help**

Run: `node packages/azure-devops-admin/build/cli.js project --help`
Expected: Shows list, get, properties, create, update, delete subcommands.

**Step 5: Commit**

```bash
git add packages/azure-devops-admin/src/cli/commands/project-commands.ts packages/azure-devops-admin/src/cli/commands/index.ts
git commit -m "feat(azure-devops-admin): add project CLI commands"
```

---

### Task 9: Full build verification

**Files:** None (verification only)

**Step 1: Build all packages**

Run: `npm run build`
Expected: Clean build across all packages.

**Step 2: Verify CLI help works**

Run: `node packages/azure-devops-admin/build/cli.js --help`
Expected: Shows `project` command in the list.

Run: `node packages/azure-devops-admin/build/cli.js project --help`
Expected: Shows all 6 subcommands: list, get, properties, create, update, delete.

**Step 3: Verify all CLIs still work**

Run:
```bash
for pkg in azure-devops azure-devops-admin powerplatform powerplatform-customization powerplatform-data figma application-insights log-analytics azure-sql service-bus sharepoint github-enterprise azure-b2c azure-data-factory azure-management azure-storage rest-api teams; do
  node packages/$pkg/build/cli.js --help > /dev/null 2>&1 && echo "OK: $pkg" || echo "FAIL: $pkg"
done
```
Expected: All OK.

**Step 4: Commit (if any fixes needed)**

No commit expected if all passes.

---

### Task 10: Update documentation

**Files:**
- Modify: `packages/azure-devops-admin/CLAUDE.md`
- Modify: `CLAUDE.md` (root)

**Step 1: Update package CLAUDE.md**

In `packages/azure-devops-admin/CLAUDE.md`:

- Update tool count from `60 tools (27 read-only + 24 upsert + 9 delete)` to `66 tools (30 read-only + 26 upsert + 10 delete)`
- Add Project Tools section after Artifact Feed Tools:

```markdown
### Project Tools (6)
- Read-only: `list-projects`, `get-project`, `get-project-properties`
- Upsert: `create-project`, `update-project`
- Delete: `delete-project`
```

- Add to Environment Configuration:

```bash
# Project operations
AZUREDEVOPS_ENABLE_PROJECT_UPSERT=false
AZUREDEVOPS_ENABLE_PROJECT_DELETE=false
```

- Add note about wildcard support:

```markdown
### Wildcard Project Access

Set `AZUREDEVOPS_PROJECTS=*` to allow access to all projects in the organization without listing them individually. Project management tools (list-projects, get-project, create-project, etc.) always operate at the org level and are not restricted by the project allowlist.
```

**Step 2: Update root CLAUDE.md**

Update the tool count for azure-devops-admin from `60 tools` to `66 tools`.

**Step 3: Commit**

```bash
git add packages/azure-devops-admin/CLAUDE.md CLAUDE.md
git commit -m "docs: update tool counts and add project tools documentation"
```

---

### Task 11: MCP local test

**Step 1: Run the mcp-local-tester agent**

Use the `mcp-local-tester` agent to test the `list-projects` tool:

```
Test the list-projects tool in azure-devops-admin package with args: {}
```

Note: This requires ADO credentials in the environment. If not available, skip and verify manually after the user connects the MCP server.

**Step 2: If tests pass, inform user they can reconnect**

---

## Summary of Changes

| File | Action |
|------|--------|
| `packages/azure-devops-admin/src/services/admin-client.ts` | Wildcard `*` support + config defaults |
| `packages/azure-devops/src/azure-devops-client.ts` | Wildcard `*` support |
| `packages/azure-devops-admin/src/types.ts` | ProjectService + tier flags |
| `packages/azure-devops-admin/src/services/project-service.ts` | **NEW** — Full CRUD + async polling |
| `packages/azure-devops-admin/src/services/index.ts` | Export ProjectService |
| `packages/azure-devops-admin/src/index.ts` | Wire ProjectService + tier flags |
| `packages/azure-devops-admin/src/context-factory.ts` | Mirror index.ts changes |
| `packages/azure-devops-admin/src/tool-examples.ts` | Project examples |
| `packages/azure-devops-admin/src/tools/project-tools.ts` | **NEW** — 6 MCP tools |
| `packages/azure-devops-admin/src/tools/index.ts` | Register project tools |
| `packages/azure-devops-admin/src/cli/commands/project-commands.ts` | **NEW** — 6 CLI commands |
| `packages/azure-devops-admin/src/cli/commands/index.ts` | Register project commands |
| `packages/azure-devops-admin/CLAUDE.md` | Tool counts + docs |
| `CLAUDE.md` | Tool count update |
