# PRD: Semantic FigJam Data Extraction Tool

**Status:** Draft
**Author:** Claude Code
**Created:** 2026-01-11
**MCP Server:** ASSURANCE-figma

---

## 1. Executive Summary

Add a new tool to the ASSURANCE-figma MCP server that extracts semantically meaningful data from FigJam boards while discarding visual/positional information. This enables efficient change detection between fetches by producing a normalized, diff-friendly output structure.

### Problem Statement

When re-fetching FigJam sections to check for updates, the current `get-figma-data` tool returns positional data (x, y, width, height, etc.) that creates noisy diffs. Moving a sticky note 50 pixels registers as a change, even though the semantic content is identical.

### Solution

A new tool (`get-figma-semantic-extract`) that:
- Preserves text content, connectors, and section groupings
- Discards all positional, styling, and layout data
- Categorizes sticky notes by color (blocker, TBD, investigation, etc.)
- Extracts ADO user story references
- Returns a normalized structure optimized for diffing

---

## 2. Goals & Non-Goals

### Goals

1. **Meaningful diffs** - Changes to output reflect real content changes only
2. **Reduced token usage** - Smaller payload for LLM processing
3. **Consistent structure** - Deterministic output for the same input
4. **Preserve relationships** - Connectors and section groupings are retained
5. **Extract metadata** - ADO story IDs, component types, sticky categories

### Non-Goals

- Replacing `get-figma-data` (existing tool remains for full data needs)
- Visual rendering or preview generation
- Handling Figma design files (optimized for FigJam boards)
- Real-time sync or webhooks

---

## 3. Current State

### Existing Tool: `get-figma-data`

```typescript
// Current parameters
{
  fileKey: string;           // Required
  nodeId?: string;           // Optional - fetch specific node
  depth?: number;            // Tree traversal limit
  excludeStyles?: boolean;   // Remove styling info (default: true)
  simplifyConnectors?: boolean;      // Simplify connector nodes (default: true)
  simplifyComponentInstances?: boolean; // Keep componentId only (default: true)
  tablesToMarkdown?: boolean;        // Convert tables to markdown (default: true)
  extractors?: string[];     // Override extractors: layout, text, visuals, component
}
```

**Current simplifyConnectors output:**
```json
{
  "id": "350:1234",
  "type": "CONNECTOR",
  "startNodeId": "350:100",
  "endNodeId": "350:200",
  "text": "optional label"
}
```

This is good but still embedded in a tree with positional nodes.

---

## 4. Proposed Solution

### New Tool: `get-figma-semantic-extract`

A purpose-built tool that returns only semantically meaningful data.

### 4.1 API Design

```typescript
// Tool parameters
{
  fileKey: string;           // Required - Figma file key
  nodeId?: string;           // Optional - specific node(s) to fetch
  stickyColorMap?: Record<string, string>; // Optional - override default color→category mapping
  storyIdPattern?: string;   // Optional - regex for extracting story IDs (default: ADO pattern)
}

// Response
{
  success: boolean;
  data: SemanticExtract;
  meta: {
    fetchedAt: string;       // ISO timestamp
    nodeCount: number;       // Total nodes processed
    nodesDropped: number;    // Nodes filtered out (decorative, positional-only)
  }
}
```

### 4.2 Output Schema

```typescript
interface SemanticExtract {
  fileKey: string;
  nodeId: string | null;     // null if full file
  title: string;             // Section/frame name or file name
  fetchedAt: string;         // ISO timestamp

  sections: Section[];
  connectors: Connector[];
  userStories: UserStoryRef[];

  // Flat lists for quick access
  allStickies: StickyNote[];
  allComponents: Component[];
}

interface Section {
  id: string;                // Figma node ID
  name: string;              // Section/frame name
  stickies: StickyNote[];
  components: Component[];
  textNodes: TextNode[];
  subsections: Section[];    // Nested sections/frames
}

interface StickyNote {
  id: string;
  category: StickyCategory;  // Derived from color
  text: string;
  parentSectionId: string;
  authorName?: string;       // If available from Figma
}

type StickyCategory =
  | 'blocker'           // Pink/Red - needs client input
  | 'tbd'               // Purple - questions, non-blocking
  | 'assurance-investigation'  // Blue - internal investigation needed
  | 'done'              // Green - completed
  | 'info'              // Yellow - informational
  | 'note'              // Gray/Other - general notes
  | 'unknown';          // Unrecognized color

interface Component {
  id: string;
  type: string;              // INSTANCE, FRAME, etc.
  name: string;              // Component name
  text: string;              // Concatenated text content
  parentSectionId: string;
  componentId?: string;      // For instances - the master component ID
  properties?: Record<string, string>; // Component properties/variants
}

interface TextNode {
  id: string;
  text: string;
  parentSectionId: string;
}

interface Connector {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  fromNodeName?: string;     // Resolved name for readability
  toNodeName?: string;       // Resolved name for readability
  label?: string;            // Connector text/label
}

interface UserStoryRef {
  id: number;                // ADO work item ID
  foundIn: string[];         // Node IDs where this reference was found
  contexts: string[];        // Surrounding text/component names
}
```

---

## 5. Implementation Details

### 5.1 Sticky Note Color Mapping

FigJam sticky notes use specific fill colors. Map these to semantic categories:

```typescript
const DEFAULT_STICKY_COLOR_MAP: Record<string, StickyCategory> = {
  // Pink/Red - Blockers (need client input)
  '#FF8B8B': 'blocker',
  '#FFAFA3': 'blocker',
  '#F24E1E': 'blocker',

  // Purple - TBD (questions, non-blocking)
  '#D9B8FF': 'tbd',
  '#B8A1D4': 'tbd',
  '#9747FF': 'tbd',

  // Blue - SI Investigation
  '#80CAFF': 'assurance-investigation',
  '#A1C4FD': 'assurance-investigation',
  '#0D99FF': 'assurance-investigation',

  // Green - Done/Completed
  '#85E0A3': 'done',
  '#A1E4B8': 'done',
  '#14AE5C': 'done',

  // Yellow - Info/Notes
  '#FFD966': 'info',
  '#FFC700': 'info',
  '#FFEB3B': 'info',

  // Gray - General notes
  '#E6E6E6': 'note',
  '#D9D9D9': 'note',
  '#B3B3B3': 'note',
};

function categorizeSticky(fills: Fill[]): StickyCategory {
  const primaryFill = fills.find(f => f.type === 'SOLID');
  if (!primaryFill?.color) return 'unknown';

  const hex = rgbToHex(primaryFill.color);

  // Exact match
  if (DEFAULT_STICKY_COLOR_MAP[hex]) {
    return DEFAULT_STICKY_COLOR_MAP[hex];
  }

  // Fuzzy match - find closest color
  return findClosestCategory(hex) || 'unknown';
}
```

**Note:** Colors should be validated against actual FigJam sticky colors during implementation. The color picker in FigJam may produce slight variations.

### 5.2 Section/Grouping Logic

FigJam uses SECTION and FRAME nodes for grouping. The extraction should:

1. Identify all SECTION and FRAME nodes as potential grouping containers
2. Build a hierarchy based on parent-child relationships (not position)
3. Assign each content node (sticky, component, text) to its nearest section ancestor
4. Handle ungrouped nodes by creating a virtual "root" section

```typescript
function buildSectionHierarchy(nodes: FigmaNode[]): Section[] {
  const sectionTypes = ['SECTION', 'FRAME'];
  const sections = new Map<string, Section>();

  // First pass: identify all sections
  for (const node of nodes) {
    if (sectionTypes.includes(node.type)) {
      sections.set(node.id, {
        id: node.id,
        name: node.name,
        stickies: [],
        components: [],
        textNodes: [],
        subsections: [],
      });
    }
  }

  // Second pass: assign content to sections based on parent chain
  for (const node of nodes) {
    const parentSection = findNearestSectionAncestor(node, sections);
    if (parentSection) {
      assignToSection(node, parentSection);
    }
  }

  // Third pass: build subsection hierarchy
  // (sections nested within other sections)
  return buildNestedStructure(sections);
}
```

### 5.3 Connector Extraction

Connectors represent logical relationships and must be preserved:

```typescript
interface RawConnector {
  id: string;
  type: 'CONNECTOR';
  connectorStart?: { endpointNodeId: string };
  connectorEnd?: { endpointNodeId: string };
  characters?: string;  // Label text
}

function extractConnectors(
  nodes: FigmaNode[],
  nodeNameMap: Map<string, string>
): Connector[] {
  return nodes
    .filter(n => n.type === 'CONNECTOR')
    .map(connector => ({
      id: connector.id,
      fromNodeId: connector.connectorStart?.endpointNodeId || '',
      toNodeId: connector.connectorEnd?.endpointNodeId || '',
      fromNodeName: nodeNameMap.get(connector.connectorStart?.endpointNodeId),
      toNodeName: nodeNameMap.get(connector.connectorEnd?.endpointNodeId),
      label: connector.characters?.trim() || undefined,
    }))
    .filter(c => c.fromNodeId && c.toNodeId);  // Only valid connections
}
```

### 5.4 User Story ID Extraction

Extract ADO work item references from text content:

```typescript
const DEFAULT_STORY_PATTERN = /\b(?:US|Story|Task|Bug)?[#:\s]*(\d{3,5})\b/gi;

function extractUserStories(
  nodes: FigmaNode[],
  pattern: RegExp = DEFAULT_STORY_PATTERN
): UserStoryRef[] {
  const storyMap = new Map<number, UserStoryRef>();

  for (const node of nodes) {
    const text = extractAllText(node);
    const matches = text.matchAll(pattern);

    for (const match of matches) {
      const id = parseInt(match[1], 10);
      if (id < 100 || id > 99999) continue;  // Sanity check

      if (!storyMap.has(id)) {
        storyMap.set(id, { id, foundIn: [], contexts: [] });
      }

      const ref = storyMap.get(id)!;
      ref.foundIn.push(node.id);
      ref.contexts.push(getContextSnippet(node, match.index));
    }
  }

  return Array.from(storyMap.values())
    .sort((a, b) => a.id - b.id);
}

function getContextSnippet(node: FigmaNode, matchIndex: number): string {
  // Return node name or surrounding text (max 100 chars)
  return node.name || extractAllText(node).slice(
    Math.max(0, matchIndex - 50),
    matchIndex + 50
  ).trim();
}
```

### 5.5 Fields to Discard

The following properties should be explicitly dropped:

```typescript
const PROPERTIES_TO_DROP = [
  // Positional
  'x', 'y', 'width', 'height',
  'absoluteTransform', 'absoluteBoundingBox', 'relativeTransform',
  'size', 'rotation', 'layoutAlign', 'layoutGrow',
  'constraints', 'layoutMode', 'layoutWrap',
  'primaryAxisSizingMode', 'counterAxisSizingMode',
  'primaryAxisAlignItems', 'counterAxisAlignItems',
  'paddingLeft', 'paddingRight', 'paddingTop', 'paddingBottom',
  'itemSpacing', 'counterAxisSpacing',

  // Styling
  'fills', 'strokes', 'strokeWeight', 'strokeAlign',
  'effects', 'blendMode', 'opacity', 'cornerRadius',
  'rectangleCornerRadii', 'backgroundColor',

  // Visual
  'visible', 'locked', 'clipsContent',
  'arcData', 'pointCount',

  // Metadata (keep only what's needed)
  'prototypeStartNodeID', 'flowStartingPoints',
  'exportSettings', 'preserveRatio', 'layoutGrids',
];
```

**Exception:** `fills` is read for sticky note categorization, then discarded.

---

## 6. Example Input/Output

### Input (simplified raw Figma data)

```json
{
  "id": "350:4676",
  "name": "myNEU - Cancellation Form",
  "type": "SECTION",
  "children": [
    {
      "id": "350:4680",
      "type": "STICKY_NOTE",
      "name": "Sticky",
      "characters": "CRM to handle donating to trust fund - NEU to confirm",
      "fills": [{"type": "SOLID", "color": {"r": 1, "g": 0.55, "b": 0.55}}],
      "x": 1234,
      "y": 567
    },
    {
      "id": "350:4700",
      "type": "INSTANCE",
      "name": "ADO User Story",
      "componentProperties": {
        "ID#2140:0": {"value": "787"},
        "Title#2140:9": {"value": "WEB | Cancellation Journey"}
      },
      "x": 2000,
      "y": 800
    },
    {
      "id": "350:4750",
      "type": "CONNECTOR",
      "connectorStart": {"endpointNodeId": "350:4700"},
      "connectorEnd": {"endpointNodeId": "350:4800"},
      "characters": "triggers"
    }
  ]
}
```

### Output (semantic extract)

```json
{
  "fileKey": "vODUpENzSAz2THhumyTuOk",
  "nodeId": "350:4676",
  "title": "myNEU - Cancellation Form",
  "fetchedAt": "2026-01-11T14:30:00Z",

  "sections": [
    {
      "id": "350:4676",
      "name": "myNEU - Cancellation Form",
      "stickies": [
        {
          "id": "350:4680",
          "category": "blocker",
          "text": "CRM to handle donating to trust fund - NEU to confirm",
          "parentSectionId": "350:4676"
        }
      ],
      "components": [
        {
          "id": "350:4700",
          "type": "INSTANCE",
          "name": "ADO User Story",
          "text": "787 - WEB | Cancellation Journey",
          "parentSectionId": "350:4676",
          "componentId": "2140:0",
          "properties": {
            "ID": "787",
            "Title": "WEB | Cancellation Journey"
          }
        }
      ],
      "textNodes": [],
      "subsections": []
    }
  ],

  "connectors": [
    {
      "id": "350:4750",
      "fromNodeId": "350:4700",
      "toNodeId": "350:4800",
      "fromNodeName": "ADO User Story",
      "toNodeName": "API Endpoint",
      "label": "triggers"
    }
  ],

  "userStories": [
    {
      "id": 787,
      "foundIn": ["350:4700"],
      "contexts": ["WEB | Cancellation Journey"]
    }
  ],

  "allStickies": [
    {
      "id": "350:4680",
      "category": "blocker",
      "text": "CRM to handle donating to trust fund - NEU to confirm",
      "parentSectionId": "350:4676"
    }
  ],

  "allComponents": [
    {
      "id": "350:4700",
      "type": "INSTANCE",
      "name": "ADO User Story",
      "text": "787 - WEB | Cancellation Journey",
      "parentSectionId": "350:4676",
      "componentId": "2140:0",
      "properties": {
        "ID": "787",
        "Title": "WEB | Cancellation Journey"
      }
    }
  ]
}
```

---

## 7. Diff Example

### Scenario: User moves sticky, edits another, adds connector

**Before:**
```yaml
stickies:
  - id: "350:4680"
    category: blocker
    text: "CRM to handle donating to trust fund - NEU to confirm"
  - id: "350:4690"
    category: tbd
    text: "Payment handling TBD"
connectors: []
```

**After (with positional changes ignored):**
```yaml
stickies:
  - id: "350:4680"
    category: blocker
    text: "CRM to handle donating to trust fund - NEU to confirm"  # unchanged
  - id: "350:4690"
    category: done  # CHANGED: was 'tbd'
    text: "Payment handling - use Stripe"  # CHANGED: text updated
connectors:
  - id: "350:4800"  # ADDED
    fromNodeId: "350:4690"
    toNodeId: "350:4700"
    label: "implements"
```

**Git diff shows only meaningful changes:**
```diff
  stickies:
    - id: "350:4680"
      category: blocker
      text: "CRM to handle donating to trust fund - NEU to confirm"
    - id: "350:4690"
-     category: tbd
-     text: "Payment handling TBD"
+     category: done
+     text: "Payment handling - use Stripe"
- connectors: []
+ connectors:
+   - id: "350:4800"
+     fromNodeId: "350:4690"
+     toNodeId: "350:4700"
+     label: "implements"
```

---

## 8. Integration with Existing Workflow

### 8.1 Claude Code Skill Updates

Update `figma-retrieval-summariser` to:

1. Call `get-figma-semantic-extract` instead of `get-figma-data`
2. Store both:
   - `{section-name}.md` - Human-readable summary (existing)
   - `{section-name}.yaml` - Semantic extract for diffing (new)
3. On re-fetch, compare YAML files to highlight changes

### 8.2 Local Storage Structure

```
docs/figma/
├── index.yaml              # Index of all fetched sections
├── sections/
│   ├── 01-cancellation-form.md      # Human summary
│   ├── 01-cancellation-form.yaml    # Semantic extract
│   ├── 02-sustentation-design.md
│   ├── 02-sustentation-design.yaml
│   └── ...
└── history/                # Optional: previous versions for comparison
    └── 01-cancellation-form/
        ├── 2026-01-10.yaml
        └── 2026-01-11.yaml
```

### 8.3 Comparison Workflow

```bash
# Compare current extract with previous
diff docs/figma/sections/01-cancellation-form.yaml \
     docs/figma/history/01-cancellation-form/2026-01-10.yaml
```

Or via Claude Code:
```
User: Check if the cancellation form FigJam has changed since last fetch
Claude: [Fetches new extract, compares with stored YAML, reports differences]
```

---

## 9. Testing Strategy

### 9.1 Unit Tests

| Test Case | Description |
|-----------|-------------|
| `test_sticky_color_mapping` | Verify all standard FigJam colors map correctly |
| `test_section_hierarchy` | Nested sections produce correct parent-child structure |
| `test_connector_extraction` | Connectors preserve from/to relationships |
| `test_story_extraction` | ADO IDs extracted from various formats (US787, #787, Story 787) |
| `test_position_ignored` | Moving nodes doesn't change output hash |
| `test_content_change_detected` | Text edits produce different output |

### 9.2 Integration Tests

| Test Case | Description |
|-----------|-------------|
| `test_real_figjam_board` | Fetch known FigJam board, verify structure |
| `test_diff_detection` | Modify board, re-fetch, verify diff is meaningful |
| `test_large_board_performance` | Ensure reasonable performance on large boards |

### 9.3 Manual Validation

1. Fetch a FigJam section
2. Move several stickies around (no content changes)
3. Re-fetch and verify output is identical
4. Edit one sticky's text
5. Re-fetch and verify only that change appears in diff

---

## 10. Implementation Checklist

### Phase 1: Core Tool
- [ ] Add `get-figma-semantic-extract` tool to ASSURANCE-figma MCP server
- [ ] Implement sticky color → category mapping
- [ ] Implement section hierarchy builder
- [ ] Implement connector extraction
- [ ] Implement user story ID extraction
- [ ] Add unit tests for all extraction functions

### Phase 2: Integration
- [ ] Update `figma-retrieval-summariser` skill to use new tool
- [ ] Add YAML output alongside markdown summaries
- [ ] Update `figma-local-storage` skill for dual-file storage
- [ ] Add comparison/diff helper function

### Phase 3: Enhancements
- [ ] Add `stickyColorMap` parameter for custom mappings
- [ ] Add `storyIdPattern` parameter for custom ID formats
- [ ] Optional: Add history tracking for automatic versioning
- [ ] Optional: Add change summary generation (natural language diff)

---

## 11. Open Questions

1. **Color accuracy**: Need to validate exact hex values for FigJam sticky colors - may vary by theme or be slightly different than documented
2. **Component properties**: FigJam components have varying property structures - need to handle gracefully
3. **Large boards**: Should there be pagination or depth limits for very large boards?
4. **Caching**: Should the MCP server cache semantic extracts to avoid re-processing unchanged data?

---

## 12. Success Metrics

| Metric | Target |
|--------|--------|
| Meaningful diff accuracy | 100% of content changes detected |
| False positive rate | 0% (no diffs from positional changes only) |
| Payload size reduction | >80% smaller than full `get-figma-data` output |
| Processing time | <2s for typical FigJam section |

---

## Appendix A: FigJam Node Types Reference

| Node Type | Contains Meaningful Data | Notes |
|-----------|-------------------------|-------|
| SECTION | Name, children | Primary grouping |
| FRAME | Name, children | Secondary grouping |
| STICKY_NOTE | Text, fill color | Categorize by color |
| SHAPE_WITH_TEXT | Text | Extract text |
| TEXT | Characters | Extract text |
| CONNECTOR | Start/end nodes, label | Preserve relationships |
| INSTANCE | Component ID, properties | Extract properties |
| WIDGET | Widget data | May contain structured data |

---

## Appendix B: Default Color Map Visual Reference

| Category | Color Name | Hex | Usage |
|----------|------------|-----|-------|
| Blocker | Pink | `#FFAFA3` | Needs client input before implementation |
| Blocker | Red | `#F24E1E` | Critical blocker |
| TBD | Purple | `#D9B8FF` | Questions, non-blocking |
| SI Investigation | Blue | `#80CAFF` | Internal investigation needed |
| Done | Green | `#85E0A3` | Completed items |
| Info | Yellow | `#FFD966` | Informational notes |
| Note | Gray | `#E6E6E6` | General notes |
