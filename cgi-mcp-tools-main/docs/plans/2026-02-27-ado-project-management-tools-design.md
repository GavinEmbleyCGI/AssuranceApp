# ADO Project Management Tools — Design

**Date:** 2026-02-27
**Package:** `@mcp-consultant-tools/azure-devops-admin`
**Branch:** `release/28.0`

## Goal

Add full CRUD project management tools to the azure-devops-admin package, plus a wildcard (`*`) option for `AZUREDEVOPS_PROJECTS` across both ADO packages.

## Scope

### 1. Project Management Tools (7 tools)

New `project` domain in `azure-devops-admin` following the existing service-tool pattern.

**Tier 1 — Read-only (always available):**

| Tool | Params | Description |
|------|--------|-------------|
| `list-projects` | `stateFilter?`, `top?`, `skip?` | List all projects in the org. Optional state filter (all, wellFormed, createPending, deleting, new). |
| `get-project` | `projectId` | Get project details by name or ID. Includes capabilities (version control type, process template). |
| `get-project-properties` | `projectId` | Get extended project properties. |

**Tier 2 — Upsert (`AZUREDEVOPS_ENABLE_PROJECT_UPSERT=true`):**

| Tool | Params | Description |
|------|--------|-------------|
| `create-project` | `name`, `description?`, `visibility?`, `processTemplate?`, `versionControl?` | Create a new project. Polls operation until complete (~5-30s). |
| `update-project` | `projectId`, `name?`, `description?` | Update project name and/or description. |

**Tier 3 — Delete (`AZUREDEVOPS_ENABLE_PROJECT_DELETE=true`):**

| Tool | Params | Description |
|------|--------|-------------|
| `delete-project` | `projectId` | Delete a project. Polls operation until complete. |

### 2. Wildcard Project Access

Both `azure-devops` and `azure-devops-admin` packages will support:

```
AZUREDEVOPS_PROJECTS=*
```

When set to `*`, `validateProject()` becomes a no-op — all projects are accessible. This lets IT admins work across the full org without maintaining an explicit list.

**Changed files:**
- `packages/azure-devops-admin/src/services/admin-client.ts` — `validateProject()`
- `packages/azure-devops/src/azure-devops-client.ts` — `validateProject()`

## Architecture

### Project Allowlist Bypass

Project tools operate at **org level** and do NOT call `validateProject()`. The allowlist governs tools that work *within* projects (work items, pipelines, etc.), not the projects themselves.

### Async Operation Handling

`create-project` and `delete-project` are async in the ADO API. The service will:

1. POST/DELETE to start the operation → receive `operationId`
2. Poll `GET _apis/operations/{operationId}?api-version=7.1` every 2 seconds
3. Return final result on success, or throw on failure/timeout (60s max)

### Process Template Resolution

`create-project` accepts a human-readable template name (Agile, Scrum, Basic, CMMI). The service:

1. Calls `GET _apis/process/processes?api-version=7.1` to list available templates
2. Matches by name (case-insensitive)
3. Uses the template's `typeId` in the project creation payload
4. Defaults to "Agile" if not specified

### API Endpoints

| Operation | Method | Endpoint |
|-----------|--------|----------|
| List projects | GET | `_apis/projects?api-version=7.1` |
| Get project | GET | `_apis/projects/{projectId}?api-version=7.1&includeCapabilities=true` |
| Get properties | GET | `_apis/projects/{projectId}/properties?api-version=7.1-preview.1` |
| Create project | POST | `_apis/projects?api-version=7.1` |
| Update project | PATCH | `_apis/projects/{projectId}?api-version=7.1` |
| Delete project | DELETE | `_apis/projects/{projectId}?api-version=7.1` |
| Poll operation | GET | `_apis/operations/{operationId}?api-version=7.1` |
| List processes | GET | `_apis/process/processes?api-version=7.1` |

### Create Project Payload

```json
{
  "name": "My New Project",
  "description": "Project description",
  "visibility": "private",
  "capabilities": {
    "versioncontrol": { "sourceControlType": "Git" },
    "processTemplate": { "templateTypeId": "<guid-from-process-list>" }
  }
}
```

## New Files

```
packages/azure-devops-admin/src/
  services/project-service.ts         # ProjectService class
  tools/project-tools.ts              # registerProjectTools()
  cli/commands/project-commands.ts    # CLI commands
```

## Modified Files

```
packages/azure-devops-admin/src/
  types.ts                            # Add ProjectService to ServiceContext, add tier flags
  index.ts                            # Wire ProjectService getter, add tier flags
  context-factory.ts                  # Mirror index.ts changes
  services/index.ts                   # Export ProjectService
  services/admin-client.ts            # Wildcard support in validateProject()
  tools/index.ts                      # Import + register project tools
  tool-examples.ts                    # Project-specific examples
  cli/commands/index.ts               # Import + register project commands

packages/azure-devops/src/
  azure-devops-client.ts              # Wildcard support in validateProject()
```

## Feature Flags

| Flag | Default | Purpose |
|------|---------|---------|
| `AZUREDEVOPS_ENABLE_PROJECT_UPSERT` | `false` | Enable create/update project |
| `AZUREDEVOPS_ENABLE_PROJECT_DELETE` | `false` | Enable delete project |

## Tool Examples

```typescript
export const PROJECT_PROCESS_EXAMPLES = [
  { label: 'Agile process (default)', value: 'Agile' },
  { label: 'Scrum process', value: 'Scrum' },
  { label: 'Basic process', value: 'Basic' },
  { label: 'CMMI process', value: 'CMMI' },
];

export const PROJECT_VISIBILITY_EXAMPLES = [
  { label: 'Organization members only (default)', value: 'private' },
  { label: 'Public (visible to everyone)', value: 'public' },
];

export const PROJECT_STATE_FILTER_EXAMPLES = [
  { label: 'All states', value: 'all' },
  { label: 'Active projects (default)', value: 'wellFormed' },
  { label: 'Being created', value: 'createPending' },
  { label: 'Being deleted', value: 'deleting' },
];
```

## Documentation Updates

- `packages/azure-devops-admin/CLAUDE.md` — Add Project Tools section, update tool count
- `docs/documentation/AZURE_DEVOPS_ADMIN.md` — Add Project Management section
- `docs/technical/AZURE_DEVOPS_TECHNICAL.md` — Add project tools architecture
- Root `CLAUDE.md` — Update tool count for azure-devops-admin
- `.env.example` files — Add new feature flags
