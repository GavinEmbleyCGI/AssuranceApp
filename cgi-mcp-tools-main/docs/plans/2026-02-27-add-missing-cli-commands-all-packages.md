# Add Missing CLI Commands Across All Packages

**Date:** 2026-02-27
**Branch:** release/28.0
**Status:** Planning

## Overview

A comprehensive audit of all 17 MCP packages revealed that **124 out of 412 MCP tools (30%) are missing corresponding CLI commands**. The CLI is meant to be a first-class citizen with 1:1 parity to MCP tools per CLAUDE.md policy.

11 packages have full coverage (100%). 6 packages have gaps ranging from 23% to 90% missing.

## Summary of Gaps

| Package | Total Tools | CLI Covered | Missing | Gap |
|---------|-------------|-------------|---------|-----|
| `powerplatform-customization` | 70 | 7 | **63** | 90% |
| `github-enterprise` | 37 | 15 | **22** | 59% |
| `azure-management` | 26 | 10 | **16** | 62% |
| `azure-data-factory` | 23 | 9 | **14** | 61% |
| `sharepoint` | 22 | 16 | **6** | 27% |
| `log-analytics` | 13 | 10 | **3** | 23% |
| **TOTAL** | | | **124** | |

## Packages with Full Coverage (No Action Needed)

- powerplatform (46/46)
- powerplatform-data (12/12)
- azure-devops (54/54)
- azure-devops-admin (was being addressed by another agent at audit time)
- figma (4/4)
- application-insights (10/10)
- azure-sql (12/12)
- service-bus (8/8)
- azure-b2c (11/11)
- azure-storage (47/47)
- rest-api (6/6)
- teams (7/7)

---

## Package 1: powerplatform-customization (63 missing)

**Existing CLI:** Only `entity-commands.ts` (4 commands) and `attribute-commands.ts` (3 commands) exist.

### New CLI command files needed:

#### 1a. `cli/commands/app-commands.ts` (3 commands)
| MCP Tool | CLI Command | Notes |
|----------|------------|-------|
| `add-entities-to-app` | `app add-entities` | Takes appId and entity names |
| `validate-app` | `app validate` | Takes appId |
| `publish-app` | `app publish` | Takes appId |

#### 1b. `cli/commands/integration-commands.ts` (3 commands)
| MCP Tool | CLI Command | Notes |
|----------|------------|-------|
| `create-service-endpoint` | `integration create-endpoint` | Complex JSON params |
| `update-service-endpoint` | `integration update-endpoint` | Complex JSON params |
| `delete-service-endpoint` | `integration delete-endpoint` | Takes endpointId |

#### 1c. `cli/commands/webhook-commands.ts` (1 command)
| MCP Tool | CLI Command | Notes |
|----------|------------|-------|
| `register-webhook` | `webhook register` | Complex JSON params |

#### 1d. `cli/commands/optionset-commands.ts` (6 commands)
| MCP Tool | CLI Command | Notes |
|----------|------------|-------|
| `create-global-os-attr` | `optionset create-global` | |
| `update-global-optionset` | `optionset update-global` | |
| `add-optionset-value` | `optionset add-value` | |
| `update-optionset-value` | `optionset update-value` | |
| `delete-optionset-value` | `optionset delete-value` | |
| `reorder-optionset-values` | `optionset reorder` | |

#### 1e. `cli/commands/flow-commands.ts` (11 commands)
| MCP Tool | CLI Command | Notes |
|----------|------------|-------|
| `create-flow` | `flow create` | |
| `delete-flow` | `flow delete` | |
| `clone-flow` | `flow clone` | |
| `activate-flow` | `flow activate` | |
| `deactivate-flow` | `flow deactivate` | |
| `create-flow-from-def` | `flow create-from-def` | Complex JSON definition |
| `get-flow-def-template` | `flow get-template` | |
| `update-flow-definition` | `flow update-def` | Complex JSON definition |
| `get-flow-runs` | `flow runs` | |
| `cancel-flow-run` | `flow cancel-run` | |
| `resubmit-flow-run` | `flow resubmit-run` | |

#### 1f. `cli/commands/form-commands.ts` (5 commands)
| MCP Tool | CLI Command | Notes |
|----------|------------|-------|
| `create-form` | `form create` | Complex JSON params |
| `update-form` | `form update` | Complex JSON params |
| `delete-form` | `form delete` | |
| `activate-form` | `form activate` | |
| `deactivate-form` | `form deactivate` | |

#### 1g. `cli/commands/view-commands.ts` (4 commands)
| MCP Tool | CLI Command | Notes |
|----------|------------|-------|
| `create-view` | `view create` | Complex FetchXML + LayoutXML |
| `update-view` | `view update` | Complex FetchXML + LayoutXML |
| `delete-view` | `view delete` | |
| `set-default-view` | `view set-default` | |

#### 1h. `cli/commands/plugin-commands.ts` (8 commands)
| MCP Tool | CLI Command | Notes |
|----------|------------|-------|
| `create-plugin-assembly` | `plugin create-assembly` | Base64 file content |
| `update-plugin-assembly` | `plugin update-assembly` | Base64 file content |
| `register-plugin-step` | `plugin register-step` | Complex JSON |
| `register-plugin-image` | `plugin register-image` | Complex JSON |
| `deploy-plugin-complete` | `plugin deploy` | Complex multi-step |
| `get-plugin-deploy-status` | `plugin deploy-status` | |
| `get-plugin-packages` | `plugin packages` | |
| `deploy-plugin-pkg` | `plugin deploy-pkg` | Complex JSON |

#### 1i. `cli/commands/relationship-commands.ts` (4 commands)
| MCP Tool | CLI Command | Notes |
|----------|------------|-------|
| `create-o2m-rel` | `relationship create-o2m` | Complex JSON |
| `create-m2m-rel` | `relationship create-m2m` | Complex JSON |
| `delete-relationship` | `relationship delete` | |
| `update-relationship` | `relationship update` | Complex JSON |

#### 1j. `cli/commands/solution-commands.ts` (8 commands)
| MCP Tool | CLI Command | Notes |
|----------|------------|-------|
| `create-publisher` | `solution create-publisher` | |
| `create-solution` | `solution create` | |
| `get-solution-components` | `solution components` | |
| `add-solution-component` | `solution add-component` | |
| `remove-solution-component` | `solution remove-component` | |
| `export-solution` | `solution export` | Binary download |
| `import-solution` | `solution import` | Binary upload |
| `publish-customizations` | `solution publish-all` | |

#### 1k. `cli/commands/webresource-commands.ts` (3 commands)
| MCP Tool | CLI Command | Notes |
|----------|------------|-------|
| `create-web-resource` | `webresource create` | Base64 content |
| `update-web-resource` | `webresource update` | Base64 content |
| `delete-web-resource` | `webresource delete` | |

#### 1l. `cli/commands/workflow-commands.ts` (7 commands)
| MCP Tool | CLI Command | Notes |
|----------|------------|-------|
| `publish-entity` | `workflow publish-entity` | |
| `update-workflow-desc` | `workflow update-desc` | |
| `update-flow-description` | `workflow update-flow-desc` | |
| `document-automation` | `workflow document` | |
| `deactivate-workflow` | `workflow deactivate` | |
| `activate-workflow` | `workflow activate` | |
| `document-workflow-safe` | `workflow document-safe` | |

#### Also update:
- `cli/commands/index.ts` - Register all new command files in `registerAllCommands()`
- `context-factory.ts` - Ensure all services are exposed (check parity with `index.ts`)

---

## Package 2: github-enterprise (22 missing)

**Existing CLI:** `repo-commands.ts`, `file-commands.ts`, `branch-commands.ts` exist. Missing `commit-commands.ts` and `pr-commands.ts`.

### New CLI command files needed:

#### 2a. `cli/commands/commit-commands.ts` (4 commands)
| MCP Tool | CLI Command | Notes |
|----------|------------|-------|
| `ghe-get-commits` | `commit list` | owner, repo, optional sha/path/since/until/top |
| `ghe-get-commit-details` | `commit get` | owner, repo, sha |
| `ghe-search-commits` | `commit search` | owner, repo, query, optional branch/since/until |
| `ghe-get-commit-diff` | `commit diff` | owner, repo, sha |

#### 2b. `cli/commands/pr-commands.ts` (18 commands)
| MCP Tool | CLI Command | Notes |
|----------|------------|-------|
| `ghe-list-pull-requests` | `pr list` | owner, repo, optional state/base/head/sort |
| `ghe-get-pull-request` | `pr get` | owner, repo, pullNumber |
| `ghe-get-pr-files` | `pr files` | owner, repo, pullNumber |
| `ghe-list-pr-reviews` | `pr reviews` | owner, repo, pullNumber |
| `ghe-list-pr-comments` | `pr comments` | owner, repo, pullNumber |
| `ghe-get-pr-diff` | `pr diff` | owner, repo, pullNumber |
| `ghe-create-pull-request` | `pr create` | owner, repo, title, head, base, optional body |
| `ghe-update-pull-request` | `pr update` | owner, repo, pullNumber, optional title/body/state |
| `ghe-close-pull-request` | `pr close` | owner, repo, pullNumber |
| `ghe-merge-pull-request` | `pr merge` | owner, repo, pullNumber, optional mergeMethod |
| `ghe-submit-pr-review` | `pr submit-review` | owner, repo, pullNumber, event, optional body |
| `ghe-add-pr-comment` | `pr add-comment` | owner, repo, pullNumber, body |
| `ghe-add-review-comment` | `pr add-review-comment` | owner, repo, pullNumber, body, path, line |
| `ghe-reply-to-review-comment` | `pr reply-comment` | owner, repo, pullNumber, commentId, body |
| `ghe-request-pr-reviewers` | `pr request-reviewers` | owner, repo, pullNumber, reviewers JSON |
| `ghe-remove-pr-reviewers` | `pr remove-reviewers` | owner, repo, pullNumber, reviewers JSON |
| `ghe-add-pr-labels` | `pr add-labels` | owner, repo, pullNumber, labels JSON |
| `ghe-remove-pr-label` | `pr remove-label` | owner, repo, pullNumber, label |

#### Also update:
- `cli/commands/index.ts` - Register `commit-commands.ts` and `pr-commands.ts`
- `context-factory.ts` - Verify commit and PR services are exposed

---

## Package 3: azure-management (16 missing)

**Existing CLI:** `resource-commands.ts` (6 commands) and `function-app-commands.ts` (4 commands) exist. Six domain command files are missing entirely.

### New CLI command files needed:

#### 3a. `cli/commands/app-service-commands.ts` (3 commands)
| MCP Tool | CLI Command | Notes |
|----------|------------|-------|
| `list-app-services` | `app-service list` | optional resourceGroup, subscriptionId |
| `get-app-service` | `app-service get` | resourceGroup, name |
| `list-app-service-plans` | `app-service plans` | optional resourceGroup |

#### 3b. `cli/commands/key-vault-commands.ts` (3 commands)
| MCP Tool | CLI Command | Notes |
|----------|------------|-------|
| `list-key-vaults` | `key-vault list` | optional resourceGroup |
| `get-key-vault` | `key-vault get` | resourceGroup, vaultName |
| `list-key-vault-secrets` | `key-vault secrets` | vaultName |

#### 3c. `cli/commands/monitoring-commands.ts` (3 commands)
| MCP Tool | CLI Command | Notes |
|----------|------------|-------|
| `list-alert-rules` | `monitoring alerts` | optional resourceGroup |
| `list-action-groups` | `monitoring action-groups` | optional resourceGroup |
| `list-smart-detector-alerts` | `monitoring smart-alerts` | optional resourceGroup |

#### 3d. `cli/commands/networking-commands.ts` (3 commands)
| MCP Tool | CLI Command | Notes |
|----------|------------|-------|
| `list-front-doors` | `networking front-doors` | optional resourceGroup |
| `get-front-door` | `networking get-front-door` | resourceGroup, name |
| `list-event-grid-topics` | `networking event-grid-topics` | optional resourceGroup |

#### 3e. `cli/commands/sql-commands.ts` (2 commands)
| MCP Tool | CLI Command | Notes |
|----------|------------|-------|
| `list-sql-servers` | `sql list-servers` | optional resourceGroup |
| `list-sql-databases` | `sql list-databases` | serverName, resourceGroup |

#### 3f. `cli/commands/storage-commands.ts` (2 commands)
| MCP Tool | CLI Command | Notes |
|----------|------------|-------|
| `list-storage-accounts` | `storage list` | optional resourceGroup |
| `get-storage-account` | `storage get` | resourceGroup, accountName |

#### Also update:
- `cli/commands/index.ts` - Register all 6 new command files
- `context-factory.ts` - Verify all domain services are exposed

---

## Package 4: azure-data-factory (14 missing)

**Existing CLI:** `factory-commands.ts` (1 command) and `pipeline-commands.ts` (8 commands) exist. Four domain command files are missing.

### New CLI command files needed:

#### 4a. `cli/commands/dataset-commands.ts` (2 commands)
| MCP Tool | CLI Command | Notes |
|----------|------------|-------|
| `adf-list-datasets` | `dataset list` | factoryName, resourceGroup |
| `adf-get-dataset` | `dataset get` | factoryName, resourceGroup, datasetName |

#### 4b. `cli/commands/linked-service-commands.ts` (1 command)
| MCP Tool | CLI Command | Notes |
|----------|------------|-------|
| `adf-list-linked-services` | `linked-service list` | factoryName, resourceGroup |

#### 4c. `cli/commands/data-flow-commands.ts` (2 commands)
| MCP Tool | CLI Command | Notes |
|----------|------------|-------|
| `adf-list-data-flows` | `data-flow list` | factoryName, resourceGroup |
| `adf-get-data-flow` | `data-flow get` | factoryName, resourceGroup, dataFlowName |

#### 4d. `cli/commands/trigger-commands.ts` (5 commands)
| MCP Tool | CLI Command | Notes |
|----------|------------|-------|
| `adf-list-triggers` | `trigger list` | factoryName, resourceGroup |
| `adf-get-trigger` | `trigger get` | factoryName, resourceGroup, triggerName |
| `adf-start-trigger` | `trigger start` | factoryName, resourceGroup, triggerName |
| `adf-stop-trigger` | `trigger stop` | factoryName, resourceGroup, triggerName |
| `adf-query-trigger-runs` | `trigger query-runs` | factoryName, resourceGroup, triggerName, timeRange |

#### 4e. `cli/commands/integration-runtime-commands.ts` (4 commands)
| MCP Tool | CLI Command | Notes |
|----------|------------|-------|
| `adf-list-integration-runtimes` | `ir list` | factoryName, resourceGroup |
| `adf-get-integration-runtime-status` | `ir status` | factoryName, resourceGroup, irName |
| `adf-start-integration-runtime` | `ir start` | factoryName, resourceGroup, irName |
| `adf-stop-integration-runtime` | `ir stop` | factoryName, resourceGroup, irName |

#### Also update:
- `cli/commands/index.ts` - Register all 5 new command files
- `context-factory.ts` - Verify all domain services are exposed

---

## Package 5: sharepoint (6 missing)

**Existing CLI:** Only `read-commands.ts` exists (16 commands). All write/mutate operations are missing.

### New CLI command files needed:

#### 5a. `cli/commands/write-commands.ts` (6 commands)
| MCP Tool | CLI Command | Notes |
|----------|------------|-------|
| `spo-upload-file` | `write upload` | driveId, parentPath, fileName, content/filePath |
| `spo-create-folder` | `write create-folder` | driveId, parentPath, folderName |
| `spo-move-item` | `write move` | driveId, itemId, destinationPath |
| `spo-copy-item` | `write copy` | driveId, itemId, destinationPath |
| `spo-rename-item` | `write rename` | driveId, itemId, newName |
| `spo-delete-item` | `write delete` | driveId, itemId |

#### Also update:
- `cli/commands/index.ts` - Register `write-commands.ts`
- `context-factory.ts` - Verify write service is exposed

---

## Package 6: log-analytics (3 missing)

**Existing CLI:** `function-commands.ts`, `query-commands.ts`, `workspace-commands.ts` exist. Three investigation/summary tools are not covered.

### Add to existing files:

#### 6a. Add to `cli/commands/query-commands.ts` (3 commands)
| MCP Tool | CLI Command | Notes |
|----------|------------|-------|
| `la-get-error-summary` | `query error-summary` | workspaceId, optional timeRange/appName |
| `la-investigate-app` | `query investigate-app` | workspaceId, appName, optional timeRange |
| `la-investigate-sync` | `query investigate-sync` | workspaceId, optional timeRange/entityName |

#### Also update:
- `context-factory.ts` - Verify investigation service methods are accessible

---

## Implementation Approach

### Per-package checklist:
1. Read all relevant `tools/{domain}-tools.ts` files to extract exact parameter schemas (Zod definitions)
2. Read the corresponding `services/{domain}-service.ts` to understand return types
3. Create `cli/commands/{domain}-commands.ts` following the standard pattern:
   - Import service from context
   - Map required Zod params to positional `<args>`
   - Map optional Zod params to `--flag <value>` options
   - Wrap in try/catch with `handleCliError()`
   - Use `outputResult()` for all output
4. Register in `cli/commands/index.ts`
5. Verify `context-factory.ts` has all needed service getters
6. Build and verify: `npm run build --workspace=packages/{pkg}` then `node packages/{pkg}/build/cli.js --help`

### Suggested execution order (by complexity, ascending):
1. **log-analytics** (3 commands, add to existing file) - ~15 min
2. **sharepoint** (6 commands, 1 new file) - ~30 min
3. **azure-data-factory** (14 commands, 5 new files) - ~1 hour
4. **azure-management** (16 commands, 6 new files) - ~1 hour
5. **github-enterprise** (22 commands, 2 new files) - ~1.5 hours
6. **powerplatform-customization** (63 commands, 12 new files) - ~3 hours

### Parallelization opportunity:
All 6 packages are independent. Up to 6 agents could work simultaneously, each handling one package. Recommended grouping for 3 parallel agents:
- **Agent A:** log-analytics + sharepoint (9 commands)
- **Agent B:** azure-data-factory + azure-management (30 commands)
- **Agent C:** github-enterprise + powerplatform-customization (85 commands)

### Verification after all packages:
```bash
npm run build
for pkg in powerplatform-customization github-enterprise azure-management azure-data-factory sharepoint log-analytics; do
  node packages/$pkg/build/cli.js --help > /dev/null 2>&1 && echo "OK: $pkg" || echo "FAIL: $pkg"
done
```
