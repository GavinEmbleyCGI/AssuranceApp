# Advanced Tool Use Recommendations

**Source:** [Anthropic Engineering - Advanced Tool Use](https://www.anthropic.com/engineering/advanced-tool-use)
**Date:** 2026-01-16
**Status:** Research / Recommendations (no code changes yet)

## Summary

Anthropic released three beta features for advanced tool use. This document analyzes their applicability to our MCP servers.

| Feature | Applicability | Priority | Effort |
|---------|--------------|----------|--------|
| Tool Use Examples | **MUST implement** | High | Medium |
| Tool Search Tool | Should consider | Medium | Low (client-side) |
| Programmatic Tool Calling | Nice to have | Low | Medium |

---

## 1. Tool Use Examples — MUST Implement

### Why This Matters

The article reports **accuracy improved from 72% to 90%** on complex parameter handling when examples are provided. This directly addresses issues we see with:

- WIQL queries (complex syntax, field references)
- JSON Patch operations for work item updates
- OData filter syntax for Dataverse queries
- Lookup field formatting (`@odata.bind` syntax)
- Wiki path conventions

### Current State

Our tools define parameters with Zod schemas and `.describe()` strings but **do not include usage examples**. The MCP SDK supports examples, but we're not using them.

### Recommendation

Add 1-3 concrete examples to tools with:
- Complex or domain-specific syntax
- Multiple optional parameters
- Common usage patterns that aren't obvious from the schema

### High-Priority Tools for Examples

#### Azure DevOps Package
| Tool | Why Examples Needed |
|------|---------------------|
| `query-work-items` | WIQL syntax is non-obvious; field paths like `[System.State]` |
| `update-work-item` | JSON Patch operations format |
| `add-work-item-comment` | Markdown formatting in comments |
| `sync-work-item-to-file` | `parentId` vs `workItemIds` usage patterns |
| `sync-tasks-from-file` | NEW TASK format in markdown |

#### PowerPlatform Package
| Tool | Why Examples Needed |
|------|---------------------|
| `query-records` | OData `$filter` syntax, especially for lookups and dates |
| `get-entity-attributes` | Filter combinations (prefix + attributeType) |
| `create-record` | Lookup binding syntax (`@odata.bind`) |
| `update-record` | Partial update patterns, option set values |

#### Example Implementation Pattern

```typescript
server.tool(
  "query-work-items",
  "Query work items using WIQL (Work Item Query Language) in Azure DevOps",
  {
    project: z.string().describe("The project name"),
    wiql: z.string().describe("The WIQL query string"),
    maxResults: z.number().optional().describe("Maximum number of results (default: 200)"),
  },
  async (args) => { /* ... */ },
  {
    // ADD EXAMPLES HERE
    examples: [
      {
        name: "Active bugs assigned to me",
        arguments: {
          project: "MyProject",
          wiql: "SELECT [System.Id], [System.Title], [System.State] FROM WorkItems WHERE [System.WorkItemType] = 'Bug' AND [System.State] = 'Active' AND [System.AssignedTo] = @Me ORDER BY [System.ChangedDate] DESC"
        }
      },
      {
        name: "User stories in current sprint",
        arguments: {
          project: "MyProject",
          wiql: "SELECT [System.Id], [System.Title] FROM WorkItems WHERE [System.WorkItemType] = 'User Story' AND [System.IterationPath] UNDER @CurrentIteration"
        }
      }
    ]
  }
);
```

### Implementation Checklist

- [ ] Audit all tools with complex parameters
- [ ] Add 1-3 examples per tool (following the "minimal, partial, full" pattern from article)
- [ ] Focus examples on ambiguities not obvious from schema
- [ ] Use realistic data, avoid generic placeholders
- [ ] Document example patterns in package CLAUDE.md files

---

## 2. Tool Search Tool — Should Consider

### What It Does

Instead of loading all tool definitions upfront, tools are marked as "discoverable" and only expanded when Claude searches for them. This reduces token consumption by ~85%.

### Why It Matters for Us

Our MCP servers have **150+ tools** across packages:
- PowerPlatform: 41 + 59 + 8 = 108 tools
- Azure DevOps: 28 tools
- Other packages: 10-22 tools each

With the meta package loading everything, tool definitions alone consume significant context.

### Current Limitation

This feature requires:
1. Claude API support (beta header `advanced-tool-use-2025-11-20`)
2. MCP client support for the `defer_loading` flag

**Action Required:** Investigate whether Claude Code / MCP SDK support this feature.

### Recommendations

1. **Immediate:** Ensure all tools have clear, searchable names and descriptions
   - Good: `query-work-items` with description mentioning "WIQL"
   - Bad: Generic names that don't hint at function

2. **Short-term:** Research MCP SDK support for deferred tool loading

3. **Long-term:** If supported, mark rarely-used tools with `defer_loading: true`:
   - Admin operations (delete, deploy)
   - Niche tools (variable groups, plugin deployment)

   Keep frequently-used tools always loaded:
   - `get-configuration`
   - `query-work-items` / `query-records`
   - `get-wiki-page` / `get-work-item`

### Naming Convention Review

Current naming is generally good. Suggested improvements:

| Current | Suggested | Reason |
|---------|-----------|--------|
| `azuredevops-str-replace-wiki-page` | Keep | Descriptive, searchable |
| `get-entity-metadata` | Keep | Clear and standard |
| `check-work-item-markdown` | Keep | Clear purpose |

---

## 3. Programmatic Tool Calling — Nice to Have

### What It Does

Claude writes Python code to orchestrate multiple tool calls, process outputs, and filter data before it enters context. This reduces latency and token usage for multi-step operations.

### Current Impact

This is primarily a **Claude-side capability**, not something we implement in the MCP server. However, we can design tools to be more "programmatically friendly."

### Recommendations

1. **Return structured data consistently**
   - Already doing this (JSON responses)
   - Ensure return formats are documented for programmatic parsing

2. **Consider aggregation tools**
   - Instead of requiring multiple calls, provide tools that batch operations
   - Example: `sync-work-item-to-file` with `parentId` already does this

3. **Document return schemas**
   - Add return type documentation to tool descriptions
   - Helps Claude write correct parsing logic when using programmatic calling

### Example Opportunities

| Scenario | Current | Programmatic-Friendly Alternative |
|----------|---------|----------------------------------|
| Get all PRs with comments | 2 calls per PR | Could add `list-pull-requests-with-threads` |
| Bulk work item update | N calls | Could add batch update endpoint |

**Note:** Only implement if there's demonstrated need. Avoid over-engineering.

---

## 4. Implementation Priority

### Phase 1: Tool Use Examples (High Value, Medium Effort)

1. Identify top 10 most-used tools across packages
2. Add 2-3 examples to each
3. Focus on syntax/format examples (WIQL, OData, JSON Patch)
4. Test with actual Claude sessions to validate improvement

### Phase 2: Naming/Description Audit (Low Effort)

1. Review all tool names for searchability
2. Ensure descriptions include key terms users might search for
3. Add domain-specific terms (e.g., "Dataverse", "WIQL", "OData")

### Phase 3: Research Deferred Loading (Investigation)

1. Check MCP SDK changelog for `defer_loading` support
2. Test with Claude Code if available
3. If supported, create migration plan for rarely-used tools

---

## 5. Metrics to Track

After implementing examples:

- **Accuracy:** Do tools get called with correct parameters more often?
- **Retries:** Are there fewer "invalid parameter" errors?
- **User satisfaction:** Do users report less confusion with complex tools?

---

## References

- [Anthropic Engineering - Advanced Tool Use](https://www.anthropic.com/engineering/advanced-tool-use)
- [MCP SDK Documentation](https://modelcontextprotocol.io/)
- Beta header: `advanced-tool-use-2025-11-20`
