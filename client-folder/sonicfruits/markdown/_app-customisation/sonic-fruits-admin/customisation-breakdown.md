# Sonic Fruits Admin Customisation Breakdown

Environment/client: sonicfruits
App: Sonic Fruits Admin
App ID: `0309bb58-ba46-f111-bec7-6045bd0b03b4`
Unique name: ge_SonicFruitsAdmin
Solutions assessed: TestSolution
State: Active
Generated on: 2026-06-23T14:15:15.288Z

## Overall Assessment

Overall level: **Low / standard**

This assessment uses app component metadata, app table metadata, and selected solution component evidence. Solution evidence can still include components that are not exclusively bound to the selected app; see limitations.

Scoring uses the total counted evidence score for each area.

| Area | Low / standard | Medium / low-code | High / custom |
| --- | ---: | ---: | ---: |
| UI | 0-50 | 51-150 | 151+ |
| Data model | 0-10 | 11-20 | 21+ |
| Automation | 0-9 | 10-20 | 21+ |
| Integrations | 0-9 | 10-20 | 21+ |
| Code footprint | 0-9 | 10-20 | 21+ |

## Area Breakdown

| Area | Score | Level | Threshold | Interpretation | Evidence |
| --- | ---: | --- | --- | --- | --- |
| UI | 0 | **Low / standard** | Low 0-50; Medium 51-150; High 151+ | No counted UI customisation evidence was found. | 0 forms, 0 views, 0 charts/dashboards in app/solution evidence; 0 ribbon command component(s); 0 form(s) with JavaScript evidence; 0 PCF/custom control evidence item(s) |
| Data model | 0 | **Low / standard** | Low 0-10; Medium 11-20; High 21+ | No counted custom data model evidence was found. | 0 app table(s), 0 custom table(s); 0 custom column(s) across app tables; 0 custom relationship(s) across app tables |
| Automation | 4 | **Low / standard** | Low 0-9; Medium 10-20; High 21+ | Automation score is 4, which is in the Low / standard range (0-9). | 0 business rule(s), 0 classic workflow(s); 2 cloud flow(s), 0 business process flow(s), 0 action(s); 1 plugin step(s), 0 plugin step image(s), 0 tied to selected app table(s), 1 plugin assembly component(s) |
| Integrations | 0 | **Low / standard** | Low 0-9; Medium 10-20; High 21+ | No counted integration evidence was found in the selected solution footprint. | 0 custom connector component(s); 0 service endpoint component(s); 0 environment variable component(s); 0 Custom API record(s) |
| Code footprint | 2 | **Low / standard** | Low 0-9; Medium 10-20; High 21+ | Code footprint score is 2, which is in the Low / standard range (0-9). | 0 JavaScript web resource component(s); 0 form(s) with JavaScript evidence; 1 plugin step(s), 0 plugin step image(s), 0 Custom API record(s); 0 PCF/custom control evidence item(s) |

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
- Selected solution components sampled: 37
- Custom tables: 0
- Custom columns across app tables: 0
- Custom relationships across app tables: 0
- Business rules: 0
- Cloud flows: 2
- Plugin steps in selected solution(s): 1
- Plugin step images in selected solution(s): 0
- Plugin steps tied to selected app tables: 0
- Plugin assemblies in selected solution(s): 1
- Plugin types in selected solution(s): 0
- Service endpoints in selected solution(s): 0
- Custom connectors in selected solution(s): 0
- JavaScript web resources in selected solution(s): 0
- Custom APIs in selected solution(s): 0

## Plugin Step Evidence

| Plugin Step | Plugin Type | Primary Table | Stage | Mode | Status | Solution(s) | Step ID |
| --- | --- | --- | --- | --- | --- | --- | --- |
| SonicFruits.Plugin.AccountPreCreatePlugin: Create of account | SonicFruits.Plugin.AccountPreCreatePlugin | account | Pre-operation | Synchronous | Enabled | TestSolution | `0a6c3669-9e52-f111-bec6-6045bd0e3e57` |

## Source

- `mcp-pp-cli --json --no-cache app get <app-id>`
- `mcp-pp-cli --json --no-cache app components <app-id>`
- Selected solution components: TestSolution
- Dataverse Web API metadata for app tables, forms, workflows, plugin steps, web resources, and Custom APIs
- Raw secrets included: No

