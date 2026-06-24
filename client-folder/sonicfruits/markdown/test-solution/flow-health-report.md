# TestSolution Cloud Flow Health Report

Environment/client: sonicfruits
Solution unique name: TestSolution
Report generated: 2026-06-11T08:49:00.312Z
Reporting window: 2026-05-12T08:48:38.323Z to 2026-06-11T08:48:38.323Z

## Executive Summary

| Flow | Runs | Success Rate | Failure Rate | Run Rate | Health |
| --- | ---: | ---: | ---: | --- | --- |
| Daily Flow | 28 | 100% | 0% | 28 returned / 30 expected daily runs; 2 missed | Unhealthy |
| Account \| Credit Available | 4 | 50% | 50% | Event driven; 4 returned runs | Unhealthy |

## Flow Findings

### Daily Flow

Metadata:
- Flow ID: `ca263207-d84a-f111-bec6-002248c892eb`
- State: Activated
- Managed: No
- Created: 2026-05-08T12:18:33Z
- Modified: 2026-05-08T12:18:39Z
- Trigger: Recurrence, every 1 day
- Connectors: shared_commondataserviceforapps
- Explicit error handling detected: No

Run health:
- Runs in reporting window: 28
- Succeeded: 28
- Failed: 0
- Cancelled/running/other: 0
- Success rate: 100%
- Failure rate: 0%
- Latest returned run: 2026-06-10T08:59:59Z (Succeeded)

Run-frequency assessment: 28 returned / 30 expected daily runs; 2 missed

Health rating: Unhealthy

Observations:
- Definition summary did not show explicit error handling.
- 2 expected scheduled run(s) were not returned.

### Account | Credit Available

Metadata:
- Flow ID: `cf1cf8d7-e255-f111-a824-6045bd0bf550`
- State: Activated
- Managed: No
- Created: 2026-05-22T13:33:41Z
- Modified: 2026-05-22T13:45:36Z
- Trigger: OpenApiConnectionWebhook (When_a_row_is_added,_modified_or_deleted)
- Connectors: shared_commondataserviceforapps
- Explicit error handling detected: No

Run health:
- Runs in reporting window: 4
- Succeeded: 2
- Failed: 2
- Cancelled/running/other: 0
- Success rate: 50%
- Failure rate: 50%
- Latest returned run: 2026-05-22T13:47:58Z (Succeeded)
- Failure summary: ActionFailed: { "code": "ActionFailed", "message": "An action failed. No dependent actions succeeded.", "messageTemplate": "An action failed. No dependent actions succeeded." }

Run-frequency assessment: Event driven; 4 returned runs

Health rating: Unhealthy

Observations:
- Definition summary did not show explicit error handling.
- 2 failed run(s) were returned in the reporting window.

## Source

Commands used:
- `mcp-pp-cli --json --no-cache solution components <solution>`
- `mcp-pp-cli --json --no-cache flow list --max 500 --include-system`
- `mcp-pp-cli --json --no-cache flow definition <flow-id> --summary`
- `mcp-pp-cli --json --no-cache flow runs <flow-id> --started-after <start> --started-before <end> --max 500`

Authentication source:
- Non-secret environment/client values from `client-folder/<client>/.env`
- Dataverse application secret read in memory from Windows Credential Manager

