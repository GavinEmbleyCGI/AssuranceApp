# Azure DevOps Configuration & Admin Tools - Implementation Plan

**Date:** 2026-01-03
**Status:** Draft
**Package:** `@mcp-consultant-tools/azure-devops`
**Estimated New Tools:** 41 (17 read, 18 upsert, 6 delete/disable)

---

## 1. Overview

### 1.1 Purpose

Extend the Azure DevOps MCP package with comprehensive admin and configuration tools to support DevOps team workflows including:

- Pipeline setup and management
- Service connection configuration
- Variable group management (extending existing read-only tools)
- Agent pool inspection and control
- Environment configuration with approval gates

### 1.2 Design Principles

1. **Hidden by default** - Tools are not visible unless explicitly enabled to minimize context window usage
2. **Three-tier permissions** - Read → Upsert → Delete/Disable with increasing opt-in requirements
3. **Safety-first** - Destructive operations (delete/disable) require separate explicit flags
4. **Backward compatible** - Existing tools remain unchanged and always visible
5. **Clear naming** - Read tools match existing patterns; write tools use `admin-` prefix
6. **Sub-agent friendly** - Verbose data tools include guidance for delegation

### 1.3 Scope

| In Scope | Out of Scope |
|----------|--------------|
| YAML pipelines | Classic build definitions |
| YAML pipeline runs | Classic release definitions |
| Service connections (all types) | Project creation/deletion |
| Variable groups (CRUD) | Organization-level settings |
| Agent pool inspection/control | Agent installation/setup |
| Environments with checks | Kubernetes/VM resource setup |

---

## 2. Configuration Model

### 2.1 Three-Tier Permission Flags

```bash
# ═══════════════════════════════════════════════════════════════════════════════
# TIER 1: READ-ONLY (Master Switch)
# ═══════════════════════════════════════════════════════════════════════════════
# Shows 17 inspection/read-only tools. No modifications possible.
AZUREDEVOPS_SHOW_DEVOPS_ADMIN_READONLY=true

# ═══════════════════════════════════════════════════════════════════════════════
# TIER 2: UPSERT (Create + Update)
# ═══════════════════════════════════════════════════════════════════════════════
# Each flag adds corresponding create/update tools. Requires TIER 1 to be enabled.

# Pipelines: create, update, rename, queue, cancel, retry
AZUREDEVOPS_ENABLE_PIPELINE_UPSERT=true

# Service Connections: create, update, share across projects
AZUREDEVOPS_ENABLE_SERVICE_CONN_UPSERT=true

# Variable Groups: create groups, set/update variables
AZUREDEVOPS_ENABLE_VARIABLE_GROUP_UPSERT=true

# Agent Pools: update pool settings, enable disabled agents
AZUREDEVOPS_ENABLE_AGENT_POOL_UPSERT=true

# Environments: create, update, add approval checks
AZUREDEVOPS_ENABLE_ENVIRONMENT_UPSERT=true

# ═══════════════════════════════════════════════════════════════════════════════
# TIER 3: DELETE/DISABLE (Destructive Operations)
# ═══════════════════════════════════════════════════════════════════════════════
# Each flag adds corresponding destructive tools. Use with extreme caution.
# These operations are usually rare and can be performed manually if needed.

# Pipelines: delete pipeline definitions
AZUREDEVOPS_ENABLE_PIPELINE_DELETE=true

# Service Connections: delete connections
AZUREDEVOPS_ENABLE_SERVICE_CONN_DELETE=true

# Variable Groups: delete groups, remove variables
AZUREDEVOPS_ENABLE_VARIABLE_GROUP_DELETE=true

# Agent Pools: disable agents (stops accepting new jobs)
AZUREDEVOPS_ENABLE_AGENT_POOL_DISABLE=true

# Environments: delete environments, remove checks
AZUREDEVOPS_ENABLE_ENVIRONMENT_DELETE=true
```

### 2.2 Flag Dependency Rules

```
TIER 3 (DELETE/DISABLE) ──requires──▶ TIER 1 (READONLY)
TIER 2 (UPSERT)         ──requires──▶ TIER 1 (READONLY)
```

**Implementation Logic:**
```typescript
// In tool registration
const showAdminTools = process.env.AZUREDEVOPS_SHOW_DEVOPS_ADMIN_READONLY === 'true';
const enablePipelineUpsert = showAdminTools && process.env.AZUREDEVOPS_ENABLE_PIPELINE_UPSERT === 'true';
const enablePipelineDelete = showAdminTools && process.env.AZUREDEVOPS_ENABLE_PIPELINE_DELETE === 'true';
// ... etc
```

### 2.3 Typical Usage Patterns

| Use Case | Flags Enabled |
|----------|---------------|
| Inspection only | `SHOW_DEVOPS_ADMIN_READONLY` |
| Pipeline setup automation | `+ ENABLE_PIPELINE_UPSERT` |
| Full environment config | `+ ENABLE_*_UPSERT` (all) |
| Cleanup old resources | `+ ENABLE_*_DELETE` (as needed) |

---

## 3. Complete Tool Inventory

### 3.1 Pipeline Tools (14 total)

#### Read Tools (7) - Visible with `SHOW_DEVOPS_ADMIN_READONLY=true`

| Tool Name | Description | Parameters |
|-----------|-------------|------------|
| `get-pipelines` | List all YAML pipeline definitions in a project | `project` (required) |
| `get-pipeline-definition` | Get full pipeline definition including YAML path, triggers, variables | `project`, `pipelineId` |
| `get-pipeline-yaml` | Retrieve the YAML content for a pipeline definition | `project`, `pipelineId` |
| `get-pipeline-runs` | List recent runs for a pipeline with status and result | `project`, `pipelineId`, `top?` (default 10) |
| `get-build-status` | Get build details with configurable detail level | `project`, `buildId`, `detail?` ("summary" \| "timeline" \| "full", default "summary") |
| `get-build-timeline` | Get step-by-step breakdown with timings. **Returns verbose data - consider delegating to a sub-agent for analysis.** | `project`, `buildId` |
| `get-build-logs` | Get full logs for a build or specific step. **Returns verbose data - consider delegating to a sub-agent for analysis.** | `project`, `buildId`, `stepId?` |

#### Upsert Tools (6) - Visible with `+ ENABLE_PIPELINE_UPSERT=true`

| Tool Name | Description | Parameters |
|-----------|-------------|------------|
| `admin-create-pipeline` | Create new YAML pipeline from repository path | `project`, `name`, `repositoryId`, `yamlPath`, `folder?`, `triggers?` |
| `admin-update-pipeline` | Update pipeline settings (triggers, variables, queue settings) | `project`, `pipelineId`, `settings` (object) |
| `admin-rename-pipeline` | Rename a pipeline definition | `project`, `pipelineId`, `newName` |
| `admin-queue-build` | Queue a new build run with optional parameters | `project`, `pipelineId`, `branch?`, `variables?`, `parameters?` |
| `admin-cancel-build` | Cancel a running build | `project`, `buildId` |
| `admin-retry-build` | Retry a failed build (creates new run from same commit) | `project`, `buildId` |

#### Delete Tools (1) - Visible with `+ ENABLE_PIPELINE_DELETE=true`

| Tool Name | Description | Parameters |
|-----------|-------------|------------|
| `admin-delete-pipeline` | Delete a pipeline definition. **Irreversible operation.** | `project`, `pipelineId` |

---

### 3.2 Service Connection Tools (7 total)

#### Read Tools (3) - Visible with `SHOW_DEVOPS_ADMIN_READONLY=true`

| Tool Name | Description | Parameters |
|-----------|-------------|------------|
| `get-service-connections` | List all service connections in a project with type and status | `project` |
| `get-service-connection` | Get details of a specific connection (credentials masked as `***SECRET***`) | `project`, `connectionId` |
| `get-service-connection-types` | List available connection types (Azure RM, Docker, GitHub, AWS, etc.) | none |

#### Upsert Tools (3) - Visible with `+ ENABLE_SERVICE_CONN_UPSERT=true`

| Tool Name | Description | Parameters |
|-----------|-------------|------------|
| `admin-create-service-connection` | Create new service connection | `project`, `name`, `type`, `configuration` (type-specific object) |
| `admin-update-service-connection` | Update connection settings (not credentials for security) | `project`, `connectionId`, `settings` |
| `admin-share-service-connection` | Share connection across multiple projects | `connectionId`, `projectIds[]` |

#### Delete Tools (1) - Visible with `+ ENABLE_SERVICE_CONN_DELETE=true`

| Tool Name | Description | Parameters |
|-----------|-------------|------------|
| `admin-delete-service-connection` | Delete a service connection. **Pipelines using this will fail.** | `project`, `connectionId` |

---

### 3.3 Variable Group Tools (5 new, 2 existing)

#### Existing Tools (remain always visible - no change)

| Tool Name | Status |
|-----------|--------|
| `list-variable-groups` | Unchanged |
| `get-variable-group` | Unchanged |

#### Upsert Tools (4) - Visible with `SHOW_DEVOPS_ADMIN_READONLY=true` + `ENABLE_VARIABLE_GROUP_UPSERT=true`

| Tool Name | Description | Parameters |
|-----------|-------------|------------|
| `admin-create-variable-group` | Create new variable group with initial variables | `project`, `name`, `description?`, `variables` (object) |
| `admin-update-variable-group` | Update group metadata (name, description) | `project`, `groupId`, `name?`, `description?` |
| `admin-set-variable` | Set or update a variable value in a group | `project`, `groupId`, `variableName`, `value`, `isSecret?` |
| `admin-link-variable-group` | Link variable group to a pipeline | `project`, `groupId`, `pipelineId` |

#### Delete Tools (1) - Visible with `+ ENABLE_VARIABLE_GROUP_DELETE=true`

| Tool Name | Description | Parameters |
|-----------|-------------|------------|
| `admin-delete-variable-group` | Delete entire variable group. **Pipelines using this will fail.** | `project`, `groupId` |
| `admin-remove-variable` | Remove a variable from a group | `project`, `groupId`, `variableName` |

**Note:** `admin-remove-variable` is under DELETE flag as removing variables can break pipelines.

---

### 3.4 Agent Pool Tools (7 total)

#### Read Tools (4) - Visible with `SHOW_DEVOPS_ADMIN_READONLY=true`

| Tool Name | Description | Parameters |
|-----------|-------------|------------|
| `get-agent-pools` | List all agent pools (org-level and project-scoped) | `poolType?` ("automation" \| "deployment") |
| `get-agent-pool` | Get pool details including size, OS, capabilities | `poolId` |
| `get-agents` | List agents in a pool with status (online/offline/busy) | `poolId`, `includeCapabilities?` |
| `get-agent` | Get specific agent details, capabilities, and recent jobs | `poolId`, `agentId` |

#### Upsert Tools (2) - Visible with `+ ENABLE_AGENT_POOL_UPSERT=true`

| Tool Name | Description | Parameters |
|-----------|-------------|------------|
| `admin-update-agent-pool` | Update pool settings (auto-provision, maintenance) | `poolId`, `settings` |
| `admin-enable-agent` | Enable a disabled agent | `poolId`, `agentId` |

#### Disable Tools (1) - Visible with `+ ENABLE_AGENT_POOL_DISABLE=true`

| Tool Name | Description | Parameters |
|-----------|-------------|------------|
| `admin-disable-agent` | Disable an agent (stops accepting new jobs, completes current) | `poolId`, `agentId` |

---

### 3.5 Environment Tools (8 total)

#### Read Tools (3) - Visible with `SHOW_DEVOPS_ADMIN_READONLY=true`

| Tool Name | Description | Parameters |
|-----------|-------------|------------|
| `get-environments` | List all environments in a project | `project` |
| `get-environment` | Get environment details including resources and checks | `project`, `environmentId` |
| `get-environment-deployments` | List deployment history for an environment | `project`, `environmentId`, `top?` |

#### Upsert Tools (3) - Visible with `+ ENABLE_ENVIRONMENT_UPSERT=true`

| Tool Name | Description | Parameters |
|-----------|-------------|------------|
| `admin-create-environment` | Create new environment | `project`, `name`, `description?` |
| `admin-update-environment` | Update environment settings and description | `project`, `environmentId`, `name?`, `description?` |
| `admin-add-environment-check` | Add approval or check to an environment | `project`, `environmentId`, `checkType`, `configuration` |

#### Delete Tools (2) - Visible with `+ ENABLE_ENVIRONMENT_DELETE=true`

| Tool Name | Description | Parameters |
|-----------|-------------|------------|
| `admin-delete-environment` | Delete an environment. **Irreversible.** | `project`, `environmentId` |
| `admin-remove-environment-check` | Remove a check from an environment | `project`, `environmentId`, `checkId` |

---

## 4. Azure DevOps REST API Reference

### 4.1 API Endpoints by Category

#### Pipelines/Builds API

| Operation | Method | Endpoint |
|-----------|--------|----------|
| List definitions | GET | `/{project}/_apis/build/definitions?api-version=7.1` |
| Get definition | GET | `/{project}/_apis/build/definitions/{definitionId}?api-version=7.1` |
| Get YAML | GET | `/{project}/_apis/build/definitions/{definitionId}/yaml?api-version=7.1` |
| Create definition | POST | `/{project}/_apis/build/definitions?api-version=7.1` |
| Update definition | PUT | `/{project}/_apis/build/definitions/{definitionId}?api-version=7.1` |
| Delete definition | DELETE | `/{project}/_apis/build/definitions/{definitionId}?api-version=7.1` |
| List builds | GET | `/{project}/_apis/build/builds?definitions={defId}&api-version=7.1` |
| Get build | GET | `/{project}/_apis/build/builds/{buildId}?api-version=7.1` |
| Queue build | POST | `/{project}/_apis/build/builds?api-version=7.1` |
| Cancel build | PATCH | `/{project}/_apis/build/builds/{buildId}?api-version=7.1` |
| Get timeline | GET | `/{project}/_apis/build/builds/{buildId}/timeline?api-version=7.1` |
| Get logs | GET | `/{project}/_apis/build/builds/{buildId}/logs/{logId}?api-version=7.1` |

#### Service Endpoints API

| Operation | Method | Endpoint |
|-----------|--------|----------|
| List endpoints | GET | `/{project}/_apis/serviceendpoint/endpoints?api-version=7.1` |
| Get endpoint | GET | `/{project}/_apis/serviceendpoint/endpoints/{endpointId}?api-version=7.1` |
| Get types | GET | `/_apis/serviceendpoint/types?api-version=7.1` |
| Create endpoint | POST | `/{project}/_apis/serviceendpoint/endpoints?api-version=7.1` |
| Update endpoint | PUT | `/{project}/_apis/serviceendpoint/endpoints/{endpointId}?api-version=7.1` |
| Delete endpoint | DELETE | `/{project}/_apis/serviceendpoint/endpoints/{endpointId}?api-version=7.1` |
| Share endpoint | PATCH | `/_apis/serviceendpoint/endpoints/{endpointId}?api-version=7.1` |

#### Variable Groups API (Distributed Task)

| Operation | Method | Endpoint |
|-----------|--------|----------|
| List groups | GET | `/{project}/_apis/distributedtask/variablegroups?api-version=7.1` |
| Get group | GET | `/{project}/_apis/distributedtask/variablegroups/{groupId}?api-version=7.1` |
| Create group | POST | `/{project}/_apis/distributedtask/variablegroups?api-version=7.1` |
| Update group | PUT | `/{project}/_apis/distributedtask/variablegroups/{groupId}?api-version=7.1` |
| Delete group | DELETE | `/{project}/_apis/distributedtask/variablegroups/{groupId}?api-version=7.1` |

#### Agent Pools API (Distributed Task)

| Operation | Method | Endpoint |
|-----------|--------|----------|
| List pools | GET | `/_apis/distributedtask/pools?api-version=7.1` |
| Get pool | GET | `/_apis/distributedtask/pools/{poolId}?api-version=7.1` |
| Update pool | PATCH | `/_apis/distributedtask/pools/{poolId}?api-version=7.1` |
| List agents | GET | `/_apis/distributedtask/pools/{poolId}/agents?api-version=7.1` |
| Get agent | GET | `/_apis/distributedtask/pools/{poolId}/agents/{agentId}?api-version=7.1` |
| Update agent | PATCH | `/_apis/distributedtask/pools/{poolId}/agents/{agentId}?api-version=7.1` |

#### Environments API (Distributed Task)

| Operation | Method | Endpoint |
|-----------|--------|----------|
| List environments | GET | `/{project}/_apis/distributedtask/environments?api-version=7.1` |
| Get environment | GET | `/{project}/_apis/distributedtask/environments/{environmentId}?api-version=7.1` |
| Create environment | POST | `/{project}/_apis/distributedtask/environments?api-version=7.1` |
| Update environment | PATCH | `/{project}/_apis/distributedtask/environments/{environmentId}?api-version=7.1` |
| Delete environment | DELETE | `/{project}/_apis/distributedtask/environments/{environmentId}?api-version=7.1` |
| Get deployment records | GET | `/{project}/_apis/distributedtask/environments/{envId}/environmentdeploymentrecords?api-version=7.1` |

#### Checks API (Approvals and Checks)

| Operation | Method | Endpoint |
|-----------|--------|----------|
| List checks | GET | `/{project}/_apis/pipelines/checks/configurations?resourceType=environment&resourceId={envId}&api-version=7.1-preview.1` |
| Create check | POST | `/{project}/_apis/pipelines/checks/configurations?api-version=7.1-preview.1` |
| Delete check | DELETE | `/{project}/_apis/pipelines/checks/configurations/{checkId}?api-version=7.1-preview.1` |

### 4.2 Supported Service Connection Types

**All types supported** - dynamically discovered via `get-service-connection-types` tool. Common types include:

| Type | Description |
|------|-------------|
| `azurerm` | Azure Resource Manager (Service Principal, Managed Identity, Workload Identity Federation) |
| `dockerregistry` | Docker Registry (Docker Hub, ACR, generic) |
| `github` | GitHub (PAT, GitHub App, OAuth) |
| `githubenterprise` | GitHub Enterprise Server |
| `aws` | Amazon Web Services |
| `kubernetes` | Kubernetes cluster |
| `ssh` | SSH endpoint |
| `git` | External Git repository |
| `npm` | npm registry |
| `nuget` | NuGet feed |
| `maven` | Maven repository |
| `sonarqube` | SonarQube server |
| `jenkins` | Jenkins server |
| `chef` | Chef server |
| `jfrogartifactory` | JFrog Artifactory |
| `generic` | Generic service connection |

### 4.3 Supported Check Types

**All check types supported** - full implementation for maximum flexibility:

| Check Type | Description |
|------------|-------------|
| `Approval` | Manual approval required before deployment |
| `Task Check` | Run an Azure Function, REST API, or Azure Pipeline task |
| `ExclusiveLock` | Exclusive lock to prevent concurrent deployments |
| `Invoke Azure Function` | Call Azure Function and wait for completion |
| `Invoke REST API` | Call external REST API and evaluate response |
| `Query Azure Monitor Alerts` | Check Azure Monitor for active alerts |
| `Required Template` | Require pipeline to extend from specific template |
| `Evaluate artifact` | Check artifact policies |
| `Business Hours` | Only allow deployments during specified hours |
| `Branch Control` | Restrict which branches can deploy to environment |

### 4.4 Base URLs

```typescript
// Standard API
const baseUrl = `https://dev.azure.com/${organization}`;

// Search API (for full-text search)
const searchUrl = `https://almsearch.dev.azure.com/${organization}`;

// Release API (if classic releases added later)
const releaseUrl = `https://vsrm.dev.azure.com/${organization}`;
```

---

## 5. Implementation Architecture

### 5.1 File Structure Changes

```
packages/azure-devops/
├── src/
│   ├── index.ts                    # Add conditional tool registration
│   ├── AzureDevOpsService.ts       # Add new API methods (~40 new methods)
│   └── types/
│       ├── pipeline.types.ts       # NEW: Pipeline definition types
│       ├── serviceConnection.types.ts  # NEW: Service connection types
│       ├── agentPool.types.ts      # NEW: Agent pool types
│       └── environment.types.ts    # NEW: Environment types
├── docs/
│   └── ... (documentation updates)
└── package.json                    # Version bump
```

### 5.2 Service Layer Extensions

```typescript
// AzureDevOpsService.ts - New method categories

// ═══════════════════════════════════════════════════════════════════════════════
// PIPELINE METHODS
// ═══════════════════════════════════════════════════════════════════════════════
async listPipelineDefinitions(project: string): Promise<PipelineDefinition[]>
async getPipelineDefinition(project: string, definitionId: number): Promise<PipelineDefinition>
async getPipelineYaml(project: string, definitionId: number): Promise<string>
async listPipelineRuns(project: string, definitionId: number, top?: number): Promise<Build[]>
async getBuild(project: string, buildId: number): Promise<Build>
async getBuildTimeline(project: string, buildId: number): Promise<Timeline>
async getBuildLogs(project: string, buildId: number, logId?: number): Promise<string>
async createPipelineDefinition(project: string, definition: CreatePipelineRequest): Promise<PipelineDefinition>
async updatePipelineDefinition(project: string, definitionId: number, updates: UpdatePipelineRequest): Promise<PipelineDefinition>
async deletePipelineDefinition(project: string, definitionId: number): Promise<void>
async queueBuild(project: string, definitionId: number, options?: QueueBuildOptions): Promise<Build>
async cancelBuild(project: string, buildId: number): Promise<Build>

// ═══════════════════════════════════════════════════════════════════════════════
// SERVICE CONNECTION METHODS
// ═══════════════════════════════════════════════════════════════════════════════
async listServiceConnections(project: string): Promise<ServiceConnection[]>
async getServiceConnection(project: string, connectionId: string): Promise<ServiceConnection>
async getServiceConnectionTypes(): Promise<ServiceConnectionType[]>
async createServiceConnection(project: string, connection: CreateServiceConnectionRequest): Promise<ServiceConnection>
async updateServiceConnection(project: string, connectionId: string, updates: UpdateServiceConnectionRequest): Promise<ServiceConnection>
async deleteServiceConnection(project: string, connectionId: string): Promise<void>
async shareServiceConnection(connectionId: string, projectIds: string[]): Promise<void>

// ═══════════════════════════════════════════════════════════════════════════════
// VARIABLE GROUP METHODS (extending existing)
// ═══════════════════════════════════════════════════════════════════════════════
// Existing: listVariableGroups, getVariableGroup
async createVariableGroup(project: string, group: CreateVariableGroupRequest): Promise<VariableGroup>
async updateVariableGroup(project: string, groupId: number, updates: UpdateVariableGroupRequest): Promise<VariableGroup>
async setVariable(project: string, groupId: number, name: string, value: string, isSecret?: boolean): Promise<VariableGroup>
async removeVariable(project: string, groupId: number, name: string): Promise<VariableGroup>
async deleteVariableGroup(project: string, groupId: number): Promise<void>

// ═══════════════════════════════════════════════════════════════════════════════
// AGENT POOL METHODS
// ═══════════════════════════════════════════════════════════════════════════════
async listAgentPools(poolType?: string): Promise<AgentPool[]>
async getAgentPool(poolId: number): Promise<AgentPool>
async listAgents(poolId: number, includeCapabilities?: boolean): Promise<Agent[]>
async getAgent(poolId: number, agentId: number): Promise<Agent>
async updateAgentPool(poolId: number, updates: UpdateAgentPoolRequest): Promise<AgentPool>
async setAgentEnabled(poolId: number, agentId: number, enabled: boolean): Promise<Agent>

// ═══════════════════════════════════════════════════════════════════════════════
// ENVIRONMENT METHODS
// ═══════════════════════════════════════════════════════════════════════════════
async listEnvironments(project: string): Promise<Environment[]>
async getEnvironment(project: string, environmentId: number): Promise<Environment>
async getEnvironmentDeployments(project: string, environmentId: number, top?: number): Promise<DeploymentRecord[]>
async createEnvironment(project: string, environment: CreateEnvironmentRequest): Promise<Environment>
async updateEnvironment(project: string, environmentId: number, updates: UpdateEnvironmentRequest): Promise<Environment>
async deleteEnvironment(project: string, environmentId: number): Promise<void>
async addEnvironmentCheck(project: string, environmentId: number, check: CreateCheckRequest): Promise<Check>
async removeEnvironmentCheck(project: string, checkId: number): Promise<void>
```

### 5.3 Tool Registration Pattern

```typescript
// index.ts - Conditional tool registration

export function registerAzureDevOpsTools(server: McpServer) {
  const config = getAzureDevOpsConfig();

  // Existing tools - always registered (backward compatible)
  registerWikiTools(server, config);
  registerWorkItemTools(server, config);
  registerExistingVariableGroupTools(server, config);  // list + get only

  // ═══════════════════════════════════════════════════════════════════════════
  // TIER 1: Read-only DevOps Admin Tools
  // ═══════════════════════════════════════════════════════════════════════════
  if (config.showDevOpsAdminReadonly) {
    registerPipelineReadTools(server, config);       // 7 tools
    registerServiceConnReadTools(server, config);    // 3 tools
    registerAgentPoolReadTools(server, config);      // 4 tools
    registerEnvironmentReadTools(server, config);    // 3 tools

    // ═════════════════════════════════════════════════════════════════════════
    // TIER 2: Upsert Tools
    // ═════════════════════════════════════════════════════════════════════════
    if (config.enablePipelineUpsert) {
      registerPipelineUpsertTools(server, config);   // 6 tools
    }
    if (config.enableServiceConnUpsert) {
      registerServiceConnUpsertTools(server, config); // 3 tools
    }
    if (config.enableVariableGroupUpsert) {
      registerVariableGroupUpsertTools(server, config); // 4 tools
    }
    if (config.enableAgentPoolUpsert) {
      registerAgentPoolUpsertTools(server, config);  // 2 tools
    }
    if (config.enableEnvironmentUpsert) {
      registerEnvironmentUpsertTools(server, config); // 3 tools
    }

    // ═════════════════════════════════════════════════════════════════════════
    // TIER 3: Delete/Disable Tools
    // ═════════════════════════════════════════════════════════════════════════
    if (config.enablePipelineDelete) {
      registerPipelineDeleteTools(server, config);   // 1 tool
    }
    if (config.enableServiceConnDelete) {
      registerServiceConnDeleteTools(server, config); // 1 tool
    }
    if (config.enableVariableGroupDelete) {
      registerVariableGroupDeleteTools(server, config); // 2 tools
    }
    if (config.enableAgentPoolDisable) {
      registerAgentPoolDisableTools(server, config); // 1 tool
    }
    if (config.enableEnvironmentDelete) {
      registerEnvironmentDeleteTools(server, config); // 2 tools
    }
  }
}
```

### 5.4 Configuration Parsing

```typescript
// types/config.ts

interface AzureDevOpsConfig {
  // Existing
  organization: string;
  pat: string;
  projects: string[];
  apiVersion: string;
  enableWorkItemWrite: boolean;
  enableWorkItemDelete: boolean;
  enableWikiWrite: boolean;

  // NEW: Tier 1
  showDevOpsAdminReadonly: boolean;

  // NEW: Tier 2 - Upsert
  enablePipelineUpsert: boolean;
  enableServiceConnUpsert: boolean;
  enableVariableGroupUpsert: boolean;
  enableAgentPoolUpsert: boolean;
  enableEnvironmentUpsert: boolean;

  // NEW: Tier 3 - Delete/Disable
  enablePipelineDelete: boolean;
  enableServiceConnDelete: boolean;
  enableVariableGroupDelete: boolean;
  enableAgentPoolDisable: boolean;
  enableEnvironmentDelete: boolean;
}

function parseConfig(): AzureDevOpsConfig {
  return {
    // ... existing ...

    // Tier 1
    showDevOpsAdminReadonly: process.env.AZUREDEVOPS_SHOW_DEVOPS_ADMIN_READONLY === 'true',

    // Tier 2
    enablePipelineUpsert: process.env.AZUREDEVOPS_ENABLE_PIPELINE_UPSERT === 'true',
    enableServiceConnUpsert: process.env.AZUREDEVOPS_ENABLE_SERVICE_CONN_UPSERT === 'true',
    enableVariableGroupUpsert: process.env.AZUREDEVOPS_ENABLE_VARIABLE_GROUP_UPSERT === 'true',
    enableAgentPoolUpsert: process.env.AZUREDEVOPS_ENABLE_AGENT_POOL_UPSERT === 'true',
    enableEnvironmentUpsert: process.env.AZUREDEVOPS_ENABLE_ENVIRONMENT_UPSERT === 'true',

    // Tier 3
    enablePipelineDelete: process.env.AZUREDEVOPS_ENABLE_PIPELINE_DELETE === 'true',
    enableServiceConnDelete: process.env.AZUREDEVOPS_ENABLE_SERVICE_CONN_DELETE === 'true',
    enableVariableGroupDelete: process.env.AZUREDEVOPS_ENABLE_VARIABLE_GROUP_DELETE === 'true',
    enableAgentPoolDisable: process.env.AZUREDEVOPS_ENABLE_AGENT_POOL_DISABLE === 'true',
    enableEnvironmentDelete: process.env.AZUREDEVOPS_ENABLE_ENVIRONMENT_DELETE === 'true',
  };
}
```

---

## 6. Security Considerations

### 6.1 PAT Scope Requirements

| Scope | Permission | Required For |
|-------|------------|--------------|
| Build | Read | List/get pipelines, builds |
| Build | Read & Execute | Queue/cancel builds |
| Build | Administer | Create/update/delete pipelines |
| Service Connections | Read | List/get connections |
| Service Connections | Read, Query, Manage | Create/update/delete connections |
| Variable Groups | Read | List/get groups |
| Variable Groups | Read, Create, Manage | Create/update/delete groups |
| Agent Pools | Read | List/get pools and agents |
| Agent Pools | Manage | Update pool settings, enable/disable agents |
| Environment | Read | List/get environments |
| Environment | Manage | Create/update/delete environments |

### 6.2 Security Best Practices

1. **Credential Masking**
   - Service connection credentials always returned as `***SECRET***`
   - Variable group secrets always returned as `***SECRET***`
   - Never log or expose actual credential values

2. **Audit Logging**
   - All upsert/delete operations logged via `auditLogger`
   - Log includes: operation, user context, target resource, timestamp

3. **Project Allowlist**
   - All operations validate against `AZUREDEVOPS_PROJECTS` allowlist
   - Prevents accidental operations on unintended projects

4. **Confirmation in Tool Descriptions**
   - Delete tools include warning in description: "**Irreversible operation.**"
   - Users and AI assistants are made aware of consequences

### 6.3 Error Messages

```typescript
// Consistent error patterns
const errors = {
  adminToolsDisabled: 'DevOps admin tools are disabled. Set AZUREDEVOPS_SHOW_DEVOPS_ADMIN_READONLY=true to enable.',
  upsertDisabled: (category: string) =>
    `${category} upsert operations are disabled. Set AZUREDEVOPS_ENABLE_${category.toUpperCase()}_UPSERT=true to enable.`,
  deleteDisabled: (category: string) =>
    `${category} delete operations are disabled. Set AZUREDEVOPS_ENABLE_${category.toUpperCase()}_DELETE=true to enable.`,
  projectNotAllowed: (project: string) =>
    `Project '${project}' is not in the allowed projects list.`,
};
```

---

## 7. Documentation Updates Required

### 7.1 Files to Update

| File | Changes |
|------|---------|
| `README.md` | Update tool count (18 → 59), add DevOps admin section |
| `CLAUDE.md` | Update architecture overview, tool counts |
| `.env.example` | Add all 11 new environment variables with descriptions |
| `docs/documentation/AZURE_DEVOPS.md` | Add complete documentation for 41 new tools |
| `docs/technical/AZURE_DEVOPS_TECHNICAL.md` | Add implementation details for new APIs |

### 7.2 Tool Counts After Implementation

| Integration | Current | New | Total |
|-------------|---------|-----|-------|
| Azure DevOps | 18 tools, 6 prompts | +41 tools | **59 tools, 6 prompts** |

---

## 8. Testing Strategy

### 8.1 Unit Tests

- Mock Azure DevOps API responses
- Test conditional tool registration based on flags
- Test error messages when tools are disabled
- Test credential masking in responses

### 8.2 Integration Tests

- Create test project in Azure DevOps
- Test full CRUD cycle for each category
- Verify PAT scope requirements
- Test project allowlist enforcement

### 8.3 Manual Testing Checklist

- [ ] Verify zero tools visible with no flags set
- [ ] Verify read tools visible with `SHOW_DEVOPS_ADMIN_READONLY=true`
- [ ] Verify upsert tools visible with respective flags
- [ ] Verify delete tools visible with respective flags
- [ ] Test pipeline create → list → get → update → queue → cancel → delete
- [ ] Test service connection create → list → get → update → share → delete
- [ ] Test variable group create → set variable → update → remove variable → delete
- [ ] Test agent pool list → get agents → enable → disable
- [ ] Test environment create → add check → update → remove check → delete

---

## 9. Implementation Phases

### Phase 1: Foundation
1. Update `AzureDevOpsConfig` with new flags
2. Implement conditional tool registration framework
3. Add new type definitions

### Phase 2: Pipeline Tools
1. Implement 7 read tools
2. Implement 6 upsert tools (including retry-build)
3. Implement 1 delete tool
4. Add sub-agent hints to verbose tools

### Phase 3: Service Connection Tools
1. Implement 3 read tools
2. Implement 3 upsert tools
3. Implement 1 delete tool

### Phase 4: Variable Group Extensions
1. Implement 4 upsert tools
2. Implement 2 delete tools

### Phase 5: Agent Pool Tools
1. Implement 4 read tools
2. Implement 2 upsert tools
3. Implement 1 disable tool

### Phase 6: Environment Tools
1. Implement 3 read tools
2. Implement 3 upsert tools
3. Implement 2 delete tools

### Phase 7: Documentation & Testing
1. Update all documentation files
2. Add integration tests
3. Manual testing
4. Beta release

---

## 10. Resolved Design Decisions

1. **Retry build placement:** ✅ Moved to UPSERT tier (not DELETE) - retry is non-destructive
2. **Service connection types:** ✅ Support ALL types - use Azure DevOps API to dynamically discover available types
3. **Check types:** ✅ Support ALL check types - full implementation for maximum flexibility

## 11. Open Questions

1. **Classic releases:** Should we add a "future" flag for classic release support? (Currently out of scope)

---

## Appendix A: Complete Flag Reference

```bash
# ═══════════════════════════════════════════════════════════════════════════════
# AZURE DEVOPS CONFIGURATION - COMPLETE REFERENCE
# ═══════════════════════════════════════════════════════════════════════════════

# ─────────────────────────────────────────────────────────────────────────────
# REQUIRED: Base Configuration
# ─────────────────────────────────────────────────────────────────────────────
AZUREDEVOPS_ORGANIZATION=your-org
AZUREDEVOPS_PAT=your-pat-token
AZUREDEVOPS_PROJECTS=Project1,Project2
AZUREDEVOPS_API_VERSION=7.1  # Optional, defaults to 7.1

# ─────────────────────────────────────────────────────────────────────────────
# EXISTING: Work Item & Wiki Flags
# ─────────────────────────────────────────────────────────────────────────────
AZUREDEVOPS_ENABLE_WORK_ITEM_WRITE=false
AZUREDEVOPS_ENABLE_WORK_ITEM_DELETE=false
AZUREDEVOPS_ENABLE_WIKI_WRITE=false

# ─────────────────────────────────────────────────────────────────────────────
# NEW: DevOps Admin Tools - Tier 1 (Read-Only)
# ─────────────────────────────────────────────────────────────────────────────
# Master switch for all DevOps admin tools. When false (default), no admin
# tools are visible. When true, shows 17 read-only inspection tools.
AZUREDEVOPS_SHOW_DEVOPS_ADMIN_READONLY=false

# ─────────────────────────────────────────────────────────────────────────────
# NEW: DevOps Admin Tools - Tier 2 (Upsert)
# ─────────────────────────────────────────────────────────────────────────────
# Each flag enables create/update operations for its category.
# Requires SHOW_DEVOPS_ADMIN_READONLY=true to take effect.

AZUREDEVOPS_ENABLE_PIPELINE_UPSERT=false        # +6 tools: create, update, rename, queue, cancel, retry
AZUREDEVOPS_ENABLE_SERVICE_CONN_UPSERT=false    # +3 tools: create, update, share
AZUREDEVOPS_ENABLE_VARIABLE_GROUP_UPSERT=false  # +4 tools: create, update, set-var, link
AZUREDEVOPS_ENABLE_AGENT_POOL_UPSERT=false      # +2 tools: update-pool, enable-agent
AZUREDEVOPS_ENABLE_ENVIRONMENT_UPSERT=false     # +3 tools: create, update, add-check

# ─────────────────────────────────────────────────────────────────────────────
# NEW: DevOps Admin Tools - Tier 3 (Delete/Disable)
# ─────────────────────────────────────────────────────────────────────────────
# Each flag enables destructive operations for its category.
# Requires SHOW_DEVOPS_ADMIN_READONLY=true to take effect.
# ⚠️  USE WITH CAUTION - These operations are often irreversible.

AZUREDEVOPS_ENABLE_PIPELINE_DELETE=false        # +1 tool: delete-pipeline
AZUREDEVOPS_ENABLE_SERVICE_CONN_DELETE=false    # +1 tool: delete-connection
AZUREDEVOPS_ENABLE_VARIABLE_GROUP_DELETE=false  # +2 tools: delete-group, remove-variable
AZUREDEVOPS_ENABLE_AGENT_POOL_DISABLE=false     # +1 tool: disable-agent
AZUREDEVOPS_ENABLE_ENVIRONMENT_DELETE=false     # +2 tools: delete-environment, remove-check
```

---

## Appendix B: Example MCP Client Configuration

### Minimal (Read-Only Inspection)

```json
{
  "mcpServers": {
    "azure-devops": {
      "command": "npx",
      "args": ["-y", "@mcp-consultant-tools/azure-devops"],
      "env": {
        "AZUREDEVOPS_ORGANIZATION": "my-org",
        "AZUREDEVOPS_PAT": "xxxxx",
        "AZUREDEVOPS_PROJECTS": "MyProject",
        "AZUREDEVOPS_SHOW_DEVOPS_ADMIN_READONLY": "true"
      }
    }
  }
}
```

### Pipeline Setup Automation

```json
{
  "mcpServers": {
    "azure-devops": {
      "command": "npx",
      "args": ["-y", "@mcp-consultant-tools/azure-devops"],
      "env": {
        "AZUREDEVOPS_ORGANIZATION": "my-org",
        "AZUREDEVOPS_PAT": "xxxxx",
        "AZUREDEVOPS_PROJECTS": "MyProject",
        "AZUREDEVOPS_SHOW_DEVOPS_ADMIN_READONLY": "true",
        "AZUREDEVOPS_ENABLE_PIPELINE_UPSERT": "true",
        "AZUREDEVOPS_ENABLE_SERVICE_CONN_UPSERT": "true",
        "AZUREDEVOPS_ENABLE_VARIABLE_GROUP_UPSERT": "true"
      }
    }
  }
}
```

### Full Admin (Use Carefully)

```json
{
  "mcpServers": {
    "azure-devops": {
      "command": "npx",
      "args": ["-y", "@mcp-consultant-tools/azure-devops"],
      "env": {
        "AZUREDEVOPS_ORGANIZATION": "my-org",
        "AZUREDEVOPS_PAT": "xxxxx",
        "AZUREDEVOPS_PROJECTS": "MyProject",
        "AZUREDEVOPS_SHOW_DEVOPS_ADMIN_READONLY": "true",
        "AZUREDEVOPS_ENABLE_PIPELINE_UPSERT": "true",
        "AZUREDEVOPS_ENABLE_PIPELINE_DELETE": "true",
        "AZUREDEVOPS_ENABLE_SERVICE_CONN_UPSERT": "true",
        "AZUREDEVOPS_ENABLE_SERVICE_CONN_DELETE": "true",
        "AZUREDEVOPS_ENABLE_VARIABLE_GROUP_UPSERT": "true",
        "AZUREDEVOPS_ENABLE_VARIABLE_GROUP_DELETE": "true",
        "AZUREDEVOPS_ENABLE_AGENT_POOL_UPSERT": "true",
        "AZUREDEVOPS_ENABLE_AGENT_POOL_DISABLE": "true",
        "AZUREDEVOPS_ENABLE_ENVIRONMENT_UPSERT": "true",
        "AZUREDEVOPS_ENABLE_ENVIRONMENT_DELETE": "true"
      }
    }
  }
}
```

---

*Document created: 2026-01-03*
*Last updated: 2026-01-03*
