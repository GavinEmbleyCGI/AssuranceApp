# Solution Health Hub Customisation Breakdown

Environment/client: sonicfruits
App: Solution Health Hub
App ID: `ba199aae-6245-f111-bec6-6045bd0ccb57`
Unique name: msdyn_SolutionHealthHub
Solutions assessed: TestSolution, Workconcepts
State: Active
Generated on: 2026-06-18T15:42:53.459Z

## Overall Assessment

Overall level: **Medium / low-code**

This assessment uses app component metadata, app table metadata, and selected solution component evidence. Solution evidence can still include components that are not exclusively bound to the selected app; see limitations.

Scoring threshold: all counted values at 0 = Low / standard; any counted value from 1 to 9 = Medium / low-code; any counted value at 10 or above = High / custom.

## Area Breakdown

| Area | Level | Interpretation | Evidence |
| --- | --- | --- | --- |
| UI | **Low / standard** | No counted UI customisation evidence was found. | 0 forms, 0 views, 0 charts/dashboards in app/solution evidence; 0 ribbon command component(s); 0 form(s) with JavaScript evidence; 0 PCF/custom control evidence item(s) |
| Data model | **Low / standard** | No counted custom data model evidence was found. | 0 app table(s), 0 custom table(s); 0 custom column(s) across app tables; 0 custom relationship(s) across app tables |
| Automation | **Medium / low-code** | Automation has customisation evidence, with all counted signals below 10. | 0 business rule(s), 0 classic workflow(s); 2 cloud flow(s), 0 business process flow(s), 0 action(s); 0 plugin step(s), 0 plugin assembly component(s) |
| Integrations | **Low / standard** | No counted integration evidence was found in the selected solution footprint. | 0 custom connector component(s); 0 service endpoint component(s); 0 environment variable component(s); 0 Custom API record(s) |
| Code footprint | **Low / standard** | The app has no obvious code footprint in the evidence collected. | 0 JavaScript web resource component(s); 0 form(s) with JavaScript evidence; 0 plugin step(s), 0 Custom API record(s); 0 PCF/custom control evidence item(s) |

## App Component Summary

| Component Type | Count |
| --- | ---: |
| No app components returned | 0 |

## App Tables

| Table | Type | Custom Columns | Custom Relationships |
| --- | --- | ---: | ---: |
| No app table components resolved |  | 0 | 0 |

## Key Evidence

- App components inspected: 0
- Selected solution components sampled: 38
- Custom tables: 0
- Custom columns across app tables: 0
- Custom relationships across app tables: 0
- Business rules: 0
- Cloud flows: 2
- Plugin steps on app tables: 0
- Service endpoints in selected solution(s): 0
- Custom connectors in selected solution(s): 0
- JavaScript web resources in selected solution(s): 0
- Custom APIs in selected solution(s): 0

## Source

- `mcp-pp-cli --json --no-cache app get <app-id>`
- `mcp-pp-cli --json --no-cache app components <app-id>`
- Selected solution components: TestSolution, Workconcepts
- Dataverse Web API metadata for app tables, forms, workflows, plugin steps, web resources, and Custom APIs
- Raw secrets included: No

