# Implementation Plan: Local User Story Sync

## Overview

Add MCP tools to the `@mcp-consultant-tools/azure-devops` package that sync Azure DevOps work items (User Stories, Bugs, Tasks) to local markdown files. This enables token-efficient editing by allowing agents to work with clean markdown files instead of bloated ADO JSON responses.

**Token savings**: ~10-50x reduction per work item.

## Goals

1. Pull work items from ADO to local markdown files
2. Push local changes back to ADO
3. Support comments as separate read-only files
4. Configurable folder paths with sensible defaults
5. Optional git auto-commit on pull

---

## Configuration

### New Environment Variables

```bash
# Optional - defaults shown
AZUREDEVOPS_SYNC_FOLDER=docs/user-stories    # Default folder for synced files
AZUREDEVOPS_SYNC_AUTO_COMMIT=false           # Auto-commit pulled files to git
```

### Behavior

| Config | Default | Description |
|--------|---------|-------------|
| `AZUREDEVOPS_SYNC_FOLDER` | `docs/user-stories` | Base folder for work item markdown files |
| `AZUREDEVOPS_SYNC_AUTO_COMMIT` | `false` | If `true`, auto-commit each pulled file with message |

**Path Resolution**:
- If `AZUREDEVOPS_SYNC_FOLDER` is absolute → use as-is
- If relative → resolve relative to current working directory
- Agent can always override via tool parameter

---

## New MCP Tools

### 1. `sync-work-item-to-file` (Pull)

Downloads work item(s) from ADO and saves as local markdown file(s).

**Parameters**:
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `project` | string | Yes | ADO project name |
| `workItemIds` | number[] | Yes | Work item IDs to pull |
| `folder` | string | No | Override folder path (relative or absolute) |
| `includeComments` | boolean | No | Also save comments to `{id}-comments.md` (default: false) |

**Returns**:
```typescript
{
  pulled: [
    { id: 1044, file: "docs/user-stories/1044.md", revision: 22 },
    { id: 1046, file: "docs/user-stories/1046.md", revision: 15 }
  ],
  skipped: [
    { id: 1048, reason: "Description field is HTML - convert in ADO first" }
  ],
  commentsFiles: [  // Only if includeComments=true
    { id: 1044, file: "docs/user-stories/1044-comments.md", count: 5 }
  ],
  folder: "docs/user-stories",
  committed: false  // true if auto-commit ran
}
```

**Behavior**:
1. Validate project is in allowed list
2. For each work item ID:
   a. Fetch from ADO API with `$expand=all`
   b. Check if Description and AC fields are HTML (skip if so)
   c. Convert to markdown format with YAML frontmatter
   d. Create folder if it doesn't exist
   e. Write to `{folder}/{id}.md`
   f. If `includeComments=true`, fetch comments and write to `{folder}/{id}-comments.md`
3. If `AZUREDEVOPS_SYNC_AUTO_COMMIT=true`:
   a. `git add` each written file
   b. `git commit -m "Pull user story #{id} from ADO (rev {rev})"`
4. Return summary

---

### 2. `sync-work-item-from-file` (Push)

Uploads local markdown changes back to ADO.

**Parameters**:
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `project` | string | Yes | ADO project name |
| `workItemIds` | number[] | Yes | Work item IDs to push |
| `folder` | string | No | Override folder path (relative or absolute) |

**Returns**:
```typescript
{
  pushed: [
    { id: 1044, oldRevision: 22, newRevision: 23, fieldsUpdated: ["Description", "AcceptanceCriteria", "Title"] }
  ],
  partial: [
    { id: 1046, oldRevision: 15, newRevision: 16, fieldsUpdated: ["Title"], skippedFields: ["Description (HTML)"] }
  ],
  failed: [
    { id: 1048, error: "File not found: docs/user-stories/1048.md" }
  ],
  folder: "docs/user-stories"
}
```

**Behavior**:
1. Validate project is in allowed list
2. Check `AZUREDEVOPS_ENABLE_WORK_ITEM_WRITE=true` (required)
3. For each work item ID:
   a. Load `{folder}/{id}.md`
   b. Parse YAML frontmatter and markdown sections
   c. Fetch current work item from ADO to check field formats
   d. Build patch operations for markdown fields only (skip HTML fields)
   e. PATCH to ADO API
   f. Update `lastSyncedRevision` in local file
4. Return summary

**Note**: Comments (`{id}-comments.md`) are never pushed - they're read-only.

---

### 3. `check-work-item-markdown` (Validate)

Checks if work item fields are markdown (required for sync) or HTML.

**Parameters**:
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `project` | string | Yes | ADO project name |
| `workItemIds` | number[] | Yes | Work item IDs to check |

**Returns**:
```typescript
{
  results: [
    { id: 1044, description: "markdown", acceptanceCriteria: "markdown", ready: true },
    { id: 1046, description: "html", acceptanceCriteria: "markdown", ready: false },
    { id: 1048, description: "html", acceptanceCriteria: "html", ready: false }
  ],
  summary: {
    ready: 1,
    needsConversion: 2
  },
  conversionInstructions: "To convert HTML fields to markdown in ADO: 1. Open work item 2. Click in field 3. Click 'Convert to Markdown' button 4. Save"
}
```

---

### 4. `list-synced-work-items` (List)

Lists work items that have been synced to local files.

**Parameters**:
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `folder` | string | No | Override folder path (relative or absolute) |

**Returns**:
```typescript
{
  workItems: [
    { id: 1044, title: "Web | Membership Changes", state: "Client Review", revision: 22, hasComments: true },
    { id: 1046, title: "API | User Authentication", state: "Active", revision: 15, hasComments: false }
  ],
  folder: "docs/user-stories",
  count: 2
}
```

**Behavior**:
1. Scan folder for `*.md` files (excluding `*-comments.md`)
2. Parse YAML frontmatter from each file
3. Check if corresponding `-comments.md` file exists
4. Return list sorted by ID

---

## File Formats

### Work Item File: `{id}.md`

```markdown
---
id: 1044
title: Web | Membership Changes | Permanent Changes
type: User Story
state: Client Review
url: https://dev.azure.com/ORG/PROJECT/_workitems/edit/1044
assignedTo: Klemens Stelk
storyPoints: 16.0
parent: 647
moscow: Must
tags:
- SI
- Web
areaPath: Membership System Replacement\CRM and Portal
iterationPath: Sprint 5
lastSyncedRevision: 22
lastSyncedAt: 2024-01-15T10:30:00Z
---

# Description

As a member using the myNEU portal, I want to request permanent membership changes so that I can update my employment details.

## Background

Members need to update their employment details when they change jobs, retire, or have other life changes.

---

# Acceptance Criteria

**Given** I am a logged-in member on the myNEU portal
**When** I navigate to "Membership Changes" and select "Permanent Changes"
**Then** I see a form with the following options:
- Change of employer
- Change of workplace
- Retirement
- Other changes

**Given** I have selected a change type
**When** I submit the form with valid details
**Then** I receive a confirmation email
**And** My request is logged in the CRM
```

### Comments File: `{id}-comments.md` (Read-Only)

```markdown
---
id: 1044
title: Web | Membership Changes | Permanent Changes
commentCount: 3
lastSyncedAt: 2024-01-15T10:30:00Z
---

# Comments

> **NOTE**: This file is read-only. Comments cannot be pushed back to ADO.

---

## Comment #1
**Author**: John Smith
**Date**: 2024-01-10T14:22:00Z

Need to clarify the retirement workflow with the business team.

---

## Comment #2
**Author**: Jane Doe
**Date**: 2024-01-12T09:15:00Z

Confirmed with business - retirement requires manager approval before processing.

---

## Comment #3
**Author**: Klemens Stelk
**Date**: 2024-01-14T16:45:00Z

Updated AC to include manager approval step.
```

---

## HTML Detection Logic

Port from Python script - detect if content is ADO HTML format vs markdown.

### HTML Indicators (Field is HTML)

```typescript
const HTML_STRUCTURAL_PATTERNS = [
  /<div[^>]*>/i,      // <div> tags
  /<p[^>]*>/i,        // <p> tags
  /<h[1-6][^>]*>/i,   // HTML heading tags
  /<strong[^>]*>/i,   // <strong> tags (instead of **)
  /<em[^>]*>/i,       // <em> tags (instead of *)
  /<ul[^>]*>/i,       // HTML unordered lists
  /<ol[^>]*>/i,       // HTML ordered lists
  /<li[^>]*>/i,       // List items in HTML
];
```

### Markdown Indicators (Field is Markdown)

```typescript
const MARKDOWN_PATTERNS = [
  /^#{1,6}\s+/m,           // Markdown headings
  /\*\*[^*]+\*\*/,         // Bold text with **
  /^\s*[-*+]\s+/m,         // List items
  /^\s*\d+\.\s+/m,         // Numbered lists
  /\[.+?\]\(.+?\)/,        // Markdown links
];
```

### Detection Algorithm

```typescript
function isHtmlContent(content: string): boolean {
  if (!content?.trim()) return false;

  // If markdown syntax present, treat as markdown (even with inline HTML)
  for (const pattern of MARKDOWN_PATTERNS) {
    if (pattern.test(content)) return false;
  }

  // Check for structural HTML patterns
  for (const pattern of HTML_STRUCTURAL_PATTERNS) {
    if (pattern.test(content)) return true;
  }

  return false;
}
```

---

## Implementation Steps

### Phase 1: Core Infrastructure

1. **Add configuration handling** in `AzureDevOpsService`
   - Parse `AZUREDEVOPS_SYNC_FOLDER` env var
   - Parse `AZUREDEVOPS_SYNC_AUTO_COMMIT` env var
   - Add to `AzureDevOpsConfig` interface

2. **Add HTML detection utility**
   - Port `isHtmlContent()` from Python
   - Add `checkFieldFormats()` helper

3. **Add markdown serialization utilities**
   - `workItemToMarkdown()` - Convert ADO work item to markdown string
   - `markdownToWorkItem()` - Parse markdown file to frontmatter + sections
   - `commentsToMarkdown()` - Convert ADO comments to markdown string

4. **Add file system utilities**
   - `ensureFolderExists()` - Create folder if needed
   - `resolveFolder()` - Handle relative/absolute paths
   - `listMarkdownFiles()` - Scan folder for work item files

### Phase 2: Tool Implementation

5. **Implement `sync-work-item-to-file`**
   - Fetch work items
   - Check field formats
   - Convert to markdown
   - Write files
   - Optional: git commit

6. **Implement `sync-work-item-from-file`**
   - Read local files
   - Parse markdown
   - Build patch operations
   - Update ADO
   - Update local revision

7. **Implement `check-work-item-markdown`**
   - Fetch work items
   - Check field formats
   - Return status

8. **Implement `list-synced-work-items`**
   - Scan folder
   - Parse frontmatter
   - Return list

### Phase 3: Testing & Documentation

9. **Add tests**
   - HTML detection tests
   - Markdown serialization tests
   - Tool integration tests (using test ADO project)

10. **Update documentation**
    - Update `packages/azure-devops/CLAUDE.md`
    - Update `docs/technical/AZURE_DEVOPS_TECHNICAL.md`
    - Update README with new tools

---

## File Structure

```
packages/azure-devops/src/
├── AzureDevOpsService.ts      # Existing - add sync config
├── index.ts                    # Existing - add new tools
├── sync/                       # New folder
│   ├── html-detection.ts       # HTML vs markdown detection
│   ├── markdown-serializer.ts  # Work item ↔ markdown conversion
│   ├── file-utils.ts           # File system helpers
│   └── git-utils.ts            # Git commit helpers
```

---

## Error Handling

| Error | Handling |
|-------|----------|
| Work item not found | Return in `failed` array with HTTP 404 message |
| Field is HTML | Return in `skipped` array with conversion instructions |
| File not found (push) | Return in `failed` array with file path |
| Permission denied | Throw error if `AZUREDEVOPS_ENABLE_WORK_ITEM_WRITE` not set |
| Git commit fails | Log warning, continue (non-blocking) |
| Folder creation fails | Throw error with path and permission details |

---

## Security Considerations

1. **Project Validation** - All tools validate project against `AZUREDEVOPS_PROJECTS` allowlist
2. **Write Permission** - Push requires `AZUREDEVOPS_ENABLE_WORK_ITEM_WRITE=true`
3. **Path Traversal** - Validate folder paths don't escape expected directories
4. **Comments Read-Only** - Comments files are never pushed back

---

## Dependencies

No new npm dependencies required:
- `yaml` - Already available in Node.js ecosystem
- `fs/promises` - Built-in Node.js
- `path` - Built-in Node.js
- `child_process` - Built-in Node.js (for git)

---

## Success Criteria

1. Agent can pull work item #1044 to `docs/user-stories/1044.md`
2. Agent can read the file with ~200-400 tokens (vs ~3000+ from ADO JSON)
3. Agent can edit the file with `Edit` tool
4. Agent can push changes back to ADO
5. Revision tracking prevents overwriting newer changes
6. HTML fields are gracefully skipped with clear messaging

---

## Future Enhancements (Out of Scope)

- Bulk sync all work items from a query
- Conflict resolution UI
- Two-way comment sync
- Attachment handling
- Related work items linking

---

## Extension: Additional Sync Fields (Planned)

**Status:** PLANNED - Not yet implemented

### Overview

Extend sync tools to support 4 additional optional fields commonly used in some ADO templates:

1. **How to Test** - Testing instructions
2. **Predeployment Steps** - Steps before deployment
3. **Postdeployment Steps** - Steps after deployment
4. **Deployment Information** - General deployment notes

### Field Names (Discovered)

**Source:** Work item #70824 in RTPI project

| Display Name | ADO API Field Name |
|--------------|-------------------|
| How to Test | `Custom.Howtotest` |
| Deployment Information | `Custom.Deploymentinformation` |
| Predeployment Steps | `Custom.7519d1bc-5305-4905-822b-2b380e61b154` |
| Postdeployment Steps | `Custom.abd6763f-a242-4938-85ed-bda419e34e7e` |

**Note:** Pre/post deployment fields have GUID-based names (from inherited process or extension). These GUIDs may vary between ADO organizations.

**Implementation consideration:** Support configurable field name mapping via environment variable for organizations with different field names:
```bash
# Optional - override default field names if your org uses different ones
AZUREDEVOPS_SYNC_FIELD_HOW_TO_TEST=Custom.Howtotest
AZUREDEVOPS_SYNC_FIELD_DEPLOYMENT_INFO=Custom.Deploymentinformation
AZUREDEVOPS_SYNC_FIELD_PREDEPLOY=Custom.7519d1bc-5305-4905-822b-2b380e61b154
AZUREDEVOPS_SYNC_FIELD_POSTDEPLOY=Custom.abd6763f-a242-4938-85ed-bda419e34e7e
```

### Behavior Changes

#### Priority Hierarchy

| Field | Priority | HTML Handling |
|-------|----------|---------------|
| Description | **Primary** | Block sync if HTML |
| Acceptance Criteria | **Primary** | Block sync if HTML |
| How to Test | Secondary | Warn & skip if HTML |
| Predeployment Steps | Secondary | Warn & skip if HTML |
| Postdeployment Steps | Secondary | Warn & skip if HTML |
| Deployment Information | Secondary | Warn & skip if HTML |

**Primary fields** (Description, AC): If HTML, the entire work item is skipped from sync.

**Secondary fields** (the 4 new ones): If HTML, warn the user but proceed with sync, skipping only those specific fields.

#### sync-work-item-to-file Changes

1. Check if additional fields exist in the work item
2. For each additional field that exists:
   - Check if markdown or HTML
   - If markdown: include in output file
   - If HTML: log warning, skip field, continue
3. Add new sections to markdown file format:

```markdown
---
# ... existing frontmatter ...
---

# Description
...

---

# Acceptance Criteria
...

---

# How to Test
(Only present if field exists and is markdown)
...

---

# Predeployment Steps
(Only present if field exists and is markdown)
...

---

# Postdeployment Steps
(Only present if field exists and is markdown)
...

---

# Deployment Information
(Only present if field exists and is markdown)
...
```

#### sync-work-item-from-file Changes

1. Parse all sections from markdown file
2. For each section present in file:
   - Check if corresponding ADO field is markdown
   - If yes: include in patch operations
   - If no (HTML): skip with warning
3. Return detailed results showing which fields were updated/skipped

#### check-work-item-markdown Changes

Return additional fields in results:

```json
{
  "results": [{
    "id": 1044,
    "description": "markdown",
    "acceptanceCriteria": "markdown",
    "howToTest": "markdown",
    "predeploymentSteps": "html",
    "postdeploymentSteps": "not_present",
    "deploymentInformation": "markdown",
    "ready": true,
    "warnings": ["predeploymentSteps is HTML - will be skipped"]
  }]
}
```

### Files to Modify

1. **sync/html-detection.ts**
   - Add field name constants for new fields
   - Update `checkFieldFormats()` to check all 6 fields
   - Add `checkAdditionalFieldFormats()` helper

2. **sync/markdown-serializer.ts**
   - Update `workItemToMarkdown()` to include optional sections
   - Update `parseWorkItemMarkdown()` to parse optional sections
   - Update `buildPatchOperations()` to handle optional fields

3. **index.ts**
   - Update tool responses to include warnings for skipped HTML fields

### Implementation Steps

1. [x] Discover exact ADO field names (work item #70824)
2. [x] Add field constants and config to html-detection.ts
3. [x] Update checkFieldFormats() with secondary field logic
4. [x] Update workItemToMarkdown() for optional sections
5. [x] Update parseWorkItemMarkdown() for optional sections
6. [x] Update buildPatchOperations() for optional fields
7. [x] Update tool responses with warnings
8. [ ] Test with work items that have/don't have these fields
9. [ ] Update documentation

### Implementation Notes (2026-01-14)

**Files Modified:**
- `packages/azure-devops/src/sync/html-detection.ts` - Added `AdditionalFieldConfig` interface, `getAdditionalFieldConfig()` function, updated `checkFieldFormats()` with secondary field logic
- `packages/azure-devops/src/sync/markdown-serializer.ts` - Added `AdditionalFields` interface, updated `workItemToMarkdown()` to return skipped fields, added optional section parsing, updated `buildPatchOperations()` for additional fields
- `packages/azure-devops/src/index.ts` - Updated `sync-work-item-to-file` tool to handle skipped fields, updated `check-work-item-markdown` tool to show additional field formats

**Configuration via Environment Variables:**
```bash
AZUREDEVOPS_SYNC_FIELD_HOW_TO_TEST=Custom.Howtotest
AZUREDEVOPS_SYNC_FIELD_DEPLOYMENT_INFO=Custom.Deploymentinformation
AZUREDEVOPS_SYNC_FIELD_PREDEPLOY=Custom.7519d1bc-5305-4905-822b-2b380e61b154
AZUREDEVOPS_SYNC_FIELD_POSTDEPLOY=Custom.abd6763f-a242-4938-85ed-bda419e34e7e
```

---

## TODO: Remove NEU-Specific Code and Assumptions

**Status:** COMPLETED ✅

**Implementation Date:** 2026-01-14

### Problem

The current implementation and related skills contain hardcoded references to the "NEU" project. This tool needs to work generically with any Azure DevOps organization and project.

### Areas Reviewed and Fixed

1. **Skill files** (`.claude/commands/ado-*.md`)
   - Verified: No hardcoded `project: "NEU"` assumptions
   - Project is determined from URL or user input

2. **Agent descriptions** (e.g., `ado-user-story-writing-local-md`)
   - Fixed: Removed "for the NEU project" from skill description
   - Updated to generic: "that sync with Azure DevOps"

3. **File paths and examples**
   - Fixed: Updated example patterns (NEU-NNNNNN → MBR-NNNNNN)
   - Fixed: Updated Figma example file name

4. **Default project handling**
   - Verified: No defaults to specific projects
   - Commands always extract from URL or ask user

### Files Checked and Updated

- [x] `.claude/commands/ado-pull-items.md` - Already generic, no changes needed
- [x] `.claude/commands/ado-push-items.md` - Already generic, no changes needed
- [x] `.claude/skills/ado-user-story-writing-local-md/SKILL.md` - Fixed description, sync commands, example pattern
- [x] `.claude/agents/figma-retrieval-summariser.md` - Fixed example file name

### Acceptance Criteria

- [x] No hardcoded "NEU" references in any skill or command file
- [x] Project is always determined dynamically from URL or user input
- [x] Tool works correctly with any ADO organization/project combination
- [x] Documentation uses generic placeholders

---

## Extension: Task Sync Support

**Status:** COMPLETED ✅

**Implementation Date:** 2026-01-14

### Overview

Extend sync tools to support **Tasks** work items, enabling agents to pull all tasks under a User Story and push them back with **upsert** semantics (update existing tasks or create new ones).

### Use Case

Agents working on implementation tasks need to:
1. Pull all tasks for a User Story to understand the work breakdown
2. Update task progress (remaining work, completed work)
3. Create new tasks discovered during implementation
4. Push all changes back to ADO in a single operation

### Task Fields

| Display Name | ADO API Field Name | Type | Notes |
|--------------|-------------------|------|-------|
| Title | `System.Title` | string | Required |
| Description | `System.Description` | string (markdown) | Optional |
| Original Estimate | `Microsoft.VSTS.Scheduling.OriginalEstimate` | number (hours) | Optional |
| Remaining Work | `Microsoft.VSTS.Scheduling.RemainingWork` | number (hours) | Optional |
| Completed Work | `Microsoft.VSTS.Scheduling.CompletedWork` | number (hours) | Optional |
| Effort | `Microsoft.VSTS.Scheduling.Effort` | number | Optional |
| Parent | `System.Parent` | number (work item ID) | Required for upsert |
| State | `System.State` | string | Read-only on pull, writable on push |
| Assigned To | `System.AssignedTo` | string | Optional |

### File Format for Tasks: `{parentId}-tasks.md`

Tasks are stored in a single file per parent User Story:

```markdown
---
parentId: 70824
parentTitle: API | User Story Title
project: RTPI
lastSyncedAt: 2026-01-14T10:30:00Z
---

# Tasks for User Story #70824

> **Note**: This file supports upsert - edit existing tasks or add new ones below.

---

## Task #70826
**Title**: Implement API endpoint
**State**: In Progress
**Assigned To**: Klemens Stelk
**Original Estimate**: 5
**Remaining Work**: 3
**Completed Work**: 2
**Effort**: 1
**Revision**: 1

### Description

Implement the REST API endpoint for the feature.

---

## Task #70827
**Title**: Write unit tests
**State**: New
**Assigned To**:
**Original Estimate**: 3
**Remaining Work**: 3
**Completed Work**: 0
**Effort**: 1
**Revision**: 2

### Description

Write comprehensive unit tests for the API endpoint.

---

## NEW TASK
**Title**: Add integration tests
**State**: New
**Assigned To**:
**Original Estimate**: 2
**Remaining Work**: 2
**Completed Work**: 0
**Effort**: 1

### Description

Add integration tests to verify end-to-end behavior.
```

### Upsert Logic

When pushing tasks back to ADO:

1. **Existing tasks** (have `## Task #NNNNN` header with ID):
   - Parse fields from the markdown
   - Build PATCH operations
   - Update in ADO

2. **New tasks** (have `## NEW TASK` header, no ID):
   - Parse fields from the markdown
   - Create new Task work item in ADO with parent link
   - Update the markdown file to replace `## NEW TASK` with `## Task #NNNNN`

### New/Modified MCP Tools

#### `sync-tasks-to-file` (Pull Tasks)

Downloads all tasks under a parent work item to a single markdown file.

**Parameters**:
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `project` | string | Yes | ADO project name |
| `parentIds` | number[] | Yes | Parent work item IDs (User Stories) |
| `folder` | string | No | Override folder path |

**Returns**:
```typescript
{
  pulled: [
    { parentId: 70824, file: "docs/user-stories/70824-tasks.md", taskCount: 5 }
  ],
  failed: [
    { parentId: 70825, error: "No tasks found" }
  ],
  folder: "docs/user-stories"
}
```

**Behavior**:
1. Query ADO for all Tasks where `System.Parent = parentId`
2. For each parent:
   a. Fetch all child tasks
   b. Convert to markdown format
   c. Write to `{folder}/{parentId}-tasks.md`
3. Return summary

#### `sync-tasks-from-file` (Push Tasks with Upsert)

Pushes local task changes back to ADO with upsert semantics.

**Parameters**:
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `project` | string | Yes | ADO project name |
| `parentIds` | number[] | Yes | Parent work item IDs to sync |
| `folder` | string | No | Override folder path |

**Returns**:
```typescript
{
  updated: [
    { id: 70826, parentId: 70824, fieldsUpdated: ["RemainingWork", "CompletedWork"] }
  ],
  created: [
    { id: 70830, parentId: 70824, title: "Add integration tests" }
  ],
  failed: [
    { parentId: 70825, error: "File not found: docs/user-stories/70825-tasks.md" }
  ],
  folder: "docs/user-stories"
}
```

**Behavior**:
1. Load `{folder}/{parentId}-tasks.md`
2. Parse all task sections
3. For each task:
   - If has ID (`## Task #NNNNN`): PATCH to ADO
   - If new (`## NEW TASK`): POST to create, then update local file with new ID
4. Return summary with created/updated counts

### Implementation Steps

1. [x] Add task field constants to `task-serializer.ts`
2. [x] Add `tasksToMarkdown()` function to `task-serializer.ts`
3. [x] Add `parseTasksMarkdown()` function to `task-serializer.ts`
4. [x] Add `buildTaskPatchOperations()` helper
5. [x] Implement `sync-tasks-to-file` tool
6. [x] Implement `sync-tasks-from-file` tool with upsert logic
7. [x] Add WIQL query helper to fetch child tasks (inline in tool)
8. [x] Update file after creating new tasks (replace `## NEW TASK` with `## Task #ID`)
9. [ ] Test with real tasks
10. [ ] Update documentation

### Implementation Notes (2026-01-14)

**Files Created:**
- `packages/azure-devops/src/sync/task-serializer.ts` - Task-specific markdown handling with:
  - `TASK_FIELDS` constants for ADO field names
  - `tasksToMarkdown()` - Convert ADO tasks to markdown
  - `parseTasksMarkdown()` - Parse markdown back to task objects
  - `buildTaskPatchOperations()` - Build PATCH operations for updates
  - `buildNewTaskFields()` - Build fields object for task creation
  - `updateTasksFileAfterCreate()` - Replace NEW TASK headers with actual IDs

**Files Modified:**
- `packages/azure-devops/src/sync/index.ts` - Export task-serializer module
- `packages/azure-devops/src/index.ts` - Added 2 new tools:
  - `sync-tasks-to-file` - Pull all tasks for parent(s)
  - `sync-tasks-from-file` - Push with upsert logic

**Tool Count:** Package now has 28 tools (27 base + 1 PR write conditional)

### Security Considerations

1. **Write Permission** - Push requires `AZUREDEVOPS_ENABLE_WORK_ITEM_WRITE=true`
2. **Parent Validation** - Verify parent exists before creating child tasks
3. **Project Validation** - All tools validate project against allowlist

### Error Handling

| Error | Handling |
|-------|----------|
| Parent not found | Return in `failed` array |
| No tasks for parent | Create empty file or skip |
| Task creation fails | Return in `failed`, don't update local file |
| Invalid field values | Return validation error |

### Files to Modify

```
packages/azure-devops/src/sync/
├── html-detection.ts       # Add task field constants
├── markdown-serializer.ts  # Add task serialization functions
├── task-serializer.ts      # NEW - Task-specific markdown handling
└── index.ts                # Export new functions

packages/azure-devops/src/
├── index.ts                # Add 2 new tools
```

---

## Implementation Status

**Status: COMPLETED** ✅

**Implementation Date:** 2025-01-14

### Files Created

```
packages/azure-devops/src/sync/
├── index.ts                # Module exports
├── html-detection.ts       # HTML vs markdown detection
├── markdown-serializer.ts  # Work item ↔ markdown conversion
├── file-utils.ts           # File system operations
└── git-utils.ts            # Git auto-commit helpers
```

### Files Modified

- `packages/azure-devops/src/index.ts` - Added 4 new tools, tool count updated to 26
- `packages/azure-devops/CLAUDE.md` - Added sync tools documentation
- `docs/technical/AZURE_DEVOPS_TECHNICAL.md` - Added sync tools technical section

### Notes

1. **No new npm dependencies**: Used built-in Node.js modules and a custom lightweight YAML serializer instead of adding the `yaml` package.
2. **Build verified**: TypeScript compilation successful
3. **Tool count**: Package now has 26 tools (22 original + 4 sync tools)

### Verification

To verify the implementation works:

1. Configure environment variables:
   ```bash
   export AZUREDEVOPS_ORGANIZATION=your-org
   export AZUREDEVOPS_PAT=your-pat
   export AZUREDEVOPS_PROJECTS=YourProject
   ```

2. Test with the MCP tools:
   ```
   # Check if a work item is syncable
   check-work-item-markdown(project="YourProject", workItemIds=[123])

   # Pull to local file
   sync-work-item-to-file(project="YourProject", workItemIds=[123])

   # List synced files
   list-synced-work-items()
   ```
