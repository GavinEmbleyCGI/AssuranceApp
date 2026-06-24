---
description: Document uncommitted changes in release notes and commit
---

Use the `releasenotes-commit-push` agent to analyze changes, update release notes, and commit.

## Usage

- `/releasenotes-commit-push` — Fast track (default)
- `/releasenotes-commit-push --full` — Full mode with PR preparation

## Fast Track (default)

Quick commit during development:
1. Check you're not on main
2. Analyze changes
3. Update release notes
4. Secret scan (blocks if secrets found)
5. Commit & push

## Full Mode (`--full`)

Use when preparing a PR:
1. Fetch & check branch state (merged? stale?)
2. Offer to merge main if behind
3. Analyze changes
4. Update release notes (full template)
5. Secret scan
6. Commit & push
7. Offer to create/update PR
