# CLAUDE.md Restructure Plan

## Problem

The root `CLAUDE.md` file is at ~40,000 characters (the limit). This causes:
- Performance issues when Claude Code loads the file
- All context loaded even when working on a single package
- Difficult to maintain package-specific guidance

## Solution

Split into package-specific `CLAUDE.md` files that are only read when working in that package directory.

## Proposed Structure

```
mcp-consultant-tools/
├── CLAUDE.md                              # Root: ~15k chars (generic MCP, architecture, publishing)
├── packages/
│   ├── core/
│   │   └── CLAUDE.md                      # Core package specifics
│   ├── powerplatform/
│   │   └── CLAUDE.md                      # Shared PowerPlatform guidance (THE source)
│   ├── powerplatform-customization/
│   │   └── CLAUDE.md                      # Symlink → ../powerplatform/CLAUDE.md
│   ├── powerplatform-data/
│   │   └── CLAUDE.md                      # Symlink → ../powerplatform/CLAUDE.md
│   ├── azure-devops/
│   │   └── CLAUDE.md                      # ADO-specific guidance
│   ├── figma/
│   │   └── CLAUDE.md                      # Figma-specific guidance
│   ├── application-insights/
│   │   └── CLAUDE.md                      # App Insights-specific guidance
│   ├── log-analytics/
│   │   └── CLAUDE.md                      # Log Analytics-specific guidance
│   ├── azure-sql/
│   │   └── CLAUDE.md                      # Azure SQL-specific guidance
│   ├── service-bus/
│   │   └── CLAUDE.md                      # Service Bus-specific guidance
│   ├── sharepoint/
│   │   └── CLAUDE.md                      # SharePoint-specific guidance
│   ├── github-enterprise/
│   │   └── CLAUDE.md                      # GitHub Enterprise-specific guidance
│   ├── azure-b2c/
│   │   └── CLAUDE.md                      # Azure B2C-specific guidance
│   └── meta/
│       └── CLAUDE.md                      # Meta package specifics
```

## Content Distribution

### Root CLAUDE.md (~15k chars target)

Keep only generic, cross-cutting concerns:

| Section | Keep/Move | Reason |
|---------|-----------|--------|
| Project Overview | Keep (trim) | High-level only |
| Release Notes Instructions | Keep | Applies to all |
| Build and Development Commands | Keep | Universal |
| Development Approach | Keep | Universal |
| Security: Preventing Secret Leaks | Keep | Universal |
| Monorepo Architecture Overview | Keep (trim) | Reference only, details to packages |
| PowerPlatform Security Split | Move | → `packages/powerplatform/CLAUDE.md` |
| Core Package details | Move | → `packages/core/CLAUDE.md` |
| Package Dependencies & Build | Keep (trim) | Universal workflow |
| Docker Distribution | Keep (brief) | Universal |
| Integration Technical Docs links | Keep | Just links |
| Documentation Structure | Keep | Universal standards |
| Adding New Integration | Keep | Universal workflow |
| Adding Features checklist | Keep | Universal workflow |
| Release Notes workflow | Keep | Universal |
| Architecture (Two-Layer) | Keep (brief) | High-level only |
| Service Layer list | Move | Details → package CLAUDE.md files |
| Key Design Patterns | Keep | Universal patterns |
| File Size Management | Keep | Universal |
| MCP Protocol Requirements | Keep | Critical, universal |
| Environment Configuration | Move | → package CLAUDE.md files |
| Documentation Update Checklist | Keep | Universal |
| Publishing | Keep | Universal workflow |
| TypeScript Configuration | Keep | Universal |

### packages/powerplatform/CLAUDE.md (~8k chars)

Shared by all 3 PowerPlatform packages:

```markdown
# PowerPlatform Package Guide

This guide applies to all PowerPlatform packages:
- `@mcp-consultant-tools/powerplatform` (read-only)
- `@mcp-consultant-tools/powerplatform-customization` (schema changes)
- `@mcp-consultant-tools/powerplatform-data` (data CRUD)

## Security-Focused Split (v16)

[Move entire section from root CLAUDE.md]

## Environment Configuration

- POWERPLATFORM_URL
- POWERPLATFORM_CLIENT_ID
- POWERPLATFORM_CLIENT_SECRET
- POWERPLATFORM_TENANT_ID
- POWERPLATFORM_DEFAULT_SOLUTION

## Test Environment

**Safe test env:** `https://mcptests.crm4.dynamics.com`
- Dedicated for CRM customization development
- Safe for all CRUD and schema operations
- Never use client environments unless instructed

## Service Architecture

[Move PowerPlatformService description]
[Reference to docs/technical/POWERPLATFORM_TECHNICAL.md for details]

## Common Patterns

- Entity metadata queries
- Plugin deployment workflow
- Workflow/Flow documentation
- Best practices validation

## Package-Specific Notes

### powerplatform (read-only)
- 41 tools, 11 prompts
- Production-safe
- No write operations

### powerplatform-customization
- 59 tools, 2 prompts
- Schema changes only
- Dev/config environments only

### powerplatform-data
- 8 tools, 0 prompts
- Data CRUD operations
- Operational use
```

### packages/azure-devops/CLAUDE.md (~3k chars)

```markdown
# Azure DevOps Package Guide

## Environment Configuration

- AZUREDEVOPS_ORGANIZATION
- AZUREDEVOPS_PAT
- AZUREDEVOPS_PROJECTS
- AZUREDEVOPS_API_VERSION
- AZUREDEVOPS_ENABLE_WORK_ITEM_WRITE
- AZUREDEVOPS_ENABLE_WORK_ITEM_DELETE
- AZUREDEVOPS_ENABLE_WIKI_WRITE

## Key Implementation Details

### Wiki Path Conversion
[Move from root or reference technical guide]

### String Replacement Tool
[Reference to docs/technical/AZURE_DEVOPS_TECHNICAL.md]

### Work Item WIQL Queries
[Brief patterns]

## Test Environment

No pre-configured test environment. Ask user before using any ADO tools.
```

### Other Package CLAUDE.md Files (~1-2k chars each)

Smaller packages get concise files:

```markdown
# [Package Name] Package Guide

## Environment Configuration
[List env vars]

## Key Patterns
[Brief implementation notes]

## Test Environment
[Safe env or "ask user"]

## Reference
See [docs/technical/X_TECHNICAL.md] for detailed implementation.
```

## Implementation Steps

### Phase 1: Create Package CLAUDE.md Files

1. [ ] Create `packages/powerplatform/CLAUDE.md` with shared PP content
2. [ ] Create symlinks for powerplatform-customization and powerplatform-data:
   ```bash
   cd packages/powerplatform-customization
   ln -s ../powerplatform/CLAUDE.md CLAUDE.md

   cd packages/powerplatform-data
   ln -s ../powerplatform/CLAUDE.md CLAUDE.md
   ```
3. [ ] Create `packages/azure-devops/CLAUDE.md`
4. [ ] Create `packages/core/CLAUDE.md`
5. [ ] Create remaining package CLAUDE.md files (figma, app-insights, etc.)

### Phase 2: Trim Root CLAUDE.md

1. [ ] Move PowerPlatform Security Split section → packages/powerplatform/CLAUDE.md
2. [ ] Move Environment Configuration sections → respective package files
3. [ ] Move Service Layer details → respective package files
4. [ ] Trim Architecture section to high-level overview only
5. [ ] Keep all universal workflows (publishing, docs, dev approach)
6. [ ] Verify root file is ~15k chars

### Phase 3: Verify Symlinks Work

1. [ ] Test that Claude Code reads symlinked CLAUDE.md when in powerplatform-customization
2. [ ] Test that Claude Code reads symlinked CLAUDE.md when in powerplatform-data
3. [ ] Verify no broken references

### Phase 4: Update References

1. [ ] Update any docs that reference CLAUDE.md structure
2. [ ] Add note to root CLAUDE.md about package-specific files

## Rollback Plan

If symlinks don't work as expected:
- Convert symlinks to actual files with `"See packages/powerplatform/CLAUDE.md for shared guidance"` header
- Duplicate critical content if needed

## Success Criteria

- [ ] Root CLAUDE.md under 20k characters
- [ ] Package-specific guidance only loaded when working in that package
- [ ] PowerPlatform symlinks work correctly
- [ ] No broken references or missing context
- [ ] All packages have appropriate CLAUDE.md files

## Character Budget

| File | Target | Content |
|------|--------|---------|
| Root CLAUDE.md | ~15k | Universal workflows, architecture overview |
| packages/powerplatform/CLAUDE.md | ~8k | Shared PP guidance, all 3 packages |
| packages/azure-devops/CLAUDE.md | ~3k | ADO-specific |
| packages/core/CLAUDE.md | ~2k | Core utilities |
| Other packages | ~1-2k each | Brief, package-specific |

**Total if all loaded:** ~35k (but only relevant files loaded per context)
**Typical working context:** ~18-23k (root + 1 package)

## Notes

- Symlinks chosen over duplication to ensure single source of truth for PowerPlatform
- Each package CLAUDE.md should reference its technical guide for deep details
- Test environment info goes in package files, not root
- Keep root focused on "how to work in this repo" not "how this integration works"
