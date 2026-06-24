# Environment Investigation Checks - Pipeline Integration Prompt

**Date:** 2026-02-08
**Purpose:** Extend the Automation Health Monitor pipeline to run the same environment investigation checks that exist in the MCP `@mcp-consultant-tools/powerplatform` package (v27.0.0-beta.1).
**Target Repository:** `Automation-Health-Monitor` (Python CLI)

---

## Context

The MCP PowerPlatform read-only package now has 5 environment investigation tools that audit a Dataverse environment's integration architecture. These tools detect misconfigured URLs, hardcoded secrets, diverging environment variables, and risky flows. The logic currently runs interactively via an MCP agent.

We need the **same checks** running in the Automation Health Monitor pipeline so they execute automatically after each deployment and on a schedule, with results published to the Azure DevOps wiki.

---

## Existing Pipeline Architecture (Read First)

The Automation Health Monitor is a three-layer system:

```
LAYER 1: Business Logic (Python CLI)  → Automation-Health-Monitor repo
LAYER 2: Pipeline Templates (YAML)    → Azure-Pipelines-Templates repo
LAYER 3: Client Pipelines (Config)    → Client CRM repos (RTPI.Crm, rcvs-crm, etc.)
```

### Key Files to Understand

| File | Purpose |
|------|---------|
| `flow_health_monitor/cli.py` | CLI orchestrator (add new `audit` command here) |
| `flow_health_monitor/core/scanner.py` | Single-environment scanning pattern |
| `flow_health_monitor/core/multi_env_scanner.py` | Multi-env comparison + extended component scanning |
| `flow_health_monitor/core/dataverse_components.py` | Models for service endpoints, plugins, etc. |
| `flow_health_monitor/api/dataverse_client.py` | Dataverse REST API client |
| `flow_health_monitor/output/markdown_formatter.py` | Single-env markdown report |
| `flow_health_monitor/output/comparison_markdown_formatter.py` | Multi-env comparison markdown |
| `flow_health_monitor/output/wiki_publisher.py` | Azure DevOps Wiki publishing |

### Existing Patterns to Follow

- **Async scanning** with `asyncio` + semaphore (default 5 workers)
- **Models** in `core/` → **formatters** in `output/` → **wiki** via `wiki_publisher.py`
- **JSON + Markdown** dual output (JSON for pipelines, Markdown for wikis)
- **Exit codes:** 0 = clean, 1 = issues found, 2 = error
- **Profile-based auth:** `config/profiles.json` with per-environment credentials

---

## What to Implement

### New CLI Command: `audit`

```bash
# Single environment audit
python -m flow_health_monitor audit contoso-dev --required-urls "dev-contoso,contoso-dev"

# Multi-environment audit (compare URL patterns across envs)
python -m flow_health_monitor audit contoso --required-urls-dev "dev-contoso" --required-urls-uat "uat-contoso" --required-urls-prod "prod-contoso"
```

### New Files to Create

| File | Purpose |
|------|---------|
| `flow_health_monitor/core/integration_audit_scanner.py` | Main audit scanning logic |
| `flow_health_monitor/core/integration_audit_models.py` | Data models for audit results |
| `flow_health_monitor/core/flow_url_extractor.py` | URL extraction + secret detection from flow definitions |
| `flow_health_monitor/output/audit_markdown_formatter.py` | Markdown report for wiki |
| `flow_health_monitor/output/audit_json_formatter.py` | JSON output for pipelines |

---

## Check 1: Service Endpoint URL Validation

### What It Does
Fetches all service endpoints registered in Dataverse and validates their URLs match expected environment patterns.

### Dataverse API Query
```
GET /api/data/v9.2/serviceendpoints?
  $select=serviceendpointid,name,url,contract,authtype,connectionmode,description,ismanaged,createdon,modifiedon
  &$orderby=name
  &$top=100
```

### Contract Type Mapping (CORRECT values)
```python
CONTRACT_TYPES = {
    1: "OneWay",
    2: "Queue",
    3: "REST",
    4: "TwoWay",
    5: "Topic",
    6: "Queue (Persistent)",
    7: "EventHub",
    8: "Webhook",
    9: "EventGrid",
}
```

### Auth Type Mapping
```python
AUTH_TYPES = {
    1: "Anonymous",
    2: "HttpHeader",
    3: "HttpQueryString",
    4: "WebKey",
    5: "SASKey",
    6: "AzureKey",
    7: "Certificate",
}
```

### URL Validation Logic
When `required_url_strings` is provided (e.g. `["dev-aop", "aop-dev"]`):
- For each endpoint, check: `any(pattern.lower() in endpoint.url.lower() for pattern in required_url_strings)`
- If URL matches **none** of the patterns → flagged as diverging
- If URL is null/empty → flagged as "No URL configured"

### Output Fields Per Endpoint
- `id` (GUID)
- `name` (e.g. "SI.AZURE.Functions.Finance")
- `url` (full URL)
- `contract_type` (mapped string)
- `auth_type` (mapped string)
- `is_managed` (boolean)
- `created_on` (ISO datetime)
- `modified_on` (ISO datetime)
- `is_diverging` (boolean - only when validation enabled)
- `diverge_reason` (string - why it was flagged)

### Secondary Query: Message Step Counts
```
GET /api/data/v9.2/sdkmessageprocessingsteps?
  $filter=_eventhandler_value ne null
  &$select=_eventhandler_value
  &$top=5000
```
Count how many SDK message processing steps reference each endpoint (group by `_eventhandler_value`).

---

## Check 2: Webhook Registration Analysis

### What It Does
Lists all SDK message processing steps that call external service endpoints when Dataverse events occur.

### Dataverse API Query
```
GET /api/data/v9.2/sdkmessageprocessingsteps?
  $filter=_eventhandler_value ne null
  &$select=sdkmessageprocessingstepid,name,stage,mode,statuscode,filteringattributes,_eventhandler_value,ismanaged
  &$expand=sdkmessageid($select=name),sdkmessagefilterid($select=primaryobjecttypecode),eventhandler_serviceendpoint($select=name,url)
  &$orderby=name
  &$top=100
```

### Stage Mapping
```python
STAGES = {
    10: "PreValidation",
    20: "PreOperation",
    40: "PostOperation",
}
```

### Output Fields Per Webhook
- `id` (GUID)
- `name`
- `endpoint_url` (from expanded `eventhandler_serviceendpoint.url`)
- `endpoint_name` (from expanded `eventhandler_serviceendpoint.name`)
- `trigger_entity` (from expanded `sdkmessagefilterid.primaryobjecttypecode`)
- `trigger_message` (from expanded `sdkmessageid.name` - e.g. Create, Update, Delete)
- `filtering_attributes` (comma-separated string → split to list)
- `stage` (mapped string)
- `async_mode` (boolean: `mode == 1`)
- `enabled` (boolean: `statuscode == 1`)
- `is_managed` (boolean)

### Summary Statistics
- Total webhooks
- By entity (count per trigger_entity)
- By message (count per trigger_message)
- Enabled vs disabled count

---

## Check 3: Flow Complexity Analysis with URL Extraction and Secret Detection

### What It Does
Analyzes each Power Automate flow for:
1. **Complexity score** - weighted scoring of actions, connectors, loops, conditions
2. **URL extraction** - every URL the flow calls (HTTP actions, connectors, env var references)
3. **Hardcoded secret detection** - literal credentials in flow definitions

### Getting Flow List
Use the existing flow fetching logic from `scanner.py` / `dataverse_client.py`. Filter for `category eq 5` (cloud flows).

### Getting Flow Definitions
For each flow, fetch the full definition:
```
GET /api/data/v9.2/workflows({flow_id})?$select=clientdata
```
The `clientdata` field contains the JSON flow definition. Parse it.

### 3a. Complexity Scoring

#### Connector Classifications

**Premium connectors:**
```python
PREMIUM_CONNECTORS = {
    "sql", "azuresql", "oracle", "salesforce", "servicenow", "sap",
    "dynamics365", "dynamics365bc", "commondataserviceforapps", "dataverse",
    "azureblob", "azuretables", "azurequeues", "azuread", "azureautomation",
    "azureeventgrid", "azuremaps", "cognitiveservices", "powerappsforadmins",
    "powerplatformforadmins", "http", "httpwebhook"
}
```

**HTTP/REST connectors:**
```python
HTTP_CONNECTORS = {"http", "httpwebhook", "httprequest", "custom"}
```

**External trigger types:**
```python
EXTERNAL_TRIGGER_TYPES = {
    "Request", "HttpTrigger", "OpenApiConnectionWebhook",
    "ApiConnectionWebhook", "Webhook"
}
```

#### Scoring Weights

| Factor | Weight | How to Count |
|--------|--------|-------------|
| Action count | 1x | Every action node (including nested) |
| Unique connectors | 2x | Unique connector names from `action.inputs.host.connectionName` or `apiId` |
| HTTP/REST connectors | 5x | Unique connectors in `HTTP_CONNECTORS` set |
| Premium connectors | 3x | Unique connectors in `PREMIUM_CONNECTORS` set |
| Conditions/switches | 2x | Actions where `type == "If"` or `type == "Switch"` |
| Loops | 3x | Actions where `type == "Foreach"` or `type == "Until"` |
| Parallel branches | 3x | At each action level: count actions with no/empty `runAfter` - subtract 1 |
| Error handling scopes | 1x | Actions where `type == "Scope"` AND `runAfter` contains a key whose value list includes `"Failed"` |

#### Scoring Formula
```python
score = (
    action_count * 1 +
    unique_connectors * 2 +
    http_connectors * 5 +
    premium_connectors * 3 +
    conditions * 2 +
    loops * 3 +
    parallel_branches * 3 +
    error_scopes * 1
)
```

#### Risk Level Thresholds
```python
def get_risk_level(score: int) -> str:
    if score <= 20: return "Low"
    if score <= 50: return "Medium"
    if score <= 100: return "High"
    return "Critical"
```

#### Complexity Flags (booleans)
- `uses_http`: http_connectors > 0
- `uses_premium`: premium_connectors > 0
- `has_error_handling`: error_scopes > 0
- `has_external_trigger`: first trigger type is in `EXTERNAL_TRIGGER_TYPES`
- `has_parallel_execution`: parallel_branches > 0

#### Recursive Traversal Pattern
The flow definition has nested actions. Traverse recursively:
```python
def count_actions(actions_dict):
    for action_name, action in actions_dict.items():
        # Count this action
        # Check action type for conditions, loops, scopes
        # Extract connector from action.inputs.host
        # Recurse into:
        #   action["actions"]           (nested actions in scope/loop)
        #   action["then"]              (if-true branch)
        #   action["else"]              (if-false branch)
        #   action["cases"][*]["actions"] (switch cases)
        #   action["default"]["actions"]  (switch default)
```

### 3b. URL Extraction from Flows

Extract every URL reference from the flow definition:

| Location in Flow JSON | What to Extract | Source Label |
|-----------------------|-----------------|-------------|
| `actions[name].inputs.uri` where `type == "Http"` | Direct URL or `@parameters()` reference | `http-action` |
| `actions[name].inputs.parameters.uri` where type is OpenApiConnection | URL from connector params | `openapi-connection` |
| `actions[name].inputs.parameters.url` (alternate field) | URL from connector params | `openapi-connection` |
| `triggers[name].inputs.uri` | Trigger URL | `trigger` |
| `definition.parameters.*` with `metadata.schemaId` containing `"environmentvariable"` | Environment variable declarations | `parameter` |

#### Environment Variable Resolution
- If a URL is an expression like `@parameters('assurance_FinanceFunctionUrl')` or `@{parameters('assurance_FinanceFunctionUrl')}`:
  - Extract the parameter name using regex: `@\{?parameters\(\s*'([^']+)'\s*\)\}?`
  - Look up the actual value from the environment variable map (fetched separately, see Check 4)
  - Return both the env var name AND the resolved URL value

#### Output Per URL Reference
```python
{
    "action_name": "Send_Finance_Data",
    "url": "https://func-dev-aop-smart-finance.azurewebsites.net/api/...",
    "environment_variable": "assurance_FinanceFunctionUrl",  # or None if literal
    "environment_variable_value": "https://func-dev-aop-...",  # resolved value
    "source": "http-action"
}
```

### 3c. Hardcoded Secret Detection in Flows

Scan all action inputs for literal (non-expression) values in sensitive fields.

#### Secret Field Pattern (regex, case-insensitive)
```python
SECRET_KEY_PATTERN = re.compile(
    r"client_secret|clientSecret|password|api_key|apiKey|secret|authorization",
    re.IGNORECASE
)
```

#### Detection Rules
1. Traverse all actions recursively (same nesting pattern as complexity counting)
2. For each action, inspect `action["inputs"]` (if it's a dict)
3. For each key in the inputs dict, check if key matches `SECRET_KEY_PATTERN`
4. If it matches, check the value:
   - If `isinstance(value, str)` AND NOT `value.startswith("@")` → **HARDCODED SECRET FOUND**
   - Values starting with `@` are Power Automate expressions (safe - they reference parameters/variables)
5. **Never include the actual secret value in the output** - only the field name, action name, and a warning message

#### Output Per Warning
```python
{
    "action_name": "Get_Token",
    "field_path": "client_secret",
    "warning_type": "hardcoded-secret",
    "message": "Hardcoded value found for 'client_secret' in action 'Get_Token'. Consider using a secure input parameter or environment variable instead."
}
```

---

## Check 4: Environment Variable Validation

### What It Does
Fetches all environment variable definitions from Dataverse, masks sensitive values, and optionally validates URL-type variables against expected patterns.

### Dataverse API Query
```
GET /api/data/v9.2/environmentvariabledefinitions?
  $select=environmentvariabledefinitionid,schemaname,displayname,type,defaultvalue,description,ismanaged
  &$expand=environmentvariabledefinition_environmentvariablevalue($select=value)
  &$orderby=schemaname
  &$top=500
```

### Type Mapping
```python
ENV_VAR_TYPES = {
    100000000: "String",
    100000001: "Number",
    100000002: "Boolean",
    100000003: "JSON",
    100000004: "Data Source",
    100000005: "Secret",
}
```

### Value Resolution
Each variable has:
- `defaultvalue` - from the definition
- `value` - from the expanded `environmentvariabledefinition_environmentvariablevalue` (first item)
- `effective_value = current_value if current_value is not None else default_value`

### Sensitivity Detection (THREE layers)

A variable is marked sensitive if ANY of these match:

#### Layer 1: Dataverse Type
```python
type_code == 100000005  # Secret type
```

#### Layer 2: Name-Based Pattern (case-insensitive)
```python
SENSITIVE_NAME_PATTERN = re.compile(
    r"secret|password|apikey|api_?key|token|connection_?string|saskey|sas_?key|credential|function_?key|functions_?key",
    re.IGNORECASE
)
```
Check against the `schemaname` field.

#### Layer 3: Value-Based Pattern (case-insensitive)
```python
SENSITIVE_VALUE_PATTERN = re.compile(
    r"SharedAccessKey=|AccountKey=|[?&]code=[A-Za-z0-9+/=_-]{20,}|sig=[A-Za-z0-9%+/=]{20,}",
    re.IGNORECASE
)
```
Check against the `effective_value` field. This catches:
- Azure Service Bus connection strings (`SharedAccessKey=`)
- Azure Storage account keys (`AccountKey=`)
- Azure Function keys (`?code=<long-string>`)
- SAS tokens (`sig=<long-string>`)

#### Masking
If sensitive: replace all value fields with `"***"`. Only expose a `masked_value` showing first 4 chars + `***` (if you want partial visibility).

### URL Detection
A variable contains a URL if: `effective_value.strip().startswith("http://") or effective_value.strip().startswith("https://")`

### URL Validation (Diverging Variables)
When `required_url_strings` is provided:
- Only check String-type variables
- Only check values containing `://` (URL pattern)
- Same logic as endpoint validation: `any(pattern.lower() in value.lower() for pattern in required_url_strings)`
- Variables not matching any pattern → flagged as diverging
- Reason: `"Value does not match any required pattern: {pattern1}, {pattern2}, ..."`

### Output Fields Per Variable
```python
{
    "id": "guid",
    "schema_name": "assurance_FinanceFunctionUrl",
    "display_name": "Finance Function URL",
    "type": "String",
    "current_value": "https://func-dev-aop-...",  # or None/*** if sensitive
    "default_value": None,
    "effective_value": "https://func-dev-aop-...",  # or None/*** if sensitive
    "description": "URL for Finance Azure Function",
    "is_managed": True,
    "is_sensitive": False,
    "masked_value": None,  # or "a1b2***" for sensitive vars
    "is_diverging": False,
    "diverge_reason": None
}
```

---

## Check 5: Combined Integration Audit Report

### What It Does
Runs all checks above in parallel and produces a single consolidated report with risk assessment.

### Data Gathering (Parallel)
```python
async def generate_audit_report(profile, required_url_strings=None):
    endpoints, webhooks, flow_complexity, plugins, env_vars = await asyncio.gather(
        get_service_endpoints(100),
        get_webhook_registrations(100),
        analyze_flow_complexity(max_flows=50),
        get_plugin_assemblies(max_records=100),
        get_environment_variables(500, required_url_strings),
    )
```

### Risk Assessment Logic

Build a list of risk factors:

| Condition | Factor | Severity |
|-----------|--------|----------|
| Service endpoints exist | "External service endpoints configured" | Medium |
| Webhooks exist | "Webhook registrations configured" | Medium |
| Flows with HTTP actions exist | "Flows making external HTTP calls" | High |
| Flows with Critical complexity (>100) | "{N} flow(s) with Critical complexity" | Critical |
| Flows with High complexity (51-100) | "{N} flow(s) with High complexity" | High |
| Hardcoded secrets found | "{N} hardcoded secret(s) found in {M} flow(s)" | Critical |
| Sensitive env vars detected (String-type with secrets) | "{N} environment variable(s) contain sensitive values" | Medium |

### Overall Risk Level
```python
if any factor has severity "Critical": overall = "Critical"
elif any factor has severity "High": overall = "High"
elif any factor has severity "Medium": overall = "Medium"
else: overall = "Low"
```

### Recommendations (auto-generated based on findings)
- HTTP flows exist → "Review HTTP flows for proper error handling and retry logic"
- Critical complexity flows → "Consider refactoring critical complexity flows into smaller, modular flows"
- Hardcoded secrets → "Replace hardcoded secrets with environment variables or secure input parameters"
- Sensitive String-type env vars → "Consider using Dataverse Secret-type environment variables instead of String-type for sensitive values"

### Report Sections (Markdown)

The wiki report should follow this structure:

```markdown
# Integration Audit Report

**Environment:** {env_url}
**Generated:** {timestamp}

## Executive Summary

| Metric | Value |
|--------|-------|
| Power Automate Flows | {count} |
| Plugin Assemblies | {count} |
| Service Endpoints | {count} |
| Webhook Registrations | {count} |
| Environment Variables | {count} |
| Overall Risk Level | {risk_level} |

## CRITICAL: Diverging Service Endpoints
(Only if requiredUrlStrings provided AND flagged endpoints exist)

Required URL patterns: `{pattern1}`, `{pattern2}`

| Name | URL | Issue |
|------|-----|-------|
| SI.AZURE.Functions.GDPR | https://azfun-smartgdpr-client... | URL does not contain any of: dev-aop, aop-dev |

## WARNING: Diverging Environment Variables
(Only if requiredUrlStrings provided AND flagged variables exist)

| Schema Name | Display Name | Value | Reason |
|-------------|--------------|-------|--------|
| assurance_GDPRUrl | GDPR URL | https://wrong-env... | Value does not match... |

## Security Warnings
(Only if hardcoded secrets found in flows)

| Flow | Action | Field | Warning |
|------|--------|-------|---------|
| Finance Sync | Get_Token | client_secret | Hardcoded value found... |

## Environment Variables

Summary: {total} variables ({by_type_breakdown}), {sensitive_count} sensitive (masked)

| Schema Name | Display Name | Type | Value | Managed |
|-------------|--------------|------|-------|---------|
| assurance_FinanceFunctionUrl | Finance URL | String | https://func-dev-aop... | Yes |
| assurance_ClientSecret | Client Secret | String | *** | Yes |

## Risk Assessment

| Factor | Severity | Details |
|--------|----------|---------|
| External HTTP calls | High | 5 flows make external HTTP calls |
| Hardcoded secrets | Critical | 2 hardcoded secret(s) found in 1 flow(s) |

## Recommendations

- Replace hardcoded secrets with environment variables
- Review HTTP flows for proper error handling

## Outbound Integrations

### Service Endpoints
| Name | Type | URL | Auth | Steps |
|------|------|-----|------|-------|
(ALL rows - no truncation)

### Flows with HTTP/External Calls
| Flow Name | Connectors | URLs Called |
|-----------|------------|------------|
(ALL rows)

### Flow URL References
| Flow | Action | URL | Source | Env Var |
|------|--------|-----|--------|---------|
(ALL rows)

## Inbound Integrations

### Webhook Registrations
| Name | Entity | Message | Endpoint URL | Status |
|------|--------|---------|--------------|--------|
(ALL rows)

### Flows with External Triggers
| Flow Name | Trigger Type |
|-----------|-------------|

## Flow Complexity Analysis

| Risk Level | Range | Count |
|------------|-------|-------|
| Low | 0-20 | {n} |
| Medium | 21-50 | {n} |
| High | 51-100 | {n} |
| Critical | >100 | {n} |

Average Complexity Score: {avg}

### High/Critical Risk Flows
| Flow Name | Score | Risk Level |
|-----------|-------|------------|
(Sorted by score descending)

## Plugin Inventory

Total Assemblies: {count}

### Plugins with External Access
| Assembly Name | Isolation Mode | Description |
|---------------|---------------|-------------|

## All URL References (Consolidated)
| Source | Name | URL |
|--------|------|-----|
| Service Endpoint | SI.AZURE.Functions.Finance | https://func-dev-aop-... |
| Flow HTTP Action | Finance Sync / Send_Data | https://func-dev-aop-... |
| Environment Variable | assurance_FinanceFunctionUrl | https://func-dev-aop-... |
(ALL URLs from all sources in one table)
```

---

## Multi-Environment Comparison (NEW capability)

Beyond running the audit per environment, add a **cross-environment comparison mode** that compares results across dev/uat/prod:

### What to Compare

| Check | What to Detect |
|-------|---------------|
| Service endpoint URLs | Same endpoint name points to different URLs across envs (EXPECTED). Flag if same URL appears in multiple envs (BAD). |
| Environment variable values | URL variables should differ across envs. Flag if dev and prod have the same URL value. |
| Flow presence | Flows should be deployed to all envs. Flag gaps. |
| Flow complexity scores | Scores should be identical across envs (same flow definition). Flag divergence. |
| Plugin assemblies | Should match across envs. Flag missing plugins. |

### Cross-Environment URL Validation

For each environment, the pipeline provides the expected URL patterns:
```yaml
environments:
  dev:
    required_url_strings: ["dev-aop", "aop-dev"]
  uat:
    required_url_strings: ["uat-aop", "aop-uat"]
  prod:
    required_url_strings: ["prod-aop", "aop-prod"]
```

The comparison report should:
1. Run the single-env audit for each environment with its specific `required_url_strings`
2. Cross-reference: if a URL variable has the SAME value in dev and prod → flag as critical
3. Cross-reference: if a service endpoint has the SAME URL in dev and prod → flag as critical

---

## Pipeline Integration

### New Pipeline Template

Create a new template in `Azure-Pipelines-Templates`:

```
templates/automation-health/
├── health-check-stages.yml          # Existing: flow health
├── compare-environments.yml         # Existing: flow comparison
├── integration-audit-stages.yml     # NEW: integration audit
└── integration-audit-job.yml        # NEW: single-env audit job
```

### Pipeline Parameters

```yaml
parameters:
  - name: environments
    type: object
    # e.g. [{name: dev, requiredUrls: "dev-aop,aop-dev"}, {name: uat, ...}]
  - name: maxFlows
    type: number
    default: 50
  - name: publishWiki
    type: boolean
    default: true
  - name: wikiPath
    type: string
    default: "/Automation-Health/Integration-Audit"
```

### CLI Interface

```bash
# Single environment audit
python -m flow_health_monitor audit {profile} \
  --required-urls "dev-aop,aop-dev" \
  --max-flows 50 \
  --output-dir ./output \
  --publish-wiki

# Multi-environment audit comparison
python -m flow_health_monitor audit-compare {client} \
  --required-urls-dev "dev-aop" \
  --required-urls-uat "uat-aop" \
  --required-urls-prod "prod-aop" \
  --publish-wiki
```

### Exit Codes
- `0` = Audit complete, no diverging URLs or hardcoded secrets
- `1` = Audit complete, issues found (diverging URLs, secrets, critical flows)
- `2` = Audit failed (auth error, API error)

---

## Implementation Notes

### Performance
- Environment variables: query once, reuse the map for all flow URL resolution
- Flow definitions: fetched per flow (N API calls for N flows, limited by `max_flows`)
- Service endpoints + webhooks + plugins: 1 query each
- Use `asyncio.gather()` for parallel data collection

### Error Handling
- If one check fails, continue with the others and note the failure in the report
- If flow definition parsing fails for one flow, skip it and continue
- Return partial results on parse errors

### Secret Safety
- **NEVER** include actual secret values in reports, JSON output, or logs
- Mask with `***`
- The sensitivity detection patterns catch secrets in both variable names and values

### Portability from TypeScript
All the logic is simple:
- String matching (substring, regex)
- JSON traversal (recursive dict/list walking)
- No dependencies on MCP SDK or TypeScript-specific libraries
- The Dataverse API queries are identical (same OData endpoints)

---

## Testing Plan

1. Run against `mcptests.crm4.dynamics.com` (safe test environment)
2. Verify: service endpoint list matches MCP tool output
3. Verify: environment variable list matches MCP tool output
4. Verify: flow complexity scores match MCP tool output
5. Verify: secret detection catches the same fields
6. Verify: URL validation flags the same diverging items
7. Verify: sensitive values are masked (check JSON + Markdown output)
8. Verify: wiki publishing works
9. Run multi-env comparison against a client with dev+uat+prod
