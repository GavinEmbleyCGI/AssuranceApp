# Account | Credit Available

## Metadata

| Field | Value |
| --- | --- |
| Flow ID | `cf1cf8d7-e255-f111-a824-6045bd0bf550` |
| Solution | Test Solution (`TestSolution`) |
| Solution Component ID | `de1cf8d7-e255-f111-a824-6045bd0bf550` |
| State | Activated |
| State Code / Status Code | `1` / `2` |
| Managed | No |
| Type | Definition |
| Category | `5` |
| Primary Entity | none |
| Created On | 2026-05-22T13:33:41Z |
| Created By | Gavin Embley |
| Modified On | 2026-05-22T13:45:36Z |
| Modified By | Gavin Embley |
| Description | none reported |

## Trigger Info

| Field | Value |
| --- | --- |
| Trigger name | `When_a_row_is_added,_modified_or_deleted` |
| Trigger type | `OpenApiConnectionWebhook` |
| Trigger summary | shared_commondataserviceforapps trigger |

## Integration Details

| Integration | Details |
| --- | --- |
| Connectors | shared_commondataserviceforapps |
| Custom APIs called | UpdateOnlyRecord |
| Tables modified | none reported |

## Variables Used

No explicit Power Automate variable actions were returned in the flow summary.

## Connections Used

| Connection / Connector | Type |
| --- | --- |
| `shared_commondataserviceforapps` | `shared_commondataserviceforapps` |

## Control Flow

- The flow contains at least one loop.

## Actions

| Action | Type | Runs After |
| --- | --- | --- |
| `List_rows` | `OpenApiConnection` | none reported |
| `Apply_to_each` | `Foreach` | List_rows |
| `Apply_to_each/Update_a_row` | `OpenApiConnection` | none reported |

## Observations

- The flow is Activated and unmanaged inside `TestSolution`.
- No explicit error handling was detected in the summary.
- Loop behavior should be reviewed for expected row volume and retry behavior.

## Source

- Environment/client: sonicfruits
- Solution: Test Solution (`TestSolution`)
- Generated on: 2026-06-11T09:07:23.742Z
- Source commands/data: `solution components`, `flow list`, and `flow definition --summary`
- Raw secrets included: No

## Visual Diagram

Diagram output files:
- [SVG diagram](../diagrams/account-credit-available.svg)
- [Mermaid source for Confluence](../diagrams/mermaid/account-credit-available.mmd)
- [FigJam paste-friendly SVG](../diagrams/figjam/account-credit-available.figjam.svg)

```mermaid
flowchart TD
  T["Trigger: When_a_row_is_added,_modified_or_deleted"]
  A1["List_rows: OpenApiConnection"]
  T --> A1
  A2["Apply_to_each: Foreach"]
  A1 --> A2
  A3["Apply_to_each/Update_a_row: OpenApiConnection"]
  A2 --> A3
  A3 --> E["End"]
```

![Flow diagram](../diagrams/account-credit-available.svg)

