# Environment Checks CRUD Design

**Date:** 2026-01-04
**Status:** Approved
**Branch:** release/25.0

## Overview

Extend Azure DevOps MCP server to support full CRUD operations for environment checks (approvals, business hours, branch control, etc.).

## Requirements

1. **Read** - Get all checks configured for an environment
2. **Create** - Add new checks of any type to environments
3. **Update** - Modify existing check configurations
4. **Delete** - Remove checks from environments

## Design Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Check types | All types | Maximum flexibility for pipeline governance |
| Permission model | Inherit from environment flags | Simpler config - same flags control environments and their checks |
| Naming convention | Resource-prefixed | Groups with environment tools, clear hierarchy |

## API Endpoints

```
Base: https://dev.azure.com/{org}/{project}/_apis/pipelines/checks

GET    /configurations?resourceType=environment&resourceId={envId}  → List checks
POST   /configurations                                               → Create check
PATCH  /configurations/{checkId}                                     → Update check
DELETE /configurations/{checkId}                                     → Delete check
```

## Tool Specifications

### get-environment-checks (Tier 1 - Read)

**Permission:** `AZUREDEVOPS_SHOW_DEVOPS_ADMIN_READONLY=true`

**Parameters:**
- `project` (string, required) - Project name
- `environmentId` (number, required) - Environment ID

**Returns:** Array of all checks with normalized structure

### admin-create-environment-check (Tier 2 - Upsert)

**Permission:** `AZUREDEVOPS_ENABLE_ENVIRONMENT_UPSERT=true`

**Parameters:**
- `project` (string, required) - Project name
- `environmentId` (number, required) - Environment ID
- `checkType` (enum, required) - One of: Approval, BusinessHours, BranchControl, InvokeRESTAPI, InvokeAzureFunction, ExclusiveLock, RequiredTemplate
- `settings` (object, required) - Type-specific settings
- `timeout` (number, optional) - Minutes before timeout, default 43200 (30 days)

### admin-update-environment-check (Tier 2 - Upsert)

**Permission:** `AZUREDEVOPS_ENABLE_ENVIRONMENT_UPSERT=true`

**Parameters:**
- `project` (string, required) - Project name
- `checkId` (number, required) - Check configuration ID
- `settings` (object, optional) - Updated settings
- `timeout` (number, optional) - Updated timeout

### admin-delete-environment-check (Tier 3 - Delete)

**Permission:** `AZUREDEVOPS_ENABLE_ENVIRONMENT_DELETE=true`

**Parameters:**
- `project` (string, required) - Project name
- `checkId` (number, required) - Check configuration ID

## Check Type Settings

### Approval
```json
{
  "approvers": [{ "id": "user-guid" }],
  "minRequiredApprovers": 1,
  "instructions": "Review deployment",
  "executionOrder": "anyOrder"
}
```

### BusinessHours
```json
{
  "businessHours": {
    "startTime": "09:00",
    "endTime": "17:00",
    "timeZoneId": "UTC"
  }
}
```

### BranchControl
```json
{
  "allowedBranches": ["refs/heads/main", "refs/heads/release/*"],
  "ensureProtectionOfBranch": true
}
```

### ExclusiveLock
```json
{
  "lockBehavior": "sequential"
}
```

## Implementation Notes

- Service methods validate project membership before API calls
- Permission flags checked at service layer with clear error messages
- Check type validation at tool registration via Zod enum
- Settings passed as-is to API (Azure DevOps validates internally)
