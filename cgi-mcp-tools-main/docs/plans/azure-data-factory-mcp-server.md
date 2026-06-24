# Plan: Azure Data Factory MCP Server

## Overview

Build an MCP server for Azure Data Factory (ADF) enabling agents to trigger pipeline runs, monitor execution, and retrieve detailed error information when activities fail.

---

## Important: Debug Mode Limitation

**The ADF REST API does NOT support true "debug mode" runs.**

| Feature | ADF Studio UI | REST API |
|---------|---------------|----------|
| Debug runs (unpublished pipelines) | Yes | **No** |
| Data Flow debug sessions | Yes | **No** |
| Trigger published pipelines | Yes | **Yes** |
| Monitor runs & get errors | Yes | **Yes** |
| Recovery/rerun from failure | Yes | **Yes** |

**What "Debug" means in ADF:**
- **UI Debug**: Runs the *unpublished/draft* version of a pipeline with enhanced logging. Identified by `TriggerName = "Sandbox"`.
- **REST API Run**: Always runs the *published* version. Equivalent to a triggered run.

**Workaround**: We can provide full pipeline execution and monitoring capabilities. The agent can:
1. Trigger pipeline runs with parameters
2. Monitor execution status in real-time
3. Get detailed error messages when activities fail
4. Rerun pipelines from the point of failure

This covers the user's actual need: **understanding why pipelines fail**.

---

## Use Cases

### Primary Use Cases
1. **Trigger pipeline execution** - Run ETL/ELT pipelines with parameters
2. **Monitor pipeline runs** - Check status, duration, completion
3. **Debug failures** - Get detailed error messages from failed activities
4. **Rerun from failure** - Continue pipelines from where they failed
5. **Explore ADF resources** - List pipelines, datasets, linked services

### Secondary Use Cases
6. **Trigger management** - Start/stop scheduled triggers
7. **Monitor trigger runs** - See when triggers fired and their outcomes
8. **Integration runtime status** - Check if SSIS/self-hosted IR is running

---

## Tool Design

### Phase 1: Core Pipeline Operations (MVP)

| Tool | Description | Read/Write |
|------|-------------|------------|
| `list-pipelines` | List all pipelines in a data factory | Read |
| `get-pipeline` | Get pipeline definition (activities, parameters) | Read |
| `run-pipeline` | Trigger a pipeline run with parameters | Write |
| `get-pipeline-run` | Get run status, duration, error message | Read |
| `get-activity-runs` | Get activity-level details and errors | Read |
| `cancel-pipeline-run` | Cancel a running pipeline | Write |

### Phase 2: Advanced Pipeline Operations

| Tool | Description | Read/Write |
|------|-------------|------------|
| `query-pipeline-runs` | Query runs with filters (date range, status) | Read |
| `rerun-pipeline` | Rerun from failed activity (recovery mode) | Write |
| `get-pipeline-run-logs` | Get detailed execution logs | Read |

### Phase 3: Resource Discovery

| Tool | Description | Read/Write |
|------|-------------|------------|
| `list-datasets` | List all datasets | Read |
| `get-dataset` | Get dataset definition and schema | Read |
| `list-linked-services` | List all linked services (sanitized) | Read |
| `list-data-flows` | List all data flows | Read |
| `get-data-flow` | Get data flow definition | Read |

### Phase 4: Trigger Management

| Tool | Description | Read/Write |
|------|-------------|------------|
| `list-triggers` | List all triggers with status | Read |
| `get-trigger` | Get trigger definition | Read |
| `start-trigger` | Activate a trigger | Write |
| `stop-trigger` | Deactivate a trigger | Write |
| `query-trigger-runs` | Query trigger execution history | Read |

### Phase 5: Integration Runtime

| Tool | Description | Read/Write |
|------|-------------|------------|
| `list-integration-runtimes` | List all IRs | Read |
| `get-integration-runtime-status` | Get detailed IR status | Read |
| `start-integration-runtime` | Start managed IR | Write |
| `stop-integration-runtime` | Stop managed IR | Write |

---

## Tool Specifications

### `run-pipeline`

**Purpose**: Trigger a pipeline run with optional parameters

```typescript
{
  name: "run-pipeline",
  description: "Trigger an Azure Data Factory pipeline run. Returns a runId for monitoring.",
  inputSchema: {
    type: "object",
    properties: {
      factoryId: {
        type: "string",
        description: "Factory ID (omit to use default)"
      },
      pipelineName: {
        type: "string",
        description: "Name of the pipeline to run"
      },
      parameters: {
        type: "object",
        description: "Pipeline parameters as key-value pairs"
      },
      // Recovery mode options
      referencePipelineRunId: {
        type: "string",
        description: "Previous run ID for recovery mode"
      },
      startFromFailure: {
        type: "boolean",
        description: "In recovery mode, start from failed activities"
      },
      startActivityName: {
        type: "string",
        description: "In recovery mode, start from this specific activity"
      }
    },
    required: ["pipelineName"]
  }
}
```

**Response**:
```json
{
  "runId": "2f7fdb90-5df1-4b8e-ac2f-064cfa58202b",
  "message": "Pipeline 'SmartConnector_DataCopy_Pipeline' triggered successfully",
  "monitorUrl": "https://adf.azure.com/..."
}
```

### `get-pipeline-run`

**Purpose**: Get the status and details of a pipeline run

```typescript
{
  name: "get-pipeline-run",
  description: "Get the status and details of a pipeline run including error messages if failed",
  inputSchema: {
    type: "object",
    properties: {
      factoryId: { type: "string" },
      runId: { type: "string", description: "The pipeline run ID" }
    },
    required: ["runId"]
  }
}
```

**Response**:
```json
{
  "runId": "2f7fdb90-5df1-4b8e-ac2f-064cfa58202b",
  "pipelineName": "SmartConnector_DataCopy_Pipeline",
  "status": "Failed",
  "runStart": "2024-01-16T10:30:00Z",
  "runEnd": "2024-01-16T10:35:22Z",
  "durationInMs": 322000,
  "message": "Activity 'Copy_account' failed: The specified blob does not exist.",
  "parameters": {
    "isIncrementalLoad": false
  },
  "invokedBy": {
    "name": "Manual",
    "invokedByType": "Manual"
  }
}
```

### `get-activity-runs` (Critical for Error Details)

**Purpose**: Get detailed activity-level information including error messages

```typescript
{
  name: "get-activity-runs",
  description: "Get activity-level details for a pipeline run. Essential for debugging - shows which activity failed and why.",
  inputSchema: {
    type: "object",
    properties: {
      factoryId: { type: "string" },
      runId: { type: "string", description: "The pipeline run ID" },
      status: {
        type: "string",
        enum: ["Succeeded", "Failed", "InProgress", "Cancelled"],
        description: "Filter by activity status"
      },
      activityName: {
        type: "string",
        description: "Filter by specific activity name"
      }
    },
    required: ["runId"]
  }
}
```

**Response** (showing a failed activity):
```json
{
  "activities": [
    {
      "activityRunId": "abc123",
      "activityName": "Copy_account",
      "activityType": "Copy",
      "status": "Failed",
      "activityRunStart": "2024-01-16T10:32:00Z",
      "activityRunEnd": "2024-01-16T10:35:22Z",
      "durationInMs": 202000,
      "error": {
        "errorCode": "2200",
        "message": "The specified blob does not exist. Container: 'source-data', Blob: 'accounts.csv'",
        "failureType": "UserError",
        "target": "Copy_account"
      },
      "input": {
        "source": { "type": "BlobSource" },
        "sink": { "type": "SqlSink" }
      },
      "output": null
    },
    {
      "activityRunId": "def456",
      "activityName": "DisableChangeTracking_1",
      "activityType": "Lookup",
      "status": "Succeeded",
      "durationInMs": 1500
    }
  ],
  "summary": {
    "total": 12,
    "succeeded": 5,
    "failed": 1,
    "inProgress": 0,
    "cancelled": 6
  }
}
```

### `rerun-pipeline`

**Purpose**: Rerun a pipeline from where it failed

```typescript
{
  name: "rerun-pipeline",
  description: "Rerun a failed pipeline from the point of failure. Uses ADF recovery mode.",
  inputSchema: {
    type: "object",
    properties: {
      factoryId: { type: "string" },
      failedRunId: {
        type: "string",
        description: "The run ID of the failed pipeline"
      },
      startFromFailure: {
        type: "boolean",
        default: true,
        description: "Start from failed activities (default: true)"
      },
      startActivityName: {
        type: "string",
        description: "Optionally specify exact activity to start from"
      }
    },
    required: ["failedRunId"]
  }
}
```

---

## Error Information Architecture

### Error Data Available via API

```
Pipeline Run Level:
├── status: "Failed"
├── message: "High-level error summary"
└── runEnd: timestamp

Activity Run Level (via get-activity-runs):
├── activityName: "Copy_account"
├── status: "Failed"
├── error:
│   ├── errorCode: "2200"
│   ├── message: "Detailed error with context"
│   ├── failureType: "UserError" | "SystemError" | "BadRequest"
│   └── target: "Activity that failed"
├── input: { activity input parameters }
└── output: { activity output - null if failed }
```

### Common Error Codes

| Error Code | Category | Description |
|------------|----------|-------------|
| 2000-2099 | Copy Activity | Source/sink errors |
| 2100-2199 | Mapping Data Flow | Transformation errors |
| 2200-2299 | Storage | Blob/file not found, access denied |
| 2300-2399 | Database | Connection, query errors |
| 2400-2499 | Authentication | Token, credential errors |

### Formatted Error Output

The `get-activity-runs` tool will format errors clearly:

```markdown
## Pipeline Run Failed

**Pipeline**: SmartConnector_DataCopy_Pipeline
**Run ID**: 2f7fdb90-5df1-4b8e-ac2f-064cfa58202b
**Duration**: 5m 22s

### Failed Activity: Copy_account

| Field | Value |
|-------|-------|
| Error Code | 2200 |
| Failure Type | UserError |
| Message | The specified blob does not exist |
| Details | Container: 'source-data', Blob: 'accounts.csv' |

### Activity Timeline

| Activity | Status | Duration |
|----------|--------|----------|
| DisableChangeTracking_1 | Succeeded | 1.5s |
| DisableChangeTracking_2 | Succeeded | 1.2s |
| GetLastVersionNumber | Succeeded | 2.1s |
| **Copy_account** | **Failed** | 3m 22s |
| Copy_contact | Cancelled | - |
| Copy_si_country | Cancelled | - |
```

---

## Authentication

### Azure AD Service Principal (Recommended)

```bash
# Required
AZURE_DATA_FACTORY_SUBSCRIPTION_ID=your-subscription-id
AZURE_DATA_FACTORY_RESOURCE_GROUP=your-resource-group
AZURE_DATA_FACTORY_NAME=your-factory-name

# Azure AD credentials (same pattern as other Azure packages)
AZURE_TENANT_ID=your-tenant-id
AZURE_CLIENT_ID=your-client-id
AZURE_CLIENT_SECRET=your-client-secret
```

### Multi-Factory Configuration (Optional)

```bash
AZURE_DATA_FACTORIES='[
  {
    "id": "dev-adf",
    "name": "Development ADF",
    "subscriptionId": "sub-1",
    "resourceGroup": "rg-dev",
    "factoryName": "adf-dev-sc-uks-01",
    "active": true
  },
  {
    "id": "prod-adf",
    "name": "Production ADF",
    "subscriptionId": "sub-2",
    "resourceGroup": "rg-prod",
    "factoryName": "adf-prod-sc-uks-01",
    "active": true
  }
]'
```

### Required Azure RBAC Roles

| Role | Scope | Operations |
|------|-------|------------|
| **Data Factory Contributor** | Factory | Full read/write access |
| **Data Factory Reader** | Factory | Read-only access |
| **Custom Role** | Factory | Fine-grained permissions |

Minimum permissions for this MCP server:
- `Microsoft.DataFactory/factories/pipelines/read`
- `Microsoft.DataFactory/factories/pipelines/createRun/action`
- `Microsoft.DataFactory/factories/pipelineruns/read`
- `Microsoft.DataFactory/factories/pipelineruns/activityruns/read`
- `Microsoft.DataFactory/factories/pipelineruns/cancel/action`
- `Microsoft.DataFactory/factories/datasets/read`
- `Microsoft.DataFactory/factories/linkedservices/read`
- `Microsoft.DataFactory/factories/triggers/read`
- `Microsoft.DataFactory/factories/triggers/start/action`
- `Microsoft.DataFactory/factories/triggers/stop/action`
- `Microsoft.DataFactory/factories/integrationruntimes/read`

---

## Package Structure

```
packages/azure-data-factory/
├── package.json
├── tsconfig.json
├── CLAUDE.md
├── src/
│   ├── index.ts                    # MCP server entry point
│   ├── AdfService.ts               # Main service class (~400 lines)
│   ├── tools/
│   │   ├── index.ts                # Tool registration
│   │   ├── pipelines.ts            # list-pipelines, get-pipeline
│   │   ├── runs.ts                 # run-pipeline, get-pipeline-run, get-activity-runs
│   │   ├── datasets.ts             # list-datasets, get-dataset
│   │   ├── triggers.ts             # trigger operations
│   │   └── integration-runtimes.ts # IR operations
│   ├── utils/
│   │   ├── formatters.ts           # Output formatting
│   │   └── error-parser.ts         # Parse ADF error structures
│   └── types.ts                    # TypeScript interfaces
└── docs/
    └── SETUP.md                    # Setup guide
```

**Estimated lines**: ~1,200 (well under limits)

---

## API Reference

### Base URL
```
https://management.azure.com/subscriptions/{subscriptionId}/resourceGroups/{resourceGroupName}/providers/Microsoft.DataFactory/factories/{factoryName}
```

### Key Endpoints

| Operation | Method | Endpoint |
|-----------|--------|----------|
| List Pipelines | GET | `/pipelines?api-version=2018-06-01` |
| Get Pipeline | GET | `/pipelines/{pipelineName}?api-version=2018-06-01` |
| Create Run | POST | `/pipelines/{pipelineName}/createRun?api-version=2018-06-01` |
| Get Pipeline Run | GET | `/pipelineruns/{runId}?api-version=2018-06-01` |
| Query Activity Runs | POST | `/pipelineruns/{runId}/queryActivityruns?api-version=2018-06-01` |
| Cancel Run | POST | `/pipelineruns/{runId}/cancel?api-version=2018-06-01` |
| List Datasets | GET | `/datasets?api-version=2018-06-01` |
| List Linked Services | GET | `/linkedservices?api-version=2018-06-01` |
| List Triggers | GET | `/triggers?api-version=2018-06-01` |
| Start Trigger | POST | `/triggers/{triggerName}/start?api-version=2018-06-01` |
| Stop Trigger | POST | `/triggers/{triggerName}/stop?api-version=2018-06-01` |
| List Integration Runtimes | GET | `/integrationRuntimes?api-version=2018-06-01` |
| Get IR Status | POST | `/integrationRuntimes/{irName}/getStatus?api-version=2018-06-01` |

### Create Run with Recovery Mode

```http
POST /pipelines/{pipelineName}/createRun?api-version=2018-06-01
    &referencePipelineRunId={previousRunId}
    &isRecovery=true
    &startFromFailure=true
```

---

## Implementation Phases

### Phase 1: Core MVP (Priority: High)

**Goal**: Enable pipeline execution and error debugging

1. Create package structure
2. Implement `AdfService` with Azure Management API authentication
3. Implement core tools:
   - `list-pipelines`
   - `get-pipeline`
   - `run-pipeline`
   - `get-pipeline-run`
   - `get-activity-runs` (critical for errors)
   - `cancel-pipeline-run`
4. Add error formatting for clear output
5. Write CLAUDE.md and basic docs

**Deliverable**: Agent can run pipelines and understand failures

### Phase 2: Advanced Pipeline Operations

1. `query-pipeline-runs` - Search runs by date/status
2. `rerun-pipeline` - Recovery mode reruns
3. Enhanced error parsing with suggestions

### Phase 3: Resource Discovery

1. `list-datasets`, `get-dataset`
2. `list-linked-services` (sanitized credentials)
3. `list-data-flows`, `get-data-flow`

### Phase 4: Trigger Management

1. `list-triggers`, `get-trigger`
2. `start-trigger`, `stop-trigger`
3. `query-trigger-runs`

### Phase 5: Integration Runtime

1. `list-integration-runtimes`
2. `get-integration-runtime-status`
3. `start-integration-runtime`, `stop-integration-runtime`

---

## Security Considerations

### Write Protection

```bash
# Default: read-only mode
AZURE_DATA_FACTORY_ENABLE_WRITE=false

# Enable pipeline execution
AZURE_DATA_FACTORY_ENABLE_WRITE=true

# Enable trigger control (separate flag)
AZURE_DATA_FACTORY_ENABLE_TRIGGER_CONTROL=false
```

### Credential Sanitization

Linked services contain connection strings. The `list-linked-services` tool will:
- Return type, name, and description
- **Never** expose connection strings, passwords, or keys
- Show "connectionString": "[REDACTED]" for sensitive fields

### Rate Limiting

Azure Management API has rate limits. Implement:
- Exponential backoff on 429 responses
- Request queuing for burst operations
- Configurable polling intervals

---

## Dependencies

```json
{
  "dependencies": {
    "@azure/identity": "^4.0.0",
    "@azure/arm-datafactory": "^14.0.0",
    "@modelcontextprotocol/sdk": "^1.0.0",
    "@mcp-consultant-tools/core": "workspace:*",
    "zod": "^3.22.0"
  }
}
```

**Note**: Consider using `@azure/arm-datafactory` SDK vs raw REST API. The SDK provides:
- Type safety
- Automatic pagination
- Built-in retry logic
- Cleaner code

---

## Example Agent Workflows

### Workflow 1: Run Pipeline and Monitor

```
Agent: "Run the SmartConnector_DataCopy_Pipeline with isIncrementalLoad=false"

1. run-pipeline(pipelineName: "SmartConnector_DataCopy_Pipeline", parameters: {isIncrementalLoad: false})
   → Returns runId: "abc123"

2. get-pipeline-run(runId: "abc123")
   → Returns status: "InProgress"

3. [Wait/poll]

4. get-pipeline-run(runId: "abc123")
   → Returns status: "Failed", message: "Activity failed"

5. get-activity-runs(runId: "abc123", status: "Failed")
   → Returns detailed error: Copy_account failed, blob not found
```

### Workflow 2: Diagnose and Rerun

```
Agent: "The pipeline failed, fix and rerun from failure"

1. get-activity-runs(runId: "abc123")
   → Shows Copy_account failed due to missing file

2. Agent: "The source file was missing. Let me rerun from the failed activity."

3. rerun-pipeline(failedRunId: "abc123", startFromFailure: true)
   → Returns new runId: "def456"

4. get-pipeline-run(runId: "def456")
   → Returns status: "Succeeded"
```

### Workflow 3: Explore Factory Resources

```
Agent: "What pipelines are in this factory?"

1. list-pipelines()
   → Returns list of pipelines with descriptions

2. get-pipeline(pipelineName: "SmartConnector_DataCopy_Pipeline")
   → Returns activities, parameters, variables
```

---

## Success Criteria

1. Agent can trigger pipeline runs with parameters
2. Agent can monitor run status and duration
3. Agent can get **detailed error messages** when activities fail
4. Agent can rerun pipelines from failure point
5. Agent can explore factory resources (pipelines, datasets, triggers)
6. All credentials and secrets are properly sanitized
7. Write operations require explicit opt-in
8. < 1,500 lines of code total

---

## Risk Assessment

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| Debug mode expectation | High | Medium | Clear docs explaining limitation |
| Rate limiting | Medium | Low | Exponential backoff |
| Credential exposure | Low | High | Sanitization in all linked service responses |
| Long-running pipelines | Medium | Low | Async monitoring, timeout handling |
| Azure SDK breaking changes | Low | Medium | Pin SDK versions |

---

## References

- [Azure Data Factory REST API](https://learn.microsoft.com/en-us/rest/api/datafactory/)
- [Pipeline Runs API](https://learn.microsoft.com/en-us/rest/api/datafactory/pipeline-runs)
- [Activity Runs API](https://learn.microsoft.com/en-us/rest/api/datafactory/activity-runs/query-by-pipeline-run)
- [Pipelines - Create Run](https://learn.microsoft.com/en-us/rest/api/datafactory/pipelines/create-run)
- [Debug Mode Documentation](https://learn.microsoft.com/en-us/azure/data-factory/iterative-development-debugging)
- [Error Handling in Pipelines](https://learn.microsoft.com/en-us/azure/data-factory/tutorial-pipeline-failure-error-handling)

---

## Next Steps

1. **Review and approve** this plan
2. **Azure setup** - Create service principal with required permissions
3. **Phase 1 implementation** - Core pipeline tools
4. **Testing** - Test against real ADF instance
5. **Integration** - Add to meta package
