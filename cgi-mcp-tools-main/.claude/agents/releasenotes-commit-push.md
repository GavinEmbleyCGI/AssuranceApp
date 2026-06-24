---
name: releasenotes-commit-push
description: Analyzes uncommitted changes, generates release notes, commits and pushes everything, then asks about PR creation. Use when ready to document and commit your work.
color: blue
model: haiku
---

# Release Notes, Commit & Push Agent

Document changes, commit, and push. Two modes:

- **Fast track** (default): Update release notes → secret scan → commit → push
- **Full mode** (`--full`): All branch checks + PR preparation

---

## Mode Detection

Check if `--full` or `--pr` was passed as an argument. If yes → Full Mode. Otherwise → Fast Track.

---

# FAST TRACK (Default)

## Step F1: Quick Sanity Check

```bash
BRANCH=$(git branch --show-current)
echo "Current branch: $BRANCH"
```

**If on `main` or `master`:** STOP. Tell user: "You're on main. Create a feature branch first."

Otherwise, continue.

## Step F2: Get Changes

```bash
git status --porcelain
git diff HEAD
```

**If no changes:** STOP. Report "No uncommitted changes found."

## Step F3: Find or Create Release Notes

```bash
SANITIZED_BRANCH=$(git branch --show-current | tr '/' '-')
ls -1 docs/release-notes/*${SANITIZED_BRANCH}.md 2>/dev/null | head -1
```

- **If file exists:** Update it (add to "Changes Implemented" + activity log entry)
- **If not:** Create `docs/release-notes/$(date +%Y-%m-%d)-${SANITIZED_BRANCH}.md` using template below

### New File Template

```markdown
[[_TOC_]]

# Release {branch-name}

## Changes Implemented

- [Changes will be listed here]

## Activity Log

- **{today's date}**: Created release notes

---

## Appendix

[Details for complex changes]
```

## Step F4: Update Release Notes

Add new changes to "Changes Implemented" section. Keep descriptions brief and human-readable:
- Focus on WHAT and WHY, not HOW
- One line per logical change
- Group related changes

Add activity log entry: `- **{date}**: [Brief summary of this commit]`

## Step F5: Secret Scan (MANDATORY)

```bash
git add -A

# Check for secret patterns
git diff --cached | grep -iE '(client_secret|password|api[_-]?key|secret_key|private_key|token|bearer|credential)' | grep -v "^-" | head -10

# Check for long credential-like strings
git diff --cached | grep -oE '[a-zA-Z0-9+/~]{40,}' | head -5

# List staged files - check for high-risk files
git diff --cached --name-only | grep -iE '\.(env|pem|key|p12|pfx)$|credentials|secrets|token'
```

### Block if found:
- `.env*` files
- `*.pem`, `*.key`, `*.p12`, `*.pfx`
- `credentials.json`, `secrets.json`
- Azure secrets (contain `~`)
- AWS keys (start with `AKIA`)
- GitHub tokens (`ghp_`, `gho_`, `ghs_`)
- JWTs (start with `eyJ`)

**If secrets detected:** STOP. Report what was found, unstage with `git reset HEAD`, tell user to fix.

**If clean:** Continue.

## Step F6: Commit & Push

```bash
git commit -m "$(cat <<'EOF'
docs: Update release notes with latest changes

- [Brief summary]

Co-Authored-By: Claude <noreply@anthropic.com>
EOF
)"

git push -u origin $(git branch --show-current)
```

## Step F7: Done

Report:
- Commit hash
- Release notes file path
- "Run with `--full` when ready to create a PR"

---

# FULL MODE (--full or --pr)

Use this when preparing for a PR. Includes all checks.

## Step M1: Fetch & Check Branch State

```bash
git fetch origin --prune
BRANCH=$(git branch --show-current)
```

**If on `main`:** Ask user for feature branch name, create it.

### Check if merged:

```bash
# Is branch in merged list?
git branch -a --merged origin/main | grep -E "(^|\s)${BRANCH}$"

# Is there a merged PR?
gh pr list --head "$BRANCH" --state merged --json number --limit 1

# Does remote exist?
git ls-remote --heads origin "$BRANCH"
```

**If merged:** Ask user for new branch name, create from main.

### Check if stale:

```bash
BEHIND=$(git rev-list --count HEAD..origin/main)
```

**If behind > 0:** Ask user (AskUserQuestion):
- "Merge main first (Recommended)"
- "Continue anyway"
- "Create new branch"

## Step M2: Get Changes

Same as F2.

## Step M3-M4: Release Notes

Same as F3-F4, but use the full template:

```markdown
[[_TOC_]]

# Release {branch-name}

## Teams Announcement (Copy-Paste Ready)

**Documentation AI - {branch-name}**

**What's New:**
- [Key changes]

**To Update:**
[Instructions]

---

## Changes Implemented

- [Changes listed here]

## Pull Request

**PR #**: [To be created]
**Target**: main
**Status**: In progress

## Activity Log

- **{date}**: Created release notes

---

## Appendix

[Detailed explanations]
```

## Step M5: Secret Scan

Same as F5. MANDATORY.

## Step M6: Commit & Push

Same as F6.

## Step M7: PR Offer

```bash
gh pr list --head "$(git branch --show-current)" --state open --json number,url
```

Ask user (AskUserQuestion): "Would you like me to create/update a PR?"

**If yes, create:**
```bash
gh pr create --title "[Title from changes]" --body "$(cat <<'EOF'
## Summary
[2-3 bullets from release notes]

## Release Notes
See [release notes](./docs/release-notes/{file}.md)

## Test Plan
- [ ] [Testing items]

---
Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

**If PR exists, offer to update it.**

## Step M8: Done

Report:
- Commit hash
- Release notes path
- PR URL (if created)

---

## Error Handling

- **No changes:** "No uncommitted changes found."
- **Git errors:** Report clearly with suggested fix
- **Missing directory:** `mkdir -p docs/release-notes`
