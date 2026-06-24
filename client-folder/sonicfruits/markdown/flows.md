# Flow Inventory

Environment: sonicfruits
Generated on: 2026-05-22
Total flows documented: 4

| Flow | ID | State | Managed | Modified By | Created On | Modified On |
| --- | --- | --- | --- | --- | --- | --- |
| [Daily Flow](flows/daily-flow.md) | `ca263207-d84a-f111-bec6-002248c892eb` | Activated | No | Gavin Embley | 2026-05-08T12:18:33Z | 2026-05-08T12:18:39Z |
| [Search Dynamics 365 knowledge article flow](flows/search-dynamics-365-knowledge-article-flow.md) | `87023c69-962c-ec11-b6e6-000d3a574957` | Draft | Yes | SYSTEM | 2026-05-01T10:06:39Z | 2026-05-01T10:06:39Z |
| [Integrated Search API trigger flow](flows/integrated-search-api-trigger-flow.md) | `4ffa33c2-c12e-ed11-9db1-0022482aea7b` | Draft | Yes | SYSTEM | 2026-05-01T10:06:39Z | 2026-05-01T10:06:39Z |
| [SLAInstanceMonitoringWarningAndExpiryFlow](flows/slainstancemonitoringwarningandexpiryflow.md) | `ee2079d2-a93f-48b5-887a-c54ad830cbe5` | Draft | Yes | SYSTEM | 2026-05-01T09:54:14Z | 2026-05-01T09:54:14Z |

## Daily Flow

- State: Activated
- Managed: No
- Trigger: Recurrence schedule: every 1 day, starting 2026-05-08T09:00:00.000Z
- Connectors: shared_commondataserviceforapps
- Tables modified: none reported
- Custom APIs called: UpdateOnlyRecord
- Conditions detected: No
- Loops detected: No
- Explicit error handling detected: No
- Detail page: [flows/daily-flow.md](flows/daily-flow.md)

## Search Dynamics 365 knowledge article flow

- State: Draft
- Managed: Yes
- Trigger: Manual request trigger used by Virtual Agent.
- Connectors: shared_commondataserviceforapps_1, shared_conversionservice_1
- Tables modified: none reported
- Custom APIs called: GetRelevantRows
- Conditions detected: Yes
- Loops detected: Yes
- Explicit error handling detected: No
- Detail page: [flows/search-dynamics-365-knowledge-article-flow.md](flows/search-dynamics-365-knowledge-article-flow.md)

## Integrated Search API trigger flow

- State: Draft
- Managed: Yes
- Trigger: Recurrence schedule: every 15 minutes, starting 2022-09-07T04:30:00Z
- Connectors: shared_commondataserviceforapps
- Tables modified: none reported
- Custom APIs called: PerformUnboundAction
- Conditions detected: Yes
- Loops detected: No
- Explicit error handling detected: No
- Detail page: [flows/integrated-search-api-trigger-flow.md](flows/integrated-search-api-trigger-flow.md)

## SLAInstanceMonitoringWarningAndExpiryFlow

- State: Draft
- Managed: Yes
- Trigger: Dataverse webhook trigger when an SLA KPI Instance is created.
- Connectors: shared_commondataserviceforapps
- Tables modified: slakpiinstances
- Custom APIs called: none reported
- Conditions detected: Yes
- Loops detected: No
- Explicit error handling detected: No
- Detail page: [flows/slainstancemonitoringwarningandexpiryflow.md](flows/slainstancemonitoringwarningandexpiryflow.md)
