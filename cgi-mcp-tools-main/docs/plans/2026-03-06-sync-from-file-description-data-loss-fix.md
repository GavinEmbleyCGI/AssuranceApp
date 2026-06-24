# Fix: sync-work-item-from-file silently empties Description

**Date:** 2026-03-06
**Component:** `packages/azure-devops/src/sync/markdown-serializer.ts`
**Severity:** High — data loss (silently clears existing field content)
**Branch:** `release/28.0`

## Bug Summary

`sync-work-item-from-file` silently empties `System.Description` on non-User Story work items when the local markdown file doesn't follow the expected `# Description` / `# Acceptance Criteria` structure.

## Root Cause (Confirmed & Reproduced)

Three related issues in `markdown-serializer.ts`:

### Issue 1: Missing `# Description` heading → empty string pushed (PRIMARY BUG)

**Reproduced with ADO work item #74045 (Devops project, CLEANUP needed).**

The actual file (`neu-client/docs/user-stories/1133.md`) uses freeform markdown with `## What`, `## Why`, `## Master Field List` headings — no `# Description` section at all.

`parseWorkItemMarkdown()` → `extractSection('Description')` returns `undefined` → `description = ''` → `buildPatchOperations()` pushes `""` to ADO → **Description silently cleared**.

**Reproduction proof:**
```
$ node -e "const {parseWorkItemMarkdown} = require('./packages/azure-devops/build/sync/markdown-serializer.js'); ..."
description: ""        ← file has 120 lines of content but parser returns empty
acceptanceCriteria: ""
```

### Issue 2: `---` horizontal rules in content cause truncation (SECONDARY BUG)

**Reproduced with ADO work item #74044 (Devops project, CLEANUP needed).**

The `extractSection` regex (line 309) uses `\n---\n` as a stop condition. But `---` is also a valid markdown horizontal rule. If Description content contains `---`, the regex stops at the first one.

**Regex (line 308-310):**
```typescript
const regex = new RegExp(
  `#\\s+${escapeRegex(sectionName)}\\s*\\n([\\s\\S]*?)(?=\\n---\\n|\\n#\\s+|$)`,
  'i'
);
```

The lazy `[\s\S]*?` stops at the FIRST `\n---\n`, truncating everything after it.

**Example:** Description with "Part one --- Part two --- Part three" → only "Part one" survives round-trip.

**Reproduction proof:** Feature #74044 went from 3 parts to just "Part one of description" after pull→push.

### Issue 3: No safety guard against pushing empty content

`buildPatchOperations()` will push `value: ""` to ADO even when the source file has substantial content that just isn't in a `# Description` section. No warning, no abort. The tool reports success with `fieldsUpdated: ["System.Description"]`.

## Fix Plan

All changes in `packages/azure-devops/src/sync/markdown-serializer.ts`.

### Fix 1: Remove `\n---\n` from extractSection regex

**Location:** `extractSection()` function, line 308-310

**Current:**
```typescript
const regex = new RegExp(
  `#\\s+${escapeRegex(sectionName)}\\s*\\n([\\s\\S]*?)(?=\\n---\\n|\\n#\\s+|$)`,
  'i'
);
```

**New:**
```typescript
const regex = new RegExp(
  `#\\s+${escapeRegex(sectionName)}\\s*\\n([\\s\\S]*?)(?=\\n#\\s+|$)`,
  'i'
);
```

Remove `\n---\n` from the lookahead. The `---` between sections is always followed by a `# Heading`, which `\n#\s+` already handles. Key insight: `\n#\s+` only matches level-1 headings (`# Acceptance Criteria`) — NOT `## What` or `### Details` because after the first `#`, `\s+` requires whitespace, and `##` has another `#` instead.

**Also:** Strip trailing `---` separators from captured content (they're visual formatting, not content):
```typescript
const sectionContent = match[1].trim().replace(/(\n---\s*)+$/, '').trim();
```

This preserves `---` within content (horizontal rules mid-text) while removing the trailing separator that existed just before the next section heading.

### Fix 2: Fallback for missing `# Description` heading

**Location:** `parseWorkItemMarkdown()` function, around lines 323-327

**Current:**
```typescript
let description = extractSection('Description') || '';
if (description === '_No description provided._') {
  description = '';
}
```

**New logic:**
```typescript
let description = extractSection('Description');

if (description === undefined) {
  // No # Description heading found — treat all content after frontmatter
  // (minus recognized sections) as Description
  description = extractFallbackDescription(contentAfterFrontmatter);
}

if (description === '_No description provided._') {
  description = '';
}
```

**New helper function `extractFallbackDescription()`:**
- Takes `contentAfterFrontmatter`
- Finds positions of all recognized section headings (`# Acceptance Criteria`, `# How to Test`, `# Predeployment Steps`, `# Postdeployment Steps`, `# Deployment Information`)
- Returns everything BEFORE the first recognized section heading (trimmed)
- If no recognized sections exist, returns all content after frontmatter (trimmed)
- Strip HTML comment blocks (`<!-- ... -->`) that come from the template

This ensures freeform markdown files (like the NEU API reference doc) have their content pushed to `System.Description` instead of being silently dropped.

### Fix 3: Empty-value safety guard in buildPatchOperations

**Location:** `buildPatchOperations()` function, lines 434-482

**Current (Description block, line 438-457):**
```typescript
if (descriptionIsHtml && skipAutoConvert) {
  skippedFields.push('Description (HTML in ADO - skipAutoConvert=true)');
} else if (parsed.description !== currentDescription || descriptionIsHtml) {
  operations.push({ op: ..., path: '/fields/System.Description', value: parsed.description });
  // ...
}
```

**Add guard before the push:**
```typescript
} else if (parsed.description !== currentDescription || descriptionIsHtml) {
  // Safety guard: don't push empty content when ADO has existing content
  if (!parsed.description && currentDescription) {
    skippedFields.push('Description (local file has no content — skipping to prevent data loss)');
  } else {
    operations.push({ ... });
    // ...
  }
}
```

Apply the same pattern for Acceptance Criteria (lines 459-482) and the `checkAdditionalField` helper (lines 486-518).

## Verification Plan

### Unit tests (node script)

```bash
node -e "
const { parseWorkItemMarkdown, buildPatchOperations } = require('./packages/azure-devops/build/sync/markdown-serializer.js');

// Test 1: Freeform markdown (no # Description) → should extract content as description
// Test 2: Description with --- horizontal rules → should preserve all parts
// Test 3: Standard format → should work as before (regression check)
// Test 4: Empty description in file + content in ADO → should skip, not clear
// Test 5: File from neu-client/1133.md → should extract content as description
"
```

### Live ADO tests

Use `ASSURANCE-ado-local` MCP server against `Devops` project:

1. Create Feature with HTML description
2. Create local file with freeform markdown (no `# Description`)
3. Push → verify Description is NOT emptied (fix 2 + fix 3)
4. Create Feature with Description containing `---` horizontal rules
5. Pull → push round-trip → verify no truncation (fix 1)
6. Standard User Story pull → push → verify no regression

### ADO cleanup needed

Work items created during investigation (all in `Devops` project, all titled with `(CLEANUP)`):
- #74041 - BUG REPRO - sync-from-file empties Description
- #74042 - BUG REPRO 2 - no AC section
- #74043 - BUG REPRO 3 - pull then push
- #74044 - BUG REPRO 4 - description with horizontal rules (TRUNCATION CONFIRMED)
- #74045 - BUG REPRO 5 - actual file structure (DATA LOSS CONFIRMED)

## Files to Update After Fix

Per CLAUDE.md checklist:
- [x] Plan created (this file)
- [x] `packages/azure-devops/src/sync/markdown-serializer.ts` — all three fixes
- [x] Build: `npm run build --workspace=packages/azure-devops`
- [x] Run verification tests (unit — all 4 pass)
- [x] Run verification tests (live ADO — all 3 fixes confirmed against Devops project)
- [x] Update `docs/release-notes/` for release/28.0
- [x] No doc updates needed (internal fix, no new tools/params/env vars)

## Notes

- The `parseNewWorkItemMarkdown()` function (line 608) has the SAME regex and should get the same fix 1 (remove `\n---\n` from lookahead). Fix 2 (fallback) is not needed for new files since they always have `# Description` from the template.
- The `new_44251_01.md` file in `docs/user-stories/` kept failing during tests — it's an orphan file that should be cleaned up.
- The `workItemToMarkdown()` function (line 184) writes `---` between sections. After fix 1, these `---` will be captured as trailing content and stripped. No change needed to `workItemToMarkdown` itself.
