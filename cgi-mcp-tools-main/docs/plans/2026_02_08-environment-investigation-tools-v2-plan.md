# Environment Investigation Tools v2 - Implementation Plan

**Date:** 2026-02-08
**Author:** Claude (with 7 parallel investigation agents)
**Package:** `@mcp-consultant-tools/powerplatform` (read-only)
**Core Service:** `@mcp-consultant-tools/powerplatform-core`
**Status:** Plan - Decisions Resolved

---

## Executive Summary

This plan improves 4 existing integration audit tools and adds 1 new tool to the PowerPlatform read-only package. The improvements focus on:

1. **URL validation** - Detect misconfigured service endpoints, flow HTTP calls, and environment variables pointing at the wrong environment
2. **Slimmer output** - Remove noisy fields from `get-service-endpoints`
3. **No more truncation** - `gen-integration-audit` will always show ALL rows
4. **URL extraction from flows** - `analyze-flow-complexity` will list every URL a flow calls
5. **Hardcoded secret detection** - Warn when flows contain hardcoded credentials
6. **New tool: `get-env-variables`** - Query and validate PowerPlatform environment variables
7. **Context-friendly output** - `outputFormat` parameter to control output size
8. **Bug fix** - Contract type mapping is WRONG in the MCP tools (codes 2-6 are mismatched)

### Tool Summary

| Tool | Status | Key Changes |
|------|--------|-------------|
| `get-service-endpoints` | IMPROVE | Slim output (5 fields), add `requiredUrlStrings` for URL validation |
| `analyze-flow-complexity` | IMPROVE | Extract URLs from flows, detect hardcoded secrets, resolve env vars |
| `get-env-variables` | NEW | Query Dataverse environment variables, validate URL values |
| `gen-integration-audit` | IMPROVE | Remove ALL truncation, add "Diverging URLs" section, integrate sub-tool data |
| `get-webhook-registrations` | MINOR | No changes planned (already clean) |

### Critical Bug Found

The contract type mapping in `IntegrationAuditService.ts` (lines 173-181) is **incorrect**. See [Section 8](#8-critical-bug-fix-contract-type-mapping) for details and fix.

---

## Table of Contents

1. [Tool 1: get-service-endpoints](#1-get-service-endpoints)
2. [Tool 2: analyze-flow-complexity](#2-analyze-flow-complexity)
3. [Tool 3: get-env-variables (NEW)](#3-get-env-variables-new)
4. [Tool 4: gen-integration-audit](#4-gen-integration-audit)
5. [Naming Conventions Review](#5-naming-conventions-review)
6. [Health Monitor Consistency Analysis](#6-health-monitor-consistency-analysis)
7. [Large Output / Context Window Solution](#7-large-output--context-window-solution)
8. [Critical Bug Fix: Contract Type Mapping](#8-critical-bug-fix-contract-type-mapping)
9. [Implementation Order and Dependencies](#9-implementation-order-and-dependencies)
10. [Pipeline Integration Considerations (Future)](#10-pipeline-integration-considerations-future)
11. [Files to Modify](#11-files-to-modify)

---

## 1. get-service-endpoints

### Current State
- Returns 11 fields per endpoint including noisy ones (contractType, authType, connectionMode, description, messageStepCount, isManaged)
- No URL validation capability
- Output is raw JSON

### Proposed Changes

#### 1a. Slim Output
Keep only: `id`, `name`, `url`, `createdOn`, `modifiedOn`

**Approach:** Keep the existing `ServiceEndpoint` interface and `getServiceEndpoints()` method unchanged (used by `gen-integration-audit`). Add a new slim interface and validated method:

```typescript
// New types
export interface ServiceEndpointSlim {
  id: string;
  name: string;
  url: string;
  createdOn: string;
  modifiedOn: string;
}

export interface ServiceEndpointValidation {
  endpoint: ServiceEndpointSlim;
  urlIssue: string | null;  // null = OK, string = reason flagged
}

export interface ServiceEndpointsValidatedResult {
  flaggedEndpoints: ServiceEndpointValidation[];
  allEndpoints: ServiceEndpointSlim[];
  summary: { total: number; flaggedCount: number; };
}
```

#### 1b. URL Validation
Add `requiredUrlStrings` parameter (array of strings). When provided:
- Check each endpoint URL: `url.toLowerCase().includes(str.toLowerCase())` for each string
- If URL matches **any** string -> OK
- If URL matches **none** -> Flagged
- If URL is null/empty -> Flagged with "No URL configured"

#### 1c. New Service Method

```typescript
async getServiceEndpointsValidated(
  maxRecords: number = 100,
  requiredUrlStrings?: string[]
): Promise<ServiceEndpointsValidatedResult>
```

Internally calls existing `getServiceEndpoints()` and slims/validates the result. Zero new API calls.

#### 1d. Tool Registration Changes
- Add `requiredUrlStrings: z.array(z.string()).optional()` parameter
- Output as markdown table instead of raw JSON
- "CRITICAL: Service Endpoints to Review" section at top when flagged items exist

#### 1e. Output Example (with `requiredUrlStrings: ['dev-aop', 'aop-dev']`)

```markdown
## CRITICAL: Service Endpoints to Review

1 endpoint(s) flagged:

| Name | URL | Issue |
|------|-----|-------|
| SI.AZURE.Functions.GDPR | https://azfun-smartgdpr-client.azurewebsites.net/api/RequestHandler | URL does not contain any of: dev-aop, aop-dev |

---

## All Service Endpoints (3 found)

| Name | URL | Created | Modified |
|------|-----|---------|----------|
| SI.AZURE.Functions.Finance | https://func-dev-aop-smart-finance-uks-01.azurewebsites.net/api/... | 2025-03-28 | 2025-11-21 |
| SI.AZURE.Functions.GDPR | https://azfun-smartgdpr-client.azurewebsites.net/api/RequestHandler | 2025-03-28 | 2025-03-28 |
| SI.AZURE.Functions.Membership | https://func-dev-aop-smart-membership-uks-01.azurewebsites.net/api/... | 2025-03-28 | 2025-10-14 |
```

#### Files to Modify
| File | Change | Lines |
|------|--------|-------|
| `powerplatform-core/src/services/IntegrationAuditService.ts` | Add slim types + `getServiceEndpointsValidated()` | +55 |
| `powerplatform/src/PowerPlatformService.ts` | Add wrapper method | +6 |
| `powerplatform/src/index.ts` | Update tool registration | ~30 changed |
| `powerplatform-core/src/services/index.ts` | Export new types | +3 |

---

## 2. analyze-flow-complexity

### Current State
- Calculates complexity scores with weighted scoring (actions, connectors, HTTP, premium, loops, etc.)
- Tracks connector names and trigger types
- Does NOT extract URLs, does NOT detect hardcoded secrets, does NOT resolve environment variables

### Proposed Changes

#### 2a. New Utility: `flow-url-extractor.ts`

Create `packages/powerplatform-core/src/utils/flow-url-extractor.ts` (~250 lines):

**URL Extraction** - Recursive traversal of flow definition actions (same pattern as `extractComplexityFactors`):

| Location in Flow JSON | What to Extract |
|---|---|
| `actions.*.inputs.uri` (Http type) | Direct URL or `@parameters()` env var reference |
| `actions.*.inputs.parameters.uri` (OpenApiConnection) | URL from connector parameters |
| `actions.*.inputs.parameters.url` (OpenApiConnection) | URL from connector parameters |
| `triggers.*.inputs.uri` | Trigger URLs |
| `definition.parameters.*` with `metadata.schemaId` containing "environmentvariable" | Env var declarations |

```typescript
export interface FlowUrlReference {
  actionName: string;
  url: string | null;                    // Actual URL if literal
  environmentVariable: string | null;    // Env var name if referenced
  environmentVariableValue: string | null; // Resolved value from Dataverse
  source: string;                        // "Http action", "OpenApiConnection", etc.
}

export function extractUrlsFromFlowDefinition(
  flowDefinition: Record<string, unknown>,
  envVarMap?: Map<string, string>
): FlowUrlReference[];
```

**Secret Detection** - Scan action inputs for hardcoded credentials:

```typescript
export interface SecretWarning {
  actionName: string;
  fieldPath: string;
  warningType: 'hardcoded_client_id' | 'hardcoded_secret' | 'hardcoded_api_key' | 'hardcoded_password';
  message: string;
}

// Patterns to detect:
const SECRET_FIELD_PATTERNS = /client_secret|clientSecret|password|api_key|apiKey|secret/i;

// Only flag if value is a LITERAL string (not an @expression or @parameters() reference)
function isHardcoded(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  return !value.startsWith('@');
}

export function detectHardcodedSecrets(
  flowDefinition: Record<string, unknown>
): SecretWarning[];
```

#### 2b. Environment Variable Resolution

Add to `IntegrationAuditService`:

```typescript
async queryEnvironmentVariables(): Promise<Map<string, string>> {
  // Single API call to get all env var definitions + values
  // Returns Map<schemaName, effectiveValue>
  // Used by flow URL extraction to resolve @parameters() references
}
```

This is called ONCE per analysis run (not per flow). The env var map is then passed to `extractUrlsFromFlowDefinition()`.

#### 2c. Updated Interfaces

```typescript
export interface FlowComplexityAnalysis {
  id: string;
  name: string;
  complexity: FlowComplexityResult;
  connectors: string[];
  triggerType: string;
  state: string;
  // NEW:
  urls: FlowUrlReference[];
  secretWarnings: SecretWarning[];
  environmentVariables: string[];  // Referenced env var names
}

export interface FlowComplexityResult_Full {
  flows: FlowComplexityAnalysis[];
  summary: {
    total: number;
    byRiskLevel: Record<RiskLevel, number>;
    averageComplexity: number;
    highRiskFlows: string[];
    // NEW:
    flowsWithSecretWarnings: string[];
    totalUrlsFound: number;
    totalSecretWarnings: number;
    uniqueEnvironmentVariables: string[];
  };
}
```

#### 2d. Performance Impact

| Operation | API Calls | Notes |
|---|---|---|
| Existing: Get flow list | 1 | Unchanged |
| Existing: Get each flow definition | N (per flow) | Unchanged |
| NEW: Query all env vars | 1 | Single call, cached for the run |
| NEW: URL extraction per flow | 0 | In-memory parsing only |
| NEW: Secret detection per flow | 0 | In-memory scanning only |

**Total additional API calls: 1** (for environment variables). All other new work is in-memory.

#### Files to Modify
| File | Change | Lines |
|------|--------|-------|
| NEW: `powerplatform-core/src/utils/flow-url-extractor.ts` | URL extraction + secret detection utilities | ~250 |
| `powerplatform-core/src/services/IntegrationAuditService.ts` | Add `queryEnvironmentVariables()`, wire into `analyzeFlowComplexity()` | +40 |
| `powerplatform-core/src/utils/complexity-calculator.ts` | NO CHANGES (URL extraction is separate concern) | 0 |
| `powerplatform/src/index.ts` | Update tool description | ~10 changed |

---

## 3. get-env-variables (NEW)

### Purpose
Query PowerPlatform environment variables from Dataverse and optionally validate URL values against expected naming patterns.

### Dataverse API

**Single query with $expand:**
```
api/data/v9.2/environmentvariabledefinitions?
  $select=environmentvariabledefinitionid,schemaname,displayname,type,defaultvalue,description,statecode,ismanaged
  &$expand=environmentvariabledefinition_environmentvariablevalue($select=value)
  &$filter=statecode eq 0
  &$orderby=schemaname
  &$top=500
```

**Type values:** 100000000=String, 100000001=Number, 100000002=Boolean, 100000003=JSON, 100000004=DataSource, 100000005=Secret

### Interfaces

```typescript
export interface EnvironmentVariable {
  id: string;
  schemaName: string;
  displayName: string;
  type: 'String' | 'Number' | 'Boolean' | 'JSON' | 'DataSource' | 'Secret';
  currentValue: string | null;
  defaultValue: string | null;
  effectiveValue: string | null;  // currentValue ?? defaultValue
  description: string | null;
  isManaged: boolean;
  isSensitive: boolean;
  maskedValue: string | null;     // For sensitive vars: first 4 chars + '***'
}

export interface DivergingVariable {
  variable: EnvironmentVariable;
  reason: string;
}

export interface EnvironmentVariablesResult {
  divergingVariables: DivergingVariable[];
  allVariables: EnvironmentVariable[];
  summary: {
    total: number;
    withValues: number;
    withoutValues: number;
    byType: Record<string, number>;
    sensitiveCount: number;
    urlVariableCount: number;
    divergingCount: number;
  };
}
```

### Security: Sensitive Variable Masking

| Pattern in schemaName | Action |
|---|---|
| `clientsecret`, `secret`, `password`, `apikey` (case-insensitive) | Mask: first 4 chars + `***` |
| `clientid` | Show in full (GUIDs are less sensitive, noted as clientid) |
| All others | Show in full |

For sensitive variables: `currentValue`, `defaultValue`, `effectiveValue` all set to null. Only `maskedValue` populated.

### URL Detection

Simple check: `value.trim()` starts with `http://` or `https://`. This covers all real-world PowerPlatform env var URLs.

### Tool Registration

```typescript
server.tool(
  "get-env-variables",
  `Get environment variables defined in the Dataverse environment and optionally validate URL values.
  ...`,
  {
    requiredUrlStrings: z.array(z.string()).optional(),
    includeAllValues: z.boolean().optional(),  // Default: true if no requiredUrlStrings, false if provided
    maxRecords: z.number().optional(),          // Default: 500
  },
  async (args) => { ... }
);
```

### Output Examples

**With validation (`requiredUrlStrings: ['dev-aop']`):**
```markdown
## Diverging URLs/Variables (2 found)

| Variable | Display Name | URL Value | Reason |
|----------|--------------|-----------|--------|
| assurance_GDPRFunctionUrl | GDPR Function URL | https://azfun-smartgdpr-client... | URL does not contain any of: dev-aop |

## Summary
- Total variables: 45
- URL variables: 12
- Sensitive (masked): 3
- **Diverging URLs: 2**
```

**Without validation (full listing):**
```markdown
## Summary
- Total variables: 45 ...

## All Environment Variables (45)

| Schema Name | Display Name | Type | Value |
|-------------|--------------|------|-------|
| assurance_FinanceFunctionUrl | Finance Function URL | String | https://func-dev-aop-smart-finance-uks-01... |
| assurance_MembershipClientSecret | Membership Client Secret | Secret | a1b2*** |
```

### Files to Modify
| File | Change | Lines |
|------|--------|-------|
| `powerplatform-core/src/services/IntegrationAuditService.ts` | Add types + `getEnvironmentVariables()` method + `isLikelyUrl()` helper | +120 |
| `powerplatform/src/PowerPlatformService.ts` | Add wrapper | +5 |
| `powerplatform/src/index.ts` | Add tool registration | +70 |

### Design Note
If `IntegrationAuditService.ts` exceeds 1000 lines after this addition (~795 current + ~120 new + other changes), extract to a new `EnvironmentVariableService.ts`.

---

## 4. gen-integration-audit

### Current Problem: Truncation
There are **13 truncation points** in `generateMarkdownReport()` that must ALL be removed:

| # | Line | What's Truncated |
|---|------|---|
| 1 | 684 | `endpoints.slice(0, 10)` - Service endpoint rows |
| 2 | 685-686 | `url.substring(0, 50)` - URL display |
| 3 | 690-693 | "X more endpoints" message |
| 4 | 700 | `httpFlows.slice(0, 10)` |
| 5 | 704-706 | "...and X more flows" |
| 6 | 719 | `webhooks.slice(0, 10)` |
| 7 | 723-726 | "X more webhooks" |
| 8 | 733 | `externalTriggerFlows.slice(0, 10)` |
| 9 | 736-738 | "...and X more flows" |
| 10 | 758 | `highRiskFlows.slice(0, 10)` |
| 11 | 764-766 | "...and X more high-risk flows" |
| 12 | 779 | `externalPlugins.slice(0, 10)` |
| 13 | 782-784 | "...and X more plugins" |

**Fix:** Replace every `.slice(0, 10)` with the full array, remove every "more" message block, show full URLs.

### New: "CRITICAL: Diverging URLs" Section

When `requiredUrlStrings` is provided, add a new section **immediately after Executive Summary**:

```markdown
## CRITICAL: Diverging URLs

The following URLs do NOT contain any of the required strings: `dev-aop`, `aop-dev`

### Service Endpoints with Diverging URLs
| Name | URL | Why Flagged |
|------|-----|-------------|
| SI.AZURE.Functions.GDPR | https://azfun-smartgdpr-client... | Missing: dev-aop, aop-dev |

### Flow HTTP Calls with Diverging URLs
| Flow Name | URL | Source | Why Flagged |
|-----------|-----|--------|-------------|
| Finance Sync | https://other-env... | HTTP action: Send_Finance_Data | Missing: dev-aop, aop-dev |

### Environment Variables with Diverging Values
| Variable Name | Value | Why Flagged |
|---------------|-------|-------------|
| assurance_FinanceApiUrl | https://wrong-env... | Missing: dev-aop, aop-dev |

**Summary:** 3 of 15 URLs are flagged for review.
```

### Integration with Improved Sub-tools

**Current data flow:**
```
generateAuditReport() → getServiceEndpoints() + getWebhookRegistrations() + analyzeFlowComplexity() + getPluginAssemblies()
```

**Enhanced data flow:**
```
generateAuditReport(maxFlows, requiredUrlStrings?) →
  getServiceEndpoints()              → endpoints with URLs
  getWebhookRegistrations()          → webhook steps
  analyzeFlowComplexity()            → complexity + URLs from flows + secret warnings
  getPluginAssemblies()              → plugin inventory
  NEW: getEnvironmentVariables()     → env vars with URL validation
```

### Fix: Populate `targetUrls` (Currently Empty)

Line 476 currently has `targetUrls: []` with comment "URLs would require deeper parsing". This will now be populated from the enhanced flow complexity data (URL extraction from flows).

### Report Structure (After)

```
# Integration Audit Report
## Executive Summary
## CRITICAL: Diverging URLs          ← NEW (only when requiredUrlStrings provided)
## Risk Assessment
## Security Warnings                 ← NEW (hardcoded secrets detected in flows)
## Outbound Integrations (ALL rows, full URLs)
  ### Service Endpoints
  ### Flows with HTTP/External Calls (with actual URLs)
## Inbound Integrations (ALL rows)
  ### Webhook Registrations
  ### Flows with External Triggers
## Flow Complexity Analysis (ALL rows)
## Environment Variables             ← NEW
## Plugin Inventory (ALL rows)
```

### File Size Consideration

`IntegrationAuditService.ts` is ~795 lines. The `generateMarkdownReport()` method alone is ~170 lines and will grow with the new sections. **Recommendation:** Extract `generateMarkdownReport()` into `packages/powerplatform-core/src/utils/audit-report-formatter.ts` (~250 lines) to keep the service file under the limit.

### Files to Modify
| File | Change | Lines |
|------|--------|-------|
| `powerplatform-core/src/services/IntegrationAuditService.ts` | Add `requiredUrlStrings` param, integrate env vars, fix targetUrls | ~30 changed |
| NEW: `powerplatform-core/src/utils/audit-report-formatter.ts` | Extract + rewrite markdown generation (no truncation, new sections) | ~300 |
| `powerplatform/src/index.ts` | Add `requiredUrlStrings` param to tool registration | ~5 changed |

---

## 5. Naming Conventions Review

### Tool Names - All Consistent, No Changes Needed

| Tool | Status | Rationale |
|---|---|---|
| `get-service-endpoints` | KEEP | Matches `get-*` pattern used by 25+ PP read tools |
| `get-webhook-registrations` | KEEP | Same pattern |
| `analyze-flow-complexity` | KEEP | Unique verb appropriate for unique operation |
| `gen-integration-audit` | KEEP | Already published; renaming = breaking change |
| `get-env-variables` | NEW | Matches `get-*` pattern; "verify" misleading when used without validation params |

**No shared prefix** for investigation tools - the PP read package doesn't use prefixes (unlike `spo-`, `ghe-`, etc.), and adding one would break consistency with the 37 other PP tools.

### Shared Parameter Names (Cross-Tool Standard)

| Parameter | Name | Type | Used In |
|---|---|---|---|
| URL validation strings | `requiredUrlStrings` | `z.array(z.string()).optional()` | All 4+1 tools |
| Max records | `maxRecords` | `z.number().optional()` | endpoints, webhooks, env-vars |
| Max flows | `maxFlows` | `z.number().optional()` | flow-complexity, audit |
| Include all values | `includeAllValues` | `z.boolean().optional()` | env-vars only |
| Output format | `outputFormat` | `z.enum(["summary","full"]).optional()` | All tools (see Section 7) |

### Why NOT `clientCode` + `envCode` Parameters

The agent should construct `requiredUrlStrings` from its knowledge of the client/environment. This keeps the tools:
- **Generic** - Not coupled to SI naming conventions
- **Reusable** - Works for any client with any naming pattern
- **Pipeline-friendly** - The Health Monitor can pass different patterns per client

### Standardized Output for Flagged URLs

All tools use the same pattern:
- **Section name:** "URL Validation Results" (or "CRITICAL: Diverging URLs" in the audit report)
- **Table columns:** Source | URL | Issue
- **Summary line:** "X of Y URLs flagged for review"

---

## 6. Health Monitor Consistency Analysis

### Critical Finding: Contract Type Mapping Bug

The MCP `CONTRACT_TYPES` mapping in `IntegrationAuditService.ts` (lines 173-181) is **incorrect**:

| Code | MCP (WRONG) | Health Monitor (CORRECT) |
|------|-------------|--------------------------|
| 1 | OneWay | One-Way |
| 2 | **TwoWay** | **Queue** |
| 3 | **Queue** | **REST** |
| 4 | **Topic** | **Two-Way** |
| 5 | **Webhook** | **Topic** |
| 6 | **EventHub** | **Queue (Persistent)** |
| 7 | not mapped | **Event Hub** |
| 8 | not mapped | **Webhook** |
| 9 | not mapped | **Event Grid** |

See [Section 8](#8-critical-bug-fix-contract-type-mapping) for the fix.

### Model Comparison Summary

| Component | Fields Match? | Key Differences |
|---|---|---|
| ServiceEndpoint | PARTIAL | MCP has description/createdOn/stepCount; Python has namespace/messageFormat |
| Cloud Flow | YES | MCP fetches more fields; Python follows nextLink for ALL flows |
| PluginStep | YES | MCP uses `statuscode` for enabled; Python uses `statecode` (both work) |
| Plugin Assembly | PARTIAL | Python has version/sourceType/culture; MCP doesn't |

### Capability Gap Analysis

| Capability | MCP Tools | Health Monitor |
|---|---|---|
| Flow complexity scoring | YES | NO |
| Integration audit report | YES | NO |
| Webhook analysis | YES | NO |
| HTTP flow detection | YES | NO |
| Cross-environment comparison | NO | YES |
| OOTB workflow monitoring | NO | YES |
| Plugin trace log analysis | NO | YES |
| Flow run health aggregation | NO | YES |

### Portability Recommendations for New Features

1. **URL validation logic** should use simple substring matching (no regex) - trivially portable to Python
2. **Env variable checking** uses standard Dataverse API - same queries work in Python
3. **Secret detection patterns** are string-based - portable as a shared JSON config
4. **Complexity scoring weights** could be extracted to a shared JSON config file that both systems read:
   ```json
   {
     "weights": { "actionBase": 1, "uniqueConnector": 2, "httpConnector": 5, ... },
     "riskThresholds": { "low": 20, "medium": 50, "high": 100 },
     "premiumConnectors": ["sql", "azuresql", ...],
     "httpConnectors": ["http", "httpwebhook", ...]
   }
   ```

---

## 7. Large Output / Context Window Solution

### The Problem
Tool outputs can be thousands of lines. This consumes agent context window tokens rapidly.

### Recommended Approach: `outputFormat` Parameter

Each tool gets an optional `outputFormat` parameter:
- **`"summary"` (default)** - Concise analysis: flagged items, statistics, risk scores. Context-friendly.
- **`"full"`** - Complete data: all rows, all fields. For human review or file storage.

```typescript
outputFormat: z.enum(["summary", "full"]).optional()
  .describe("'summary' (default): analysis + flagged items only; 'full': complete data")
```

### Why This Works
- The agent rarely needs raw data - it needs analysis results, flagged items, risk scores
- The agent can call `summary` first, then `full` only if it needs to drill in
- The agent can store `full` output to `.claude/.context/mcp/` per the existing Dynamic Context Management pattern
- Zero infrastructure changes needed - works with current MCP SDK
- Fully backward compatible (optional param, defaults to summary)

### Summary Output Contains
- Statistics and counts
- Flagged/anomalous items
- Risk scores and categorizations
- Footer: "Call with `outputFormat='full'` for complete data"

### Alternatives Considered and Rejected
| Approach | Why Rejected |
|---|---|
| Tool writes local file | MCP server shouldn't write to host filesystem; security concern |
| `outputToFile` parameter | Same filesystem access issues |
| Automatic threshold truncation | Non-deterministic behavior |
| MCP `resource_link` type | Protocol-correct but client support uncertain |
| Content `audience` annotations | Claude Code may not honor them currently |

### Future: MCP Resources (v3+)
The MCP protocol supports `resource_link` content type, which would allow tools to return a summary + a URI to fetch full data on demand. When Claude Code supports this, it would be the cleanest solution.

---

## 8. Critical Bug Fix: Contract Type Mapping

### Location
`packages/powerplatform-core/src/services/IntegrationAuditService.ts`, lines 173-181

### Current (WRONG)
```typescript
const CONTRACT_TYPES: Record<number, string> = {
  1: 'OneWay',
  2: 'TwoWay',    // WRONG - should be Queue
  3: 'Queue',      // WRONG - should be REST
  4: 'Topic',      // WRONG - should be Two-Way
  5: 'Webhook',    // WRONG - should be Topic
  6: 'EventHub',   // WRONG - should be Queue (Persistent)
};
```

### Correct (per Dataverse schema and Health Monitor)
```typescript
const CONTRACT_TYPES: Record<number, string> = {
  1: 'OneWay',
  2: 'Queue',
  3: 'REST',
  4: 'TwoWay',
  5: 'Topic',
  6: 'Queue (Persistent)',
  7: 'EventHub',
  8: 'Webhook',
  9: 'EventGrid',
};
```

**Impact:** This affects the `contractType` field in all service endpoint responses and the audit report "By Type" summary. Should be fixed immediately.

---

## 9. Implementation Order and Dependencies

```
Phase 0: Bug Fix (immediate)
  └── Fix CONTRACT_TYPES mapping

Phase 1: Foundation (no dependencies)
  ├── 1a. Create flow-url-extractor.ts (URL extraction + secret detection utilities)
  ├── 1b. Create audit-report-formatter.ts (extract from IntegrationAuditService)
  └── 1c. Add outputFormat param pattern to core

Phase 2: Service Methods (depends on Phase 1)
  ├── 2a. Add getServiceEndpointsValidated() to IntegrationAuditService
  ├── 2b. Add getEnvironmentVariables() to IntegrationAuditService
  ├── 2c. Add queryEnvironmentVariables() (env var map for flow resolution)
  └── 2d. Wire flow-url-extractor into analyzeFlowComplexity()

Phase 3: Tool Registrations (depends on Phase 2)
  ├── 3a. Update get-service-endpoints registration
  ├── 3b. Update analyze-flow-complexity registration
  ├── 3c. Add get-env-variables registration (NEW)
  └── 3d. Update gen-integration-audit registration (remove truncation, add sections)

Phase 4: Testing & Documentation
  ├── 4a. Build and test all tools locally
  ├── 4b. MCP local testing (mcp-local-tester agent)
  ├── 4c. Update docs/documentation/powerplatform.md
  ├── 4d. Update docs/technical/POWERPLATFORM_TECHNICAL.md
  ├── 4e. Update packages/powerplatform/CLAUDE.md
  └── 4f. Update README.md tool counts
```

### Estimated Effort
| Phase | New Files | Modified Files | New Lines | Changed Lines |
|---|---|---|---|---|
| 0 | 0 | 1 | 0 | ~10 |
| 1 | 2 | 0 | ~550 | 0 |
| 2 | 0 | 2 | ~200 | ~50 |
| 3 | 0 | 1 | ~70 | ~100 |
| 4 | 0 | 3-4 | ~50 | ~30 |
| **Total** | **2** | **~7** | **~870** | **~190** |

---

## 10. Pipeline Integration Considerations (Future)

> **Note:** This section is for planning context only - no implementation in this version.

### Goal
Run these tools in a pipeline against multiple client environments and compare results across environments.

### Approach
The Automation Health Monitor already has:
- Multi-environment scanning infrastructure
- Pipeline templates for daily/weekly runs
- Teams notifications and wiki publishing
- The same Dataverse API access patterns

The new URL validation and env variable checking logic should be designed to be **portable to Python** (which it is - simple substring matching, standard Dataverse queries). In a future phase:

1. Port URL validation logic to `Automation-Health-Monitor/flow_health_monitor/core/`
2. Add environment variable scanning to the Health Monitor
3. Add cross-environment URL comparison (verify URLs are different across environments)
4. Port complexity scoring weights to shared JSON config

### Cross-Environment URL Comparison
Beyond verifying each environment's URLs match expectations, compare environments to ensure they are all DIFFERENT:
- Dev endpoints should NOT point at prod URLs
- Prod endpoints should NOT point at dev URLs
- Each environment should have unique URL patterns

This is the Health Monitor's domain (multi-env comparison) and should not be in the MCP tools.

---

## 11. Files to Modify

### New Files
| File | Purpose | Est. Lines |
|---|---|---|
| `powerplatform-core/src/utils/flow-url-extractor.ts` | URL extraction + secret detection from flow definitions | ~250 |
| `powerplatform-core/src/utils/audit-report-formatter.ts` | Markdown report generation (extracted from IntegrationAuditService) | ~300 |

### Modified Files
| File | Current Lines | Changes |
|---|---|---|
| `powerplatform-core/src/services/IntegrationAuditService.ts` | ~795 | Fix CONTRACT_TYPES, add slim types, add validated methods, add env var query, extract markdown generation |
| `powerplatform-core/src/services/index.ts` | varies | Export new types |
| `powerplatform-core/src/utils/index.ts` | varies | Export new utilities |
| `powerplatform/src/PowerPlatformService.ts` | varies | Add wrapper methods |
| `powerplatform/src/index.ts` | ~2750 | Update 3 tool registrations, add 1 new tool |
| `packages/powerplatform/CLAUDE.md` | varies | Document new tools and params |
| `docs/documentation/powerplatform/*.md` | varies | Document new capabilities |

### File Size Projections
| File | Before | After | Within Limit? |
|---|---|---|---|
| IntegrationAuditService.ts | ~795 | ~700 (after extracting markdown gen) | YES |
| audit-report-formatter.ts | 0 (new) | ~300 | YES |
| flow-url-extractor.ts | 0 (new) | ~250 | YES |
| index.ts (powerplatform) | ~2750 | ~2850 | WATCH (large but tools file) |

---

## Decisions (Resolved)

1. **`$expand` navigation property:** Verify during implementation and testing what works best. Try `environmentvariabledefinition_environmentvariablevalue` first; fall back to two separate queries joined in code if $expand doesn't resolve correctly. Determine the best approach through testing.

2. **Env var `type: 100000005` (Secret):** Start with pattern-based detection (matching against `clientsecret`, `secret`, `password`, `apikey` in schema names). Test against a real environment so the output can be reviewed, then adjust if the native Dataverse Secret type needs special handling.

3. **Output format default:** `outputFormat` defaults to `"summary"`. This is the better experience for agents even though existing callers were getting full data before.

4. **Contract type fix:** Include in this work (Phase 0). Not a separate PR - ship it as part of the v2 improvements.
