<!-- FOR THE HUMAN: Read this before running the prompt. The agent ignores this section. -->

# When to use this prompt

This prompt converts a Markdown document into XML-tagged structure. It does not change content — it reorganizes how sections, rules, and examples are delimited so that an LLM can parse them more reliably.

**Use it when your document has:**

- Many rules with variations (e.g., field-type handling where each type has different behavior)
- Input/output examples that need to stay paired together
- Anti-patterns or "don't do this" sections alongside the correct approach
- Type mappings, conversion tables, or reference data that gets looked up during execution
- Templates or JSON structures the agent is expected to copy verbatim
- Appendixes or "see section X" cross-references that force the agent to jump around
- More than ~50 distinct rules, constraints, or instructions

These are the documents where plain Markdown headings and bullets start to blur together — the agent loses track of which rule applies to which scenario, or silently drops a constraint buried in a long list.

**Don't use it when:**

- The document is short (under ~50 rules or a couple of pages)
- It's mostly prose or narrative explanation
- Standard Markdown headers and bullet lists already make the structure obvious
- The document is a CLAUDE.md or settings file that's already concise

Adding XML tags to a simple document just creates noise. The overhead only pays off when the document is complex enough that structure genuinely helps retrieval and adherence.

**After running it:** Review the output. The agent preserves all content but you should verify nothing was accidentally dropped, especially in code blocks and JSON templates.

---

Convert this markdown document to use XML tags for structure while keeping all content intact.

<conversion-rules>

<principles>
- XML tags provide section boundaries and hierarchy. Markdown handles formatting within sections (tables,
bold, lists, code blocks).
- Every rule, example, template, anti-pattern, and instruction must be preserved exactly. Do not omit,
rephrase, or "simplify" any rule — even if it seems obvious. These exist because of past mistakes.
- Do not invent new rules or add commentary that wasn't in the original.
</principles>

<tag-naming>
- Use lowercase, hyphenated tag names that describe the content semantically: <field-type-rules>,
<columns-to-ignore>, <anti-patterns>, not generic names like <section-1> or <content>.
- Use name="" attributes to distinguish siblings of the same type: <rule name="no-guessing">, <example
name="with-sync">, <template name="table-endpoint">.
- Use applies-to="" attributes where a rule/template targets a specific scenario: <field-type-rule
name="IsMoneyType" applies-to="Currency fields">.
- Use priority="" only where a rule is genuinely critical: <rule name="field-name-collision"
priority="high">.
</tag-naming>

<what-to-wrap>
- Major sections → top-level tags (<goal>, <steps>, <rules>, <post-processing>)
- Repeated patterns with variations → parent tag with named children (<field-type-rules> containing
multiple <field-type-rule>)
- Examples with input/output pairs → <example> with nested <input> and <expected-output>
- Anti-patterns / common mistakes → <anti-patterns> with <anti-pattern name="..."> children, errors marked
with inline // ERROR: comments
- Reference data (type mappings, ignore lists) → self-contained named tags (<type-conversion-table>,
<columns-to-ignore>)
- Templates/structures to be copied → <template> tags inside the rule they belong to
</what-to-wrap>

<what-not-to-wrap>
- Individual lines of prose within a section (don't micro-tag every sentence)
- Markdown tables (they're already structured)
- Code blocks / JSON examples (already delimited by ```)
- Short bullet lists within a section
</what-not-to-wrap>

<dissolve-appendixes>
If the document has an "Appendix" section that is referenced from elsewhere (e.g. "see Appendix - Lookup
Instructions"), move that content inline to where it's actually used and wrap it in a named tag. Eliminate
"see section below with heading: ..." cross-references entirely. The XML structure itself makes the
relationship explicit.
</dissolve-appendixes>

<preserve-exactly>
- All JSON templates and code blocks (content unchanged, just wrapped in appropriate tags)
- All rules and constraints (word-for-word where possible)
- All examples including input data and expected output
- All ignore/exclusion lists
- Conversion/mapping tables
</preserve-exactly>

</conversion-rules>

Apply these rules to the document below. Output the full converted document.