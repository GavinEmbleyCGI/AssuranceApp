# Flow Report Template

Use this structure for each documented flow.

````markdown
# <Flow Name>

## Metadata

| Field | Value |
| --- | --- |
| Flow ID | `<id>` |
| State | <Activated/Draft/etc.> |
| Managed | <Yes/No> |
| Owner | <owner or not reported> |
| Created On | <timestamp> |
| Modified On | <timestamp> |
| Modified By | <user/system> |
| Description | <description or none reported> |

## Trigger Info

<Trigger name, type, schedule/webhook/request details, trigger table/entity, and conditions.>

## Integration Details

<Dataverse tables, custom APIs, HTTP calls, child flows, external systems, and connector operations.>

## Variables Used

| Variable | Type | Set By | Purpose / Notes |
| --- | --- | --- | --- |
| <name> | <type> | <actions> | <safe inferred purpose> |

## Connections Used

| Connection / Connector | Used By | Notes |
| --- | --- | --- |
| <connector> | <actions> | <auth mode or connection reference if safe> |

## Control Flow

<Conditions, loops, switch cases, scopes, waits, runAfter dependencies, retries, and termination paths.>

## Actions

| Action | Type | Integration | Purpose |
| --- | --- | --- | --- |
| <action name> | <action type> | <connector/API/table> | <short purpose> |

## Observations

- <risk, behavior, missing error handling, ownership, schedule, or documentation observation>

## Source

- Environment/client: <client>
- Generated on: <date>
- Source commands/data: <flow list, summary definition, full definition, exported files>
- Raw secrets included: No

## Visual Diagram

```mermaid
flowchart TD
  T["Trigger"] --> A["First action"]
```

![Flow diagram](../diagrams/<flow-slug>.svg)
````
