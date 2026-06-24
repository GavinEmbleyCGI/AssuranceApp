# SonicFruits Environment Markdown Documentation

Generated on 2026-05-22 from the sonicfruits Dataverse environment using the Power Platform MCP CLI.

## Contents

- [Flow inventory](flows.md)
- [Daily Flow](flows/daily-flow.md)
- [Search Dynamics 365 knowledge article flow](flows/search-dynamics-365-knowledge-article-flow.md)
- [Integrated Search API trigger flow](flows/integrated-search-api-trigger-flow.md)
- [SLAInstanceMonitoringWarningAndExpiryFlow](flows/slainstancemonitoringwarningandexpiryflow.md)

## Flow Summary

| Flow | State | Managed | Trigger | Connectors |
| --- | --- | --- | --- | --- |
| [Daily Flow](flows/daily-flow.md) | Activated | No | Recurrence | shared_commondataserviceforapps |
| [Search Dynamics 365 knowledge article flow](flows/search-dynamics-365-knowledge-article-flow.md) | Draft | Yes | Request, kind VirtualAgent | shared_commondataserviceforapps_1, shared_conversionservice_1 |
| [Integrated Search API trigger flow](flows/integrated-search-api-trigger-flow.md) | Draft | Yes | Recurrence | shared_commondataserviceforapps |
| [SLAInstanceMonitoringWarningAndExpiryFlow](flows/slainstancemonitoringwarningandexpiryflow.md) | Draft | Yes | OpenApiConnectionWebhook | shared_commondataserviceforapps |

## Notes

- This folder documents flows returned by the deployed environment inventory at generation time.
- No environment secrets or .env values are included in these files.
- Managed system flows are included because the inventory was generated with system and managed flows included.

## Solution Documentation

- [Test Solution flows](test-solution/README.md)
