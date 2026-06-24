---
description: Fetch FigJam section data and store locally as markdown
---

Immediately spawn the `figma-retrieval-summariser` subagent using the Task tool with the following prompt:

```
Fetch and analyze this FigJam section: $ARGUMENTS

After retrieving the data, use the `figma-local-storage` skill (via the Skill tool) to store the results locally as markdown.
```

Do NOT process this yourself - delegate entirely to the subagent.