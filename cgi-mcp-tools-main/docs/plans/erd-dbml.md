# ERD/DBML Generation Tool Plan

## Overview

A new MCP tool for the `powerplatform-readonly` package that generates DBML (Database Markup Language) schema diagrams from Dynamics CRM/Dataverse entities. This enables agents to quickly understand and visualize entity relationships.

## DBML Output Format

```dbml
Table assurance_directdebit {
    assurance_directdebitid uniqueidentifier [pk]
    assurance_directdebitauddisfileid lookup
}
Ref: assurance_directdebit.assurance_directdebitauddisfileid > assurance_directdebitfile.assurance_directdebitfileid
```

Key elements:
- `Table {entity_logical_name}` - Table definition
- `{column_logical_name} {type}` - Column with data type
- `[pk]` - Primary key marker
- `Ref: {child}.{fk_column} > {parent}.{pk_column}` - Foreign key relationships

---

## Tool Specification

### Tool Name
`generate-dbml-schema`

### Description
Generates DBML (Database Markup Language) schema from Dataverse entities. Accepts one or more solution unique names, an explicit list of entity logical names, or any combination of both. All sources are merged and deduplicated. Returns DBML text that can be used with dbdiagram.io or other DBML-compatible tools.

### Input Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `solutions` | string[] | No* | One or more solution unique names to extract entities from |
| `entities` | string[] | No* | Explicit list of entity logical names |
| `includeSystemColumns` | boolean | No | Include system columns like createdon, modifiedon (default: false) |
| `includeStateStatus` | boolean | No | Include statecode/statuscode columns (default: false) |
| `prefix` | string | No | Only include columns matching this prefix (e.g., 'assurance_') |
| `depth` | number | No | Relationship traversal depth for discovering related entities (default: 0 = no traversal) |
| `includePolymorphicLookups` | boolean | No | Include Customer/Owner/PartyList lookups (default: true) |

*At least one of `solutions` or `entities` must be provided. They can be combined - entities from all sources are merged and deduplicated.

**Flexible Input Examples:**
- Single solution: `{ "solutions": ["DirectDebitCore"] }`
- Multiple solutions: `{ "solutions": ["DirectDebitCore", "DonationsCore"] }`
- Entity list only: `{ "entities": ["assurance_directdebit", "assurance_donation"] }`
- Combined: `{ "solutions": ["DirectDebitCore"], "entities": ["account", "contact"] }`

### Output

```typescript
interface DbmlOutput {
  dbml: string;           // The complete DBML schema text
  diagramUrl: string;     // Auto-generated dbdiagram.io URL (clickable!)
  entityCount: number;    // Number of entities included
  relationshipCount: number; // Number of relationships found
  entities: string[];     // List of entity logical names included
  sources: {              // Where each entity came from (for debugging)
    [entityName: string]: string; // e.g., "assurance_directdebit": "DirectDebitCore"
  };
  warnings: string[];     // Any warnings (e.g., missing lookup targets)
}
```

**Example output:**
```json
{
  "dbml": "Table assurance_directdebit {...}...",
  "diagramUrl": "https://dbdiagram.io/embed?c=VGFibGUgc2lfZGlyZWN0ZGViaXQgey4uLn0...",
  "entityCount": 10,
  "relationshipCount": 15,
  "entities": ["assurance_directdebit", "assurance_donation", "account", "contact"],
  "sources": {
    "assurance_directdebit": "DirectDebitCore",
    "assurance_donation": "DonationsCore",
    "account": "explicit",
    "contact": "explicit"
  },
  "warnings": []
}
```

### Diagram URL Generation

The tool automatically generates a clickable URL using [dbdiagram.io's DBML-in-Link feature](https://docs.dbdiagram.io/dbml-in-link-diagram/).

**Encoding process:**
```typescript
function generateDiagramUrl(dbml: string): string {
  // 1. UTF-8 encode, then Base64
  const base64 = btoa(unescape(encodeURIComponent(dbml)));
  // 2. URL-encode the Base64
  const encoded = encodeURIComponent(base64);
  // 3. Return full URL
  return `https://dbdiagram.io/embed?c=${encoded}`;
}
```

**URL length warning:** Very large diagrams (50+ entities) may exceed browser URL length limits (~2000-8000 chars depending on browser). For large schemas:
- The tool will include a warning in the `warnings` array
- The `diagramUrl` will be set to `https://dbdiagram.io/d` (manual paste required)
- The full DBML is always available in the `dbml` field for copy/paste

---

## Implementation Architecture

### Phase 1: Core DBML Generation

#### Step 1.1: Entity Discovery

**From Solution:**
```typescript
async function getEntitiesFromSolution(solutionUniqueName: string): Promise<string[]> {
  // Query solutioncomponents where componenttype = 1 (Entity)
  // Join to EntityDefinitions to get logical names
  // Return array of entity logical names
}
```

**API Approach:**
- Use existing `get-solutions` to validate solution exists
- Query: `GET /api/data/v9.2/solutioncomponents?$filter=_solutionid_value eq '{solutionId}' and componenttype eq 1`
- For each component, retrieve entity metadata via `EntityDefinitions(MetadataId)`

#### Step 1.2: Entity Metadata Collection

For each entity, collect:
```typescript
interface EntityInfo {
  logicalName: string;
  primaryIdAttribute: string;  // e.g., 'assurance_directdebitid'
  displayName: string;
  attributes: AttributeInfo[];
}

interface AttributeInfo {
  logicalName: string;
  attributeType: string;       // String, Integer, Lookup, etc.
  isPrimaryId: boolean;
  // For lookups:
  targets?: string[];          // Target entity logical names
  referencedAttribute?: string; // Usually the primary ID of target
}
```

**Use existing tools internally:**
- `get-entity-metadata` - Get primary key info
- `get-entity-attributes` - Get all attributes with types
- `get-entity-relationships` - Get relationship details for lookups

#### Step 1.3: DBML Generation

```typescript
function generateDbml(entities: EntityInfo[]): string {
  const tables: string[] = [];
  const refs: string[] = [];

  for (const entity of entities) {
    // Generate table definition
    const columns = entity.attributes.map(attr => {
      const pkMarker = attr.isPrimaryId ? ' [pk]' : '';
      return `    ${attr.logicalName} ${mapToDbmlType(attr.attributeType)}${pkMarker}`;
    });

    tables.push(`Table ${entity.logicalName} {\n${columns.join('\n')}\n}`);

    // Generate Ref statements for lookups
    for (const attr of entity.attributes) {
      if (attr.attributeType === 'Lookup' && attr.targets) {
        for (const target of attr.targets) {
          // Only include ref if target is in our entity list
          if (entities.find(e => e.logicalName === target)) {
            const targetEntity = entities.find(e => e.logicalName === target)!;
            refs.push(`Ref: ${entity.logicalName}.${attr.logicalName} > ${target}.${targetEntity.primaryIdAttribute}`);
          }
        }
      }
    }
  }

  return [...tables, '', ...refs].join('\n');
}
```

#### Step 1.4: Type Mapping

```typescript
function mapToDbmlType(dataverseType: string): string {
  const typeMap: Record<string, string> = {
    'Uniqueidentifier': 'uniqueidentifier',
    'String': 'nvarchar',
    'Memo': 'nvarchar(max)',
    'Integer': 'int',
    'BigInt': 'bigint',
    'Decimal': 'decimal',
    'Double': 'float',
    'Money': 'money',
    'Boolean': 'bit',
    'DateTime': 'datetime2',
    'Lookup': 'lookup',
    'Customer': 'lookup',  // polymorphic
    'Owner': 'lookup',     // polymorphic
    'Picklist': 'int',
    'State': 'int',
    'Status': 'int',
    'MultiSelectPicklist': 'nvarchar',
  };
  return typeMap[dataverseType] || dataverseType.toLowerCase();
}
```

---

### Phase 2: Advanced Features (Future)

#### Step 2.1: Relationship Depth Traversal

When `depth > 0`, automatically discover related entities:
```typescript
async function discoverRelatedEntities(
  seedEntities: string[],
  depth: number
): Promise<string[]> {
  const discovered = new Set(seedEntities);
  let frontier = [...seedEntities];

  for (let d = 0; d < depth; d++) {
    const nextFrontier: string[] = [];
    for (const entity of frontier) {
      const attrs = await getEntityAttributes(entity);
      for (const attr of attrs) {
        if (attr.attributeType === 'Lookup' && attr.targets) {
          for (const target of attr.targets) {
            if (!discovered.has(target)) {
              discovered.add(target);
              nextFrontier.push(target);
            }
          }
        }
      }
    }
    frontier = nextFrontier;
  }

  return Array.from(discovered);
}
```

#### Step 2.2: Polymorphic Lookup Handling

For Customer/Owner/PartyList lookups, generate multiple refs:
```dbml
Table assurance_interaction {
    assurance_interactionid uniqueidentifier [pk]
    assurance_regardingid lookup  // Customer type - can be account or contact
}
Ref: assurance_interaction.assurance_regardingid > account.accountid
Ref: assurance_interaction.assurance_regardingid > contact.contactid
```

#### Step 2.3: Column Filtering

Apply prefix filter to reduce noise:
```typescript
function filterAttributes(attrs: AttributeInfo[], prefix?: string): AttributeInfo[] {
  if (!prefix) return attrs;
  return attrs.filter(a =>
    a.isPrimaryId || // Always include PK
    a.attributeType === 'Lookup' || // Always include lookups
    a.logicalName.startsWith(prefix)
  );
}
```

---

## File Structure

```
packages/powerplatform/
├── src/
│   ├── services/
│   │   └── dbml-generator.ts      # NEW: DBML generation logic
│   ├── tools/
│   │   └── dbml-tools.ts          # NEW: Tool registration
│   └── pp-readonly-server.ts      # Update to register new tools
```

### dbml-generator.ts (~300 lines)

```typescript
import { PowerPlatformService } from './powerplatform-service.js';

export interface DbmlGeneratorOptions {
  solutions?: string[];
  entities?: string[];
  includeSystemColumns?: boolean;
  includeStateStatus?: boolean;
  prefix?: string;
  depth?: number;
  includePolymorphicLookups?: boolean;
}

export interface DbmlResult {
  dbml: string;
  diagramUrl: string;               // Auto-generated dbdiagram.io URL
  entityCount: number;
  relationshipCount: number;
  entities: string[];
  sources: Record<string, string>;  // entity -> source (solution name or "explicit")
  warnings: string[];
}

// URL length threshold - beyond this, browsers may truncate
const MAX_URL_LENGTH = 8000;

function generateDiagramUrl(dbml: string): { url: string; warning?: string } {
  const base64 = Buffer.from(dbml, 'utf-8').toString('base64');
  const encoded = encodeURIComponent(base64);
  const fullUrl = `https://dbdiagram.io/embed?c=${encoded}`;

  if (fullUrl.length > MAX_URL_LENGTH) {
    return {
      url: 'https://dbdiagram.io/d',
      warning: `DBML too large for URL encoding (${fullUrl.length} chars). Use https://dbdiagram.io/d and paste the DBML manually.`
    };
  }

  return { url: fullUrl };
}

export class DbmlGenerator {
  constructor(private service: PowerPlatformService) {}

  async generate(options: DbmlGeneratorOptions): Promise<DbmlResult> {
    // 1. Resolve entity list from solutions and/or explicit entities
    const { entities: entityNames, sources } = await this.resolveEntityList(options);

    // 2. Apply depth traversal if requested (discovered entities marked as "discovered")
    let finalEntities = entityNames;
    let finalSources = sources;
    if (options.depth && options.depth > 0) {
      const { entities: expanded, sources: expandedSources } =
        await this.discoverRelatedEntities(entityNames, sources, options.depth);
      finalEntities = expanded;
      finalSources = expandedSources;
    }

    // 3. Collect metadata for all entities
    const entityInfos = await this.collectEntityMetadata(finalEntities, options);

    // 4. Generate DBML and include sources in result
    return this.buildDbml(entityInfos, finalSources, options);
  }

  private async resolveEntityList(options: DbmlGeneratorOptions): Promise<{
    entities: string[];
    sources: Record<string, string>;
  }> {
    const sources: Record<string, string> = {};

    // Add entities from all specified solutions (in parallel)
    if (options.solutions && options.solutions.length > 0) {
      const solutionResults = await Promise.all(
        options.solutions.map(async (solutionName) => ({
          solution: solutionName,
          entities: await this.getEntitiesFromSolution(solutionName)
        }))
      );
      for (const { solution, entities } of solutionResults) {
        for (const entity of entities) {
          // First solution wins if entity appears in multiple
          if (!sources[entity]) {
            sources[entity] = solution;
          }
        }
      }
    }

    // Add explicitly listed entities
    if (options.entities && options.entities.length > 0) {
      for (const entity of options.entities) {
        if (!sources[entity]) {
          sources[entity] = 'explicit';
        }
      }
    }

    if (Object.keys(sources).length === 0) {
      throw new Error('At least one of solutions or entities must be provided');
    }

    return {
      entities: Object.keys(sources),
      sources
    };
  }

  private async getEntitiesFromSolution(solutionUniqueName: string): Promise<string[]> {
    // Implementation using Dataverse API
  }

  private async discoverRelatedEntities(seeds: string[], depth: number): Promise<string[]> {
    // Implementation for depth traversal
  }

  private async collectEntityMetadata(
    entityNames: string[],
    options: DbmlGeneratorOptions
  ): Promise<EntityInfo[]> {
    // Parallel fetch of entity metadata
  }

  private buildDbml(entities: EntityInfo[], options: DbmlGeneratorOptions): DbmlResult {
    // DBML string generation
  }
}
```

### dbml-tools.ts (~100 lines)

```typescript
import { McpServer } from '@anthropic-ai/mcp-server';
import { z } from 'zod';
import { DbmlGenerator } from '../services/dbml-generator.js';

export function registerDbmlTools(
  server: McpServer,
  getGenerator: () => DbmlGenerator
) {
  server.tool(
    'generate-dbml-schema',
    `Generates DBML (Database Markup Language) schema from Dataverse entities.

Accepts either a solution unique name (to extract all entities from that solution)
or an explicit list of entity logical names. Returns DBML text compatible with
dbdiagram.io and other DBML tools.

DBML output includes:
- Table definitions with columns and types
- Primary key markers [pk]
- Foreign key relationships (Ref: statements) for all lookups

Example output:
\`\`\`dbml
Table assurance_directdebit {
    assurance_directdebitid uniqueidentifier [pk]
    assurance_name nvarchar
    assurance_accountid lookup
}
Ref: assurance_directdebit.assurance_accountid > account.accountid
\`\`\``,
    {
      solutions: z.array(z.string()).optional()
        .describe('One or more solution unique names to extract entities from'),
      entities: z.array(z.string()).optional()
        .describe('Explicit list of entity logical names to include'),
      includeSystemColumns: z.boolean().optional()
        .describe('Include system columns like createdon, modifiedon (default: false)'),
      includeStateStatus: z.boolean().optional()
        .describe('Include statecode/statuscode columns (default: false)'),
      prefix: z.string().optional()
        .describe('Only include columns matching this prefix (e.g., "assurance_")'),
      depth: z.number().optional()
        .describe('Relationship traversal depth for discovering related entities (default: 0)'),
      includePolymorphicLookups: z.boolean().optional()
        .describe('Include Customer/Owner/PartyList lookups (default: true)'),
    },
    async (params) => {
      const generator = getGenerator();
      const result = await generator.generate(params);

      return {
        content: [{
          type: 'text',
          text: JSON.stringify(result, null, 2)
        }]
      };
    }
  );
}
```

---

## API Calls Required

### 1. Get Entities from Solution

```http
GET /api/data/v9.2/solutions?$filter=uniquename eq '{solutionUniqueName}'&$select=solutionid
```

Then:
```http
GET /api/data/v9.2/solutioncomponents?$filter=_solutionid_value eq '{solutionId}' and componenttype eq 1&$select=objectid
```

Then for each objectid (MetadataId):
```http
GET /api/data/v9.2/EntityDefinitions({objectid})?$select=LogicalName
```

**Optimization:** Batch these or cache solution component mappings.

### 2. Get Entity Metadata

Already implemented in `get-entity-metadata`:
```http
GET /api/data/v9.2/EntityDefinitions(LogicalName='{entity}')?$select=LogicalName,PrimaryIdAttribute,DisplayName
```

### 3. Get Entity Attributes

Already implemented in `get-entity-attributes`:
```http
GET /api/data/v9.2/EntityDefinitions(LogicalName='{entity}')/Attributes?$select=LogicalName,AttributeType
```

For lookups, also need:
```http
GET /api/data/v9.2/EntityDefinitions(LogicalName='{entity}')/Attributes/Microsoft.Dynamics.CRM.LookupAttributeMetadata?$select=LogicalName,Targets
```

---

## Implementation Checklist

### Phase 1: MVP (First Version)

- [ ] Create `packages/powerplatform/src/services/dbml-generator.ts`
  - [ ] `resolveEntityList()` - handle both solution and explicit list input
  - [ ] `getEntitiesFromSolution()` - query solution components
  - [ ] `collectEntityMetadata()` - parallel fetch of entity info
  - [ ] `buildDbml()` - string generation
  - [ ] Type mapping function

- [ ] Create `packages/powerplatform/src/tools/dbml-tools.ts`
  - [ ] Register `generate-dbml-schema` tool
  - [ ] Input validation with zod
  - [ ] Proper error handling

- [ ] Update `pp-readonly-server.ts`
  - [ ] Import and register DBML tools
  - [ ] Increment tool count in docs

- [ ] Testing
  - [ ] Test with single entity
  - [ ] Test with solution
  - [ ] Test with explicit entity list
  - [ ] Verify DBML output is valid (paste to dbdiagram.io)

- [ ] Documentation
  - [ ] Update README.md tool count
  - [ ] Update POWERPLATFORM_TECHNICAL.md
  - [ ] Add example usage to docs

### Phase 2: Enhanced Features (Future)

- [ ] Depth traversal for related entities
- [ ] Polymorphic lookup handling
- [ ] Column filtering by prefix
- [ ] Optional system/state columns
- [ ] Performance optimization for large solutions

---

## Example Usage

### Agent Presentation Guidelines

When presenting results to the user, the agent should:

1. **Always show the clickable diagram URL first** - This is the primary value
2. **Summarize the schema** - Entity count, relationship count
3. **Show the DBML code in a collapsible/code block** - For reference and manual paste if needed
4. **List any warnings** - Especially URL length warnings

**Example agent response:**
```
Here's your ERD for the direct debit entities:

**[View Diagram](https://dbdiagram.io/embed?c=VGFibGUgc2...)** ← Click to visualize

- **8 entities** from DirectDebitCore solution
- **12 relationships** mapped

<details>
<summary>DBML Code (click to expand)</summary>

Table assurance_directdebit {
    assurance_directdebitid uniqueidentifier [pk]
    ...
}

</details>
```

### Agent Workflow

1. **User asks:** "Show me the ERD for the direct debit entities"

2. **Agent calls:**
```json
{
  "tool": "generate-dbml-schema",
  "params": {
    "entities": [
      "assurance_directdebit",
      "assurance_directdebitfile",
      "assurance_directdebitaddacsitem",
      "assurance_directdebitaruditem",
      "assurance_directdebitauddisitem",
      "assurance_directdebitbacsitem",
      "assurance_donation",
      "assurance_donationscheduler"
    ]
  }
}
```

3. **Tool returns:**
```json
{
  "dbml": "Table assurance_directdebit {\n    assurance_directdebitid uniqueidentifier [pk]\n    assurance_directdebitauddisfileid lookup\n}\n...",
  "entityCount": 8,
  "relationshipCount": 12,
  "entities": ["assurance_directdebit", "assurance_directdebitfile", ...],
  "warnings": []
}
```

4. **Agent presents:** The DBML to the user, possibly with a link to visualize at dbdiagram.io

### From Single Solution

```json
{
  "tool": "generate-dbml-schema",
  "params": {
    "solutions": ["DirectDebitCore"],
    "prefix": "assurance_",
    "includeSystemColumns": false
  }
}
```

### From Multiple Solutions

```json
{
  "tool": "generate-dbml-schema",
  "params": {
    "solutions": ["DirectDebitCore", "DonationsCore", "PaymentsCore"],
    "prefix": "assurance_"
  }
}
```

### Combined: Solutions + Additional Entities

```json
{
  "tool": "generate-dbml-schema",
  "params": {
    "solutions": ["DirectDebitCore"],
    "entities": ["account", "contact"],
    "prefix": "assurance_"
  }
}
```

This is useful when you want all entities from a solution PLUS some standard entities (like account/contact) that relationships point to.

---

## Error Handling

| Scenario | Handling |
|----------|----------|
| Solution not found | Error: "Solution '{name}' not found" |
| Entity not found | Warning in result, skip entity |
| No entities in solution | Error: "Solution contains no entities" |
| Lookup target not in entity list | Warning: "Lookup target '{target}' not included", still generate ref |
| API timeout | Retry with exponential backoff |
| Large solution (>100 entities) | Warning: "Large solution, consider filtering with prefix" |

---

## Performance Considerations

1. **Parallel API Calls:** Fetch entity metadata in parallel (batch of 10)
2. **Caching:** Cache entity metadata for duration of request
3. **Early Filtering:** Apply prefix filter before fetching full attributes
4. **Pagination:** Handle solutions with many entities

---

## Future Extensions

### SQL Mode
Support generating DBML from SQL Server by querying INFORMATION_SCHEMA:
```sql
SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE
FROM INFORMATION_SCHEMA.COLUMNS
WHERE TABLE_SCHEMA = 'dbo'
```

### SC-Configuration Mode
Parse the sc-configuration.json file to extract entity mappings and generate DBML from there.

### Visualization
Consider returning a link to dbdiagram.io with the schema pre-loaded, or generating SVG/PNG directly.

---

## Dependencies

No new dependencies required. Uses existing:
- `@anthropic-ai/mcp-server` - MCP server framework
- `zod` - Input validation
- Existing PowerPlatform authentication and API utilities

---

## Acceptance Criteria

1. Tool accepts solution name OR entity list
2. Returns valid DBML that can be pasted into dbdiagram.io
3. All lookup relationships are represented as Ref: statements
4. Primary keys are marked with [pk]
5. Polymorphic lookups (Customer/Owner) generate multiple refs
6. Errors are handled gracefully with meaningful messages
7. Works with RTPI PROD environment (read-only)
