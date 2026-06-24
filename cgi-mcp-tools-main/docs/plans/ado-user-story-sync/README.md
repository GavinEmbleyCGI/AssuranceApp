# ADO User Story Sync

Sync Azure DevOps user stories with local markdown files for easier editing and version control.

## Quick Reference

| Command | Purpose |
|---------|---------|
| `pull <ids>` | Download stories from ADO → local markdown |
| `push <ids>` | Upload local changes → ADO |
| `list` | Show all local stories |
| `check <ids>` | Verify if stories have markdown fields (required) |

### Why Use This?

- **Token-efficient** - Clean markdown vs bloated MCP JSON (~50x reduction)
- **Fast editing** - Local file operations instead of network calls
- **Version control** - Git history of user story changes
- **Searchable** - Greppable local files

### Example Usage

```bash
python3 tools/ado-user-story-sync/sync.py pull 1044 1046              # Download
python3 tools/ado-user-story-sync/sync.py push 1044                   # Upload changes
python3 tools/ado-user-story-sync/sync.py -f custom/path pull 1044    # Custom folder
```

### Prerequisite: Markdown Fields

Stories must have their Description and Acceptance Criteria fields **converted to markdown in ADO first**. This is a one-time, irreversible conversion done via the ADO UI:

1. Open the work item in Azure DevOps
2. Click in the Description field
3. Click "Convert to Markdown" in the toolbar
4. Repeat for the Acceptance Criteria field
5. Save the work item

Use `check` to verify which stories are ready:

```bash
python3 tools/ado-user-story-sync/sync.py check 1044 1046
```

---

## Setup

### Requirements

- Python 3.8+
- Azure DevOps Personal Access Token (PAT)

### Install Dependencies

```bash
pip install -r tools/ado-user-story-sync/requirements.txt
```

### Configuration

Create a `.env` file in the tool directory:

```bash
cp tools/ado-user-story-sync/.env.example tools/ado-user-story-sync/.env
```

Edit `.env` with your values:

```
AZUREDEVOPS_ORGANIZATION=NationalEducationUnion
AZUREDEVOPS_PAT=your-pat-here
AZUREDEVOPS_PROJECT=Membership System Replacement
```

---

## Usage Details

### Pull Stories

```bash
# Pull specific stories
python3 tools/ado-user-story-sync/sync.py pull 1044 1046

# Refresh all existing stories in folder
python3 tools/ado-user-story-sync/sync.py pull

# Pull and auto-commit each file (creates baseline for diffs)
python3 tools/ado-user-story-sync/sync.py pull -c 1044 1046
```

### Push Stories

```bash
# Push specific stories
python3 tools/ado-user-story-sync/sync.py push 1044

# Push all local stories
python3 tools/ado-user-story-sync/sync.py push
```

If some fields are still HTML in ADO, the push will be partial (only markdown fields updated).

### Custom Folder

By default, stories are saved to `docs/user-stories/`. Use `-f` to specify a different location:

```bash
python3 tools/ado-user-story-sync/sync.py -f docs/user-stories-review pull 1044
```

---

## File Format

Stories are saved as `{id}.md` with YAML frontmatter:

```markdown
---
id: 1044
title: Web | Membership Changes | Permanent Changes
state: Client Review
url: https://dev.azure.com/ORG/PROJECT/_workitems/edit/1044
assignedTo: Klemens Stelk
storyPoints: 16.0
parent: 647
moscow: Must
tags:
- SI
areaPath: Membership System Replacement\CRM and Portal
lastSyncedRevision: 22
---

# Description

As a member using the myNEU portal, I want to...

---

# Acceptance Criteria

**Given** I am a logged-in member
**When** I select "Membership changes"
**Then** I see the available options
```

### Frontmatter Fields

| Field | Description |
|-------|-------------|
| `id` | ADO work item ID |
| `title` | Work item title |
| `state` | Current state (Active, Client Review, etc.) |
| `url` | Direct link to ADO work item |
| `assignedTo` | Assigned team member |
| `storyPoints` | Story point estimate |
| `parent` | Parent work item ID |
| `moscow` | Priority (Must, Should, Could, Won't) |
| `tags` | Work item tags |
| `areaPath` | ADO area path |
| `lastSyncedRevision` | ADO revision number at last sync |

**Note:** `# Description` and `# Acceptance Criteria` are marker headings that define ADO field boundaries. Only the content below each marker is pushed to ADO.

---

## Troubleshooting

| Error | Solution |
|-------|----------|
| "SKIPPED - Description is still HTML" | Convert fields to markdown in ADO UI first |
| "Missing ADO configuration" | Check `.env` file or environment variables |
| HTTP 401 Unauthorized | PAT expired - generate a new one in ADO |
| HTTP 404 Not Found | Work item ID doesn't exist in configured project |
| SSL/LibreSSL warnings | Harmless - script works correctly |
