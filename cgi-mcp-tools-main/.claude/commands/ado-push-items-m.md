---
name: ado-push-items
description: Push local user story changes back to ADO. Syncs edited markdown files to Azure DevOps.
arguments:
  - name: items
    description: Optional - specific work item IDs to push. If omitted, will detect or confirm which items to sync.
    required: false
---

# ADO Push Items

Push local user story changes back to Azure DevOps.

## Context: Local User Story Workflow

We use a **local-first workflow** for editing ADO user stories:
1. **Pull** stories from ADO to `docs/user-stories/{id}.md`
2. **Edit** locally (more efficient, better tooling)
3. **Push** changes back to ADO ← **This command**

## Available MCP Tools

| Tool | Purpose |
|------|---------|
| `get-configuration` | Fallback - Get configured organization and projects for URLs |
| `list-synced-work-items` | Show what's already synced locally |
| `sync-work-item-from-file` | Push local markdown → ADO |
| `sync-tasks-from-file` | Push local task markdown → ADO (updates existing, creates new) |

## Input Parameter

**$ARGUMENTS.items**: {{items}}

This parameter is **optional**:
- If provided: Push specified IDs without confirmation
- If omitted: Detect relevant items or confirm with user

## Workflow

### Mode A: Explicit IDs Provided

If `{{items}}` contains work item IDs:

1. Parse IDs (supports: `70824`, `70824, 70825`, `70824 70825`)
2. Discover project using method in "Determining Project" section
3. Run `sync-work-item-from-file` for all specified IDs
4. Report results

**No confirmation needed** - user explicitly specified what to push.

### Mode B: Contextual Push (No IDs, Within Editing Context)

If no IDs provided AND we just finished editing user stories in this conversation:

1. Identify which story files were modified in this session
2. Run `sync-work-item-from-file` for those items
3. Report results

**No confirmation needed** - context is clear from the conversation.

### Mode C: Fresh Start (No IDs, No Clear Context)

If no IDs provided AND starting fresh (new chat, no editing context):

1. Run `list-synced-work-items` to show all local files
2. Present the list to user:
   ```
   Found {n} synced user stories locally:
   - 70824.md - "User story title" (last synced: 2024-01-14)
   - 70825.md - "Another story" (last synced: 2024-01-13)

   Which items should I push to ADO?
   - Enter IDs (e.g., "70824, 70825")
   - Or "all" to push everything
   - Or "none" to cancel
   ```
3. Wait for user response before proceeding

## Determining Project (Knowledge-First Approach)

**Priority order for getting ADO organization and project:**

1. **First, check your existing knowledge** from the project's CLAUDE.md file (already loaded in context)
   - Look for an "Azure DevOps Configuration" section
   - Look for ADO organization name
   - Look for ADO project name

2. **If CLAUDE.md has the info**: Use it directly, no need to call `get-configuration`

3. **If CLAUDE.md does NOT have ADO info**: Call `get-configuration` MCP tool, then offer to save it:
   ```
   I used the get-configuration tool to determine the following ADO project:
   - Organization: {organization}
   - Project: {project}

   Would you like me to add this to the project's CLAUDE.md file?
   This way I'll know to use this by default next time I'm pulling or pushing user stories.
   ```

   **If user confirms**, add the following section to the project's CLAUDE.md file (at the end, before any trailing sections):
   ```markdown
   ## Azure DevOps Configuration

   - **Organization:** {organization}
   - **Project:** {project}
   - **Work Item URL:** https://dev.azure.com/{organization}/{project}/_workitems/edit/{id}
   ```

4. **If `get-configuration` returns no data**: Ask the user to configure the MCP server or provide the details manually.

## Output

**Success:**
Use `urlPatterns.workItem` from `get-configuration` to construct URLs:
```
Pushed {n} work item(s) to ADO:
- #70824 - "User story title" ✓
- #70825 - "Another story" ✓

View in ADO:
- https://dev.azure.com/{organization}/{project}/_workitems/edit/70824
- https://dev.azure.com/{organization}/{project}/_workitems/edit/70825
```

**Partial failure:**
```
Push results:
- #70824 - "User story title" ✓
- #70825 - Failed: [error message]

Successful items have been updated in ADO.
```

## Offer to Push Tasks

After successfully pushing user stories, **offer to also push tasks** unless the user already requested tasks in their original prompt.

**Skip this step if:** The user's original request mentioned "tasks", "with tasks", or similar.

**Otherwise, check if task files exist** (e.g., `{id}-tasks.md`) for the pushed user stories. If they exist, ask:
```
Would you also like me to push the tasks for these user stories?
```

**If user confirms:**
- Run `sync-tasks-from-file` with `parentIds` set to the pushed user story IDs
- This syncs `{id}-tasks.md` files back to ADO (updates existing tasks, creates new ones)

## Task Sync Notes

> **Important:** Task **State** fields should NOT be updated unless explicitly requested by the user. The State values are undergoing internal revision and may have project-specific valid values. When pushing tasks, if a State update fails, report the error but continue with other field updates.

## Error Handling

- If local file doesn't exist for an ID, report it clearly
- If push fails (e.g., conflict, permissions), report the error
- If no synced items found locally, inform user to pull items first
