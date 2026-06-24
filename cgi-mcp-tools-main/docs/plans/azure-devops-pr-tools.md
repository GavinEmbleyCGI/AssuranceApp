# Implementation Plan: Azure DevOps Package Split + PR Tools

## Problem

`AzureDevOpsService.ts` is over 25k tokens and growing. Adding PR tools would make it worse. The current package mixes two distinct use cases:
- **Developer/Consultant work**: wikis, work items, PRs
- **Admin work**: pipelines, service connections, variable groups, agent pools, environments

These serve completely different roles and shouldn't be bundled together.

---

## Solution: Split into Two MCP Servers

### Package 1: `azure-devops` (Developer/Consultant)

**Target users**: Developers, consultants, business analysts

**Tools (~20)**:
| Category | Tools |
|----------|-------|
| Wiki (6) | get-wikis, search-wiki-pages, get-wiki-page, create-wiki-page, update-wiki-page, str-replace-wiki-page |
| Work Items (7) | get-work-item, query-work-items, get-work-item-comments, add-work-item-comment, update-work-item, create-work-item, delete-work-item |
| Pull Requests (7) | list-repositories, list-pull-requests, get-pull-request, get-pull-request-threads, get-pull-request-commits, get-pull-request-changes, add-pull-request-thread |

**Feature flags**:
- `AZUREDEVOPS_ENABLE_WORK_ITEM_WRITE`
- `AZUREDEVOPS_ENABLE_WORK_ITEM_DELETE`
- `AZUREDEVOPS_ENABLE_WIKI_WRITE`
- `AZUREDEVOPS_ENABLE_PR_WRITE` (new)

### Package 2: `azure-devops-admin` (Admin/DevOps)

**Target users**: DevOps engineers, platform admins

**Tools (~40)**:
| Category | Read Tools | Write Tools |
|----------|------------|-------------|
| Pipelines | list-pipelines, get-pipeline-definition, get-pipeline-yaml, list-pipeline-runs, get-build-status, get-build-timeline, get-build-logs | create-pipeline, update-pipeline, rename-pipeline, queue-build, cancel-build, retry-build, delete-pipeline |
| Service Connections | list-service-connections, get-service-connection, get-service-connection-types | create-service-connection, update-service-connection, share-service-connection, delete-service-connection |
| Variable Groups | list-variable-groups, get-variable-group | create-variable-group, update-variable-group, set-variable, remove-variable, delete-variable-group |
| Agent Pools | list-agent-pools, get-agent-pool, list-agents, get-agent | update-agent-pool, enable-agent, disable-agent |
| Environments | list-environments, get-environment, get-environment-deployments, get-environment-checks | create-environment, update-environment, create-environment-check, update-environment-check, delete-environment, delete-environment-check |

**Note**: Remove `admin-` prefix from tool names since entire package is admin-focused.

---

## New Package Structure

```
packages/
├── azure-devops/                    # Renamed from existing (consultant/dev)
│   ├── src/
│   │   ├── index.ts                 # Tool registration
│   │   └── AzureDevOpsService.ts    # Wiki, Work Items, PR methods only
│   ├── CLAUDE.md
│   └── package.json                 # @anthropic/mcp-azure-devops
│
├── azure-devops-admin/              # NEW package
│   ├── src/
│   │   ├── index.ts                 # Tool registration
│   │   └── AzureDevOpsAdminService.ts  # Pipelines, SCs, VGs, Pools, Envs
│   ├── CLAUDE.md
│   └── package.json                 # @anthropic/mcp-azure-devops-admin
│
├── core/                            # Shared utilities (existing)
│   └── src/
│       └── azure-devops-base.ts     # NEW: Shared auth, makeRequest, config
```

---

## Shared Core Module

Extract common functionality to `packages/core/src/azure-devops-base.ts`:

```typescript
// Shared between both packages
export interface AzureDevOpsBaseConfig {
  organization: string;
  pat: string;
  projects: string[];
  apiVersion?: string;
}

export class AzureDevOpsBase {
  protected config: AzureDevOpsBaseConfig;
  protected apiVersion: string;

  constructor(config: AzureDevOpsBaseConfig) { ... }

  protected validateProject(project: string): void { ... }
  protected async makeRequest<T>(...): Promise<T> { ... }
  protected truncate(str: string, maxLen: number): string { ... }
  // Other shared utilities
}
```

Both service classes extend this base:
- `AzureDevOpsService extends AzureDevOpsBase`
- `AzureDevOpsAdminService extends AzureDevOpsBase`

---

## Implementation Steps

### Phase 1: Create Shared Base (in core package)

1. Create `packages/core/src/azure-devops-base.ts`
2. Extract: `AzureDevOpsBaseConfig`, `makeRequest()`, `validateProject()`, `truncate()`, `escapeRegExp()`, etc.
3. Export from `packages/core/src/index.ts`

### Phase 2: Refactor Existing Package → Developer Tools

1. Update `packages/azure-devops/src/AzureDevOpsService.ts`:
   - Import base class from core
   - Remove all pipeline/SC/VG/pool/environment code
   - Keep: Wiki, Work Items
   - Add: PR types and methods
2. Update `packages/azure-devops/src/index.ts`:
   - Remove all `admin-*` tool registrations
   - Remove DevOps admin feature flags
   - Add PR tool registrations
3. Update `package.json` - keep same package name for continuity

### Phase 3: Create Admin Package

1. Create `packages/azure-devops-admin/` directory structure
2. Create `AzureDevOpsAdminService.ts`:
   - Import base class from core
   - Move all pipeline/SC/VG/pool/environment code here
3. Create `index.ts` with tool registrations
4. Create `package.json`, `CLAUDE.md`, `tsconfig.json`
5. Remove `admin-` prefix from tool names

### Phase 4: Update Meta Package

1. Update `packages/meta/package.json` to include both packages
2. Update `packages/meta/src/index.ts` to register both

### Phase 5: Documentation

1. Update `README.md` with new package structure
2. Update `docs/technical/AZURE_DEVOPS_TECHNICAL.md`
3. Create `docs/technical/AZURE_DEVOPS_ADMIN_TECHNICAL.md`
4. Update `.env.example`

---

## Environment Variables

### azure-devops (Developer)
```bash
AZUREDEVOPS_ORGANIZATION=your-org
AZUREDEVOPS_PAT=your-pat
AZUREDEVOPS_PROJECTS=Project1,Project2

AZUREDEVOPS_ENABLE_WORK_ITEM_WRITE=false
AZUREDEVOPS_ENABLE_WORK_ITEM_DELETE=false
AZUREDEVOPS_ENABLE_WIKI_WRITE=false
AZUREDEVOPS_ENABLE_PR_WRITE=false
AZUREDEVOPS_COMMENT_FORMAT=markdown
```

### azure-devops-admin (Admin)
```bash
AZUREDEVOPS_ORGANIZATION=your-org
AZUREDEVOPS_PAT=your-pat
AZUREDEVOPS_PROJECTS=Project1,Project2

# Three-tier model (same as before)
AZUREDEVOPS_ENABLE_PIPELINE_UPSERT=false
AZUREDEVOPS_ENABLE_PIPELINE_DELETE=false
# ... etc for SCs, VGs, pools, environments
```

---

## File Size Estimates

| File | Before | After |
|------|--------|-------|
| `azure-devops/AzureDevOpsService.ts` | ~25k tokens | ~10k tokens |
| `azure-devops-admin/AzureDevOpsAdminService.ts` | N/A | ~12k tokens |
| `core/azure-devops-base.ts` | N/A | ~3k tokens |

---

## PR Tools (New in azure-devops package)

### Types
```typescript
Repository, PullRequest, PullRequestReviewer,
PullRequestThread, PullRequestComment,
PullRequestIteration, PullRequestChange
```

### Methods
- `listRepositories(project)`
- `listPullRequests(project, repoId, status, top)`
- `getPullRequest(project, repoId, prId)`
- `getPullRequestThreads(project, repoId, prId)`
- `getPullRequestCommits(project, repoId, prId)`
- `getPullRequestChanges(project, repoId, prId, iterationId?)`
- `addPullRequestThread(project, repoId, prId, content, filePath?, lineNumber?, status?)`

### Vote Mapping
| Vote | Label |
|------|-------|
| -10 | Rejected |
| -5 | Waiting for author |
| 0 | No response |
| 5 | Approved with suggestions |
| 10 | Approved |

---

## Verification

1. **Build all packages**: `npm run build`
2. **Test azure-devops**:
   - `get-work-item` - verify existing functionality
   - `list-repositories` - test new PR tools
   - `get-pull-request` for PR 16032
3. **Test azure-devops-admin**:
   - `list-pipelines` - verify admin functionality moved correctly
   - `list-variable-groups`
4. **Test meta package**: Verify both are registered

---

## Migration Notes

- No backwards compatibility needed per user request
- Users will need to update their MCP config to use correct package
- Admin users: switch to `azure-devops-admin`
- Developer users: continue using `azure-devops` (fewer tools now)
