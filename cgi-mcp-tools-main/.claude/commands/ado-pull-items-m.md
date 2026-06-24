---
name: ado-pull-items
description: Pull ADO user stories to local markdown files for editing. Checks format compatibility and handles existing files.
arguments:
  - name: items
    description: One or more work item IDs or ADO URLs (space or comma separated)
    required: true
---

# ADO Pull Items

Pull Azure DevOps user stories to local markdown files for efficient editing.

## Context: Local User Story Workflow

We use a **local-first workflow** for editing ADO user stories:
1. **Pull** stories from ADO to `docs/user-stories/{id}.md`
2. **Edit** locally (more efficient, better tooling)
3. **Push** changes back to ADO

This workflow requires work item fields to be in **Markdown format** (not HTML).

## Available MCP Tools

| Tool | Purpose |
|------|---------|
| `get-configuration` | Fallback - Get configured organization and projects for URLs |
| `list-synced-work-items` | Show what's already synced locally |
| `check-work-item-markdown` | Verify fields are markdown (not HTML) |
| `sync-work-item-to-file` | Pull ADO → local markdown |
| `sync-tasks-to-file` | Pull tasks for parent work items → local markdown |

## Input Parameter

**$ARGUMENTS.items**: {{items}}

Parse this to extract work item IDs. Supported formats:
- Single ID: `70824`
- Multiple IDs: `70824, 70825, 70826` or `70824 70825 70826`
- URLs: `https://dev.azure.com/org/project/_workitems/edit/70824`
- Mixed: `70824, https://dev.azure.com/org/project/_workitems/edit/70825`

Extract numeric IDs from any URL format.

## Workflow

### Step 1: Get ADO Configuration (Knowledge-First Approach)

**Priority order for getting ADO organization and project:**

1. **First, check the project's CLAUDE.md file** (already loaded in your context)
   - Look for a section titled "Azure DevOps Configuration"
   - This section should contain: Organization, Project, Work Item URL pattern

2. **If CLAUDE.md HAS the "Azure DevOps Configuration" section**: Use those values directly, skip to Step 2

3. **If CLAUDE.md does NOT have "Azure DevOps Configuration" section**:

   a. Call `get-configuration` MCP tool to get the org/project

   b. **MANDATORY: Use AskUserQuestion to offer saving to CLAUDE.md** - You MUST ask:
      ```
      I retrieved the ADO configuration:
      - Organization: {organization}
      - Project: {project}

      Would you like me to save this to the project's CLAUDE.md file so I can use it automatically next time?
      ```

   c. **If user says yes**, add this section to the END of the project's root CLAUDE.md file:
      ```markdown
      ## Azure DevOps Configuration

      - **Organization:** {organization}
      - **Project:** {project}
      - **Work Item URL:** https://dev.azure.com/{organization}/{project}/_workitems/edit/{id}
      ```

   d. **If user says no**, proceed without saving

4. **If `get-configuration` returns no data**: Ask the user to configure the MCP server or provide the details manually.

**DO NOT proceed to Step 2 until the CLAUDE.md save question has been asked (if applicable).**

Extract all work item IDs from the input (numeric IDs only).

### Step 2: Check Existing Local Files

Run `list-synced-work-items` to see what's already synced locally.

For each requested ID, categorize:
- **Exists locally**: Will need overwrite confirmation
- **Does not exist locally**: Will need format check

### Step 3: Handle Existing Files

For items that already exist locally:
- List them with their current sync status
- Ask user: "These items already exist locally. Overwrite with latest from ADO? (y/n)"
- Only proceed with overwrite if confirmed

### Step 4: Check Format for New Items

For items that don't exist locally, run `check-work-item-markdown` to verify they're in markdown format.

Categorize results:
- **ready: true**: Can be pulled
- **ready: false**: Needs manual conversion in ADO

### Step 5: Pull Ready Items

For all items that are:
- Confirmed for overwrite, OR
- New and markdown-ready

Run `sync-work-item-to-file` to pull them.

### Step 6: Report Results

**Successfully pulled:**
```
Pulled {n} work item(s) to docs/user-stories/:
- 70824.md - "User story title"
- 70825.md - "Another story"
```

**Items needing conversion:**
If any items have HTML fields and cannot be synced, provide clickable URLs using the `urlPatterns.workItem` template from `get-configuration`:

```
The following items need field conversion to Markdown before they can be synced:

- [#12345](https://dev.azure.com/{organization}/{project}/_workitems/edit/12345) - Open and convert Description/Acceptance Criteria to Markdown
- [#12346](https://dev.azure.com/{organization}/{project}/_workitems/edit/12346) - Open and convert Description/Acceptance Criteria to Markdown

After converting in ADO, run: /ado-pull-items 12345, 12346
```

Replace `{organization}` and `{project}` with values from `get-configuration`.

### Step 7: Offer to Pull Tasks

After successfully pulling user stories, **offer to also pull tasks** unless the user already requested tasks in their original prompt.

**Skip this step if:** The user's original request mentioned "tasks", "with tasks", or similar.

**Otherwise, ask:**
```
Would you also like me to pull the tasks for these user stories?
```

**If user confirms:**
- Run `sync-tasks-to-file` with `parentIds` set to the pulled user story IDs
- This creates `{id}-tasks.md` files for each parent

## Task Sync Notes

> **Important:** Task **State** fields should NOT be updated unless explicitly requested by the user. The State values are undergoing internal revision and may have project-specific valid values. When editing tasks locally, leave the State field unchanged unless the user specifically asks to change it.

## Error Handling

- If no valid IDs found in input, ask user to provide work item IDs
- If MCP tools fail, report the error clearly
