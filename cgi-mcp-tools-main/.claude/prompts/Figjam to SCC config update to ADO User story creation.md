# Step 1 - Identify ADO Work Items from this Figma (FigJam) Board/section

Complete this step first.

Use its output (the markdown table) in Step 2.

Ask the user for a Figma board URL for you to extract user stories from and follow the remaining instructions from step 1 below:

## Technical Instructions

When analyzing Figma data from this board, identify all **visible ADO User Story Components** and list them in a table.

## Technical Identification Criteria

**Primary Identifier - ADO User Story Component:**

| Property | Value/Pattern |
| ------------- | ----------------------------------------------------- |
| `type` | `"INSTANCE"` |
| `name` | `"ADO User Story Component"` |
| `componentId` | References componentSet `814:2104` (e.g., `814:2105`) |

**Critical Rule:** Only include ADO components that are **actually present in the node tree**. Some parent components have variants that hide the ADO component — if the `"ADO User Story Component"` node doesn't appear in the children, it should NOT be counted.

**Search Strategy:**

1. Recursively search through ALL nodes and their children
2. Look for nodes where `name === "ADO User Story Component"` AND `type === "INSTANCE"`
3. The ADO component can appear:
- **Standalone**: Directly as a top-level instance
- **Nested**: Inside parent components (API Endpoint, Dataverse Table, Plugin Component, Power Automate Flow, etc.)

## Extract from `componentProperties` array

| Property Key Pattern | Contains | Example |
| ----------------------- | --------------------------- | --------------------------------- |
| `ADO Name#311:0` | ADO ID | `"ADO 69505"` → extract `69505` |
| `ADO Description#311:1` | Work item title/description | `"SCC \| Config \| assurance_examtype"` |
| `ADO State` | Status variant | `"Pending User Story"` |

## Extract Context from Parent Component

When the ADO component is nested inside a parent component, extract descriptive text from the parent's `componentProperties` to populate the **Context** column:

| Parent Component Type | Properties to Extract | Example Output |
| ----------------------------- | ------------------------------------- | ------------------------------------------------------------- |
| API Endpoint | `Header#74:1` + `Endpoint call#74:13` | "API Endpoint: GET assurance_event" |
| Power Automate Flow Component | `Header#86:2` + `Description#86:3` | "Power Automate Flow: Use assurance_MembershipActionSubmitAction..." |
| Dataverse Table Component | `Header#86:2` + `Description#86:3` | "Dataverse Table: assurance_membership" |
| Plugin Component | `Header#86:2` + `Description#86:3` | "Dataverse Plugin: Run on Invoice creation..." |
| Customer Insights Component | `Header#86:2` + `Description#86:3` | "Customer Insights: Member notified via CI" |

Format: `{Header}: {Description/Call}` (clean up newlines, truncate if very long)

For standalone ADO components, use the component's own `ADO Description` value as context.

## Known Parent Component Variants

Some component sets have variants with/without ADO tags. Only the variants that **include** the ADO component should result in table entries:

| Component Set | With ADO (include) | Without ADO (exclude) |
| -------------------------------------- | ---------------------- | ---------------------------- |
| Dataverse Table Component (`814:2357`) | `814:2358` (Default) | `814:2363` (Variant2) |
| API Endpoint (`814:2212`) | `814:2213`, `814:2214` | `814:2216` (without ADO tag) |

## ADO Link Construction

```
https://dev.azure.com/{ORGANISATION}/{PROJECT}/_workitems/edit/{ID}
```

Where:

- `{ORGANISATION}` = Azure DevOps organisation name (e.g., `smartimpactuk`)
- `{PROJECT}` = Project name/abbreviation (e.g., `AOP`, `ClientX`, etc.)
- `{ID}` = Numeric ADO ID extracted from the component

Extract the numeric ID from `ADO Name` value:

- `"ADO 69505"` → `69505`
- `"ADO xxxxx"` or `"ADO XXXXX"` → Placeholder, no link (show `—`)

**Note:** The organisation and project should be provided by the user or inferred from context.

## Figma Link Construction

```
https://www.figma.com/board/{FILE_KEY}/?node-id={NODE_ID}
```

Where:

- `{FILE_KEY}` = The Figma file key from the board URL (e.g., `H3EJTOhyignzJdrsWEh0WB`)
- `{NODE_ID}` = The node ID of the **parent component** containing the ADO component (or the ADO component itself if standalone), with `:` replaced by `-`

Example:

- Parent component node ID: `1653:4098`
- Figma Link: `https://www.figma.com/board/H3EJTOhyignzJdrsWEh0WB/?node-id=1653-4098`

## Output Format

ALWAYS produce a markdown version of just the following table, so that the user can easily copy it.

| # | ADO | Description | Status | Context | ADO Link | Figma |
| --- | ----- | ------------------------------- | ------------------ | ------------------------------------------------ | -------------------------------- | ----------------------------------------------------- |
| 1 | 69505 | SCC \| Config \| assurance_examtype | Pending User Story | API Endpoint: GET assurance_event | [ADO](https://dev.azure.com/...) | [Figma](https://www.figma.com/board/.../?node-id=...) |
| 2 | 69504 | CRM Customisation \| Table Name | Pending User Story | _(standalone)_ | [ADO](...) | [Figma](...) |
| 3 | xxxxx | PowerAutomate \| Description | Pending User Story | Power Automate Flow: Fetch un-processed payments | — | [Figma](...) |

## Filtering Options

By default, return all items unless asked to filter the list. Example filters:

- **All items**: Include everything (placeholders + real IDs)
- **Real items only**: Filter out entries where ADO ID matches placeholder pattern (regex: `^[xX]+$`)
- **By status**: Filter by `ADO State` value

## Implementation Notes

1. **Only count visible ADO components**: If walking a parent component's children and no `"ADO User Story Component"` node exists, skip it — the variant being used hides the ADO tag
2. For nested components, the node ID contains semicolons (e.g., `I1641:5423;73:835`) — use the **parent's** node ID for the Figma link, not the nested ADO component's ID
3. Track the parent component's node ID and componentProperties while recursing
4. The `componentProperties` is an array of objects with `name`, `value`, and `type` keys
5. Clean up context text: replace `\n` with spaces, trim excessive whitespace

## important

ALWAYS also produce 'just' a markdown version of just the following table, so that the user can easily copy it.

# Step 2 - Create a new .md plan document

- Location: docs/plans
- Choose an appropriate name, e.g. event-tables-plan.md
- insert the following content into that document (insert markdown table from step 1):

Template: SCC user stories

--- TEMPLATE STARTS HERE

# ADO Work Items Tables to process

{insert markdown table from step 1 here}

# Prompt

For each of the tables listed above, I need you to:

## 1- Verify the table name in dataverse

there might be slight spelling mistakes.

Once you have identified the tables, process each table in turn and completely, only then move on to the next table. For each table:

## 2- Extend the sc-configuration.json and dab-config.json files

Read the generic 'scc.prompt.md' (usually in docs/prompts - ask the user for the location of this document if you cannot find it) instructions of how to create correct json for the sc-configuration file and dab-config.json file.
Use the '{CLIENT}-dev-pp-readonly' mcp server or '{CLIENT}-dev-pp-data' to retrieve all required information from dataverse.
Your task: update the sc-configuration.json file and dab-config.json, append the config for this table to the end of each document.

## 3- Create SCC user stories in ADO

### Title:

'SCC | Config| {table name}

### Description template

Complete this for the table given to you below - (template provided in markdown, but insert it as html):

```markdown
## Table Details

Figjam link: {if provided, insert the link there}

**Table Name**:

- **set name**:
- **schema name**:
- **logical name**:

**Endpoint Name (if configured)**:
**Endpoint Permissions (if configured)**:

## Data Model

{insert data model from sc-configuration.json file here as a code snippet}
```

Set Parent user story id - update this after you have created the user story: {ask the user to confirm the parent user story id to use}

# Important general instructions

Process each table fully, i.e.:

- verify its name,
- get all relevant information from dataverse,
- extend the sc-configuration.json file
- extend dab-config.json file
- create the ADO user story
Only then move on to process the next table.

# Steps after all tables have been processed

Review the sc-configuration: validate all config entries that have been created ( see table above)
Review every field where "FieldType": "Guid"
The "ForeignKey" needs to exist as a "ModelName" in this document.

For example, for this lookup:

```
{
"FieldName": "assurance_examanswerid",
"DataverseFieldName": "assurance_ExamAnswerId",
"FieldType": "Guid",
"ForeignKey": "assurance_examanswer",
"DataverseEntityLogicalName": "assurance_examanswer"
},
```

The table is also configured:

```
{
"ModelName": "assurance_examanswer",
"ModelPluralName": "assurance_examanswers",
"DataverseEntityClassName": "assurance_ExamAnswer",
"EnableSqlToDataverseSynchronization": true,
"EnableDataverseToSqlSynchronization": true,
"Fields": [
```

If a lookup references a table that is not contained in this document, then it needs to get an additional attribute: `"CreateForeignKey": false`

Example:

```
{
"FieldName": "transactioncurrencyid",
"DataverseFieldName": "TransactionCurrencyId",
"FieldType": "Guid",
"ForeignKey": "transactioncurrency",
"DataverseEntityLogicalName": "transactioncurrency",
"CreateForeignKey": false
},
```

Review all lookups in new model, add the `"CreateForeignKey": false` where required, remove it where it is not required.

# Final output

Update this document: append it with

- a report of what all has been achieved &
- include a new version of the table above with all links ADO and figma updated as required.

---

--- TEMPLATE ENDS HERE

# Step 3

Ask the user to review the newly created .md plan document in docs/plans and confirm before proceeding to implement the plan.