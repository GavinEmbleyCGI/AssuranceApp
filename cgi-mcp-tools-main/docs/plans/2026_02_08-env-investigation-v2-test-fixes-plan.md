# Environment Investigation Tools v2 - Test Fixes Plan

**Date:** 2026-02-08
**Branch:** `release/27.0`
**Triggered by:** Test results from `.claude/.context/test-tools-summary.md`
**Tests:** 12/12 passed, 5 issues found (1 CRITICAL, 1 MEDIUM, 3 LOW)

---

## Issues Summary

| # | Severity | Issue | Root Cause |
|---|----------|-------|------------|
| 1 | CRITICAL | Secrets exposed in plain text in env vars | Only `type=Secret` is masked; String-type vars with secret-like names are not |
| 2 | MEDIUM | Summary mode still verbose for audit | `appendEnvironmentVariables()` shows ALL env vars in both summary and full modes |
| 3 | LOW | Env var URL validation missing from audit report | `divergingVariables` from `getEnvironmentVariables()` result is never passed to the formatter |
| 4 | LOW | No Security Warnings for sensitive env vars | Security Warnings section only covers flow hardcoded secrets, not exposed env var secrets |
| 5 | LOW | No URL references aggregation | No consolidated view of all URLs found across the environment |

---

## Fix 1: Name-Based Secret Detection (CRITICAL)

### Problem

In `IntegrationAuditService.ts` `getEnvironmentVariables()` (line 434):
```typescript
const isSensitive = typeNum === 100000005;  // Only Secret type
```

This misses String-type vars whose **names** contain secret-like patterns. Real-world examples from dev-aop:
- `assurance_SmartAuthAzureADClientSecret` - Azure AD client secret (type: String)
- `assurance_GraphCredentials` - Contains Secret + Password in JSON (type: String)
- `assurance_zoomclientsecret` - Zoom client secret (type: String)
- `assurance_GraphSecret` - Graph API secret (type: String)
- `assurance_aopfunctionskey` - Azure Function key (type: String)
- `assurance_membershipddinvoiceservicebus` - Full SAS connection string (type: String)
- `assurance_SpoFolderClientSecret` - SharePoint client secret (type: String)
- `assurance_SmartAuthFunctionAppKey` - Function App key (type: String)
- `assurance_SmartAuthWebApiToken` - Full JWT token (type: String)
- `assurance_SPG_SetupPaymentURL` - Contains function code in URL (type: String)

### Fix

**File:** `packages/powerplatform-core/src/services/IntegrationAuditService.ts`

Add a name-based sensitivity detection pattern near the top of the file (after the existing type maps):

```typescript
/**
 * Patterns to detect sensitive environment variables by schema name.
 * Case-insensitive matching against the schema name.
 */
const SENSITIVE_NAME_PATTERNS = /secret|password|apikey|api_key|token|connectionstring|saskey|sas_key|credential|functionkey|functionskey|functionappkey/i;
```

In `getEnvironmentVariables()`, change the sensitivity check from:
```typescript
const isSensitive = typeNum === 100000005;
```
to:
```typescript
const isSensitive = typeNum === 100000005 || SENSITIVE_NAME_PATTERNS.test(ev.schemaname as string);
```

This ensures:
1. All `type=Secret` vars remain masked (existing behavior)
2. String/JSON vars with secret-like names are now ALSO masked
3. The `maskedValue` field is populated for both cases
4. The formatter's existing display logic (`v.isSensitive ? '***' : value`) already handles this correctly

### Impact
- `get-env-variables` tool output: sensitive String vars now show `***` instead of actual values
- `gen-integration-audit` report: same masking in the Environment Variables table
- No interface changes needed - `isSensitive` and `maskedValue` fields already exist

### Lines Changed: ~3

---

## Fix 2: Summary Mode Env Vars in Audit (MEDIUM)

### Problem

In `audit-report-formatter.ts`, the `appendEnvironmentVariables()` function (line 175-190) renders the full env vars table regardless of output mode. In summary mode, the audit report still shows all 75+ rows.

### Fix

**File:** `packages/powerplatform-core/src/utils/audit-report-formatter.ts`

Modify `appendEnvironmentVariables()` to check `data.outputFormat`:

```typescript
function appendEnvironmentVariables(lines: string[], data: AuditReportData): void {
  if (!data.environmentVariables?.length) return;

  const sensitiveCount = data.environmentVariables.filter(v => v.isSensitive).length;
  const isSummary = data.outputFormat === 'summary';

  lines.push('## Environment Variables');
  lines.push('');

  // Type distribution
  const byType: Record<string, number> = {};
  for (const v of data.environmentVariables) {
    byType[v.type] = (byType[v.type] || 0) + 1;
  }
  lines.push(`**Total:** ${data.environmentVariables.length} | **Types:** ${Object.entries(byType).map(([k, v]) => `${k}=${v}`).join(', ')} | **Sensitive (masked):** ${sensitiveCount}`);
  lines.push('');

  if (isSummary) {
    // In summary mode: only show count + type distribution
    // Diverging env vars are shown in their own section (Fix 3)
    return;
  }

  // Full mode: show complete table
  lines.push('| Schema Name | Display Name | Type | Effective Value | Managed |');
  lines.push('|-------------|-------------|------|-----------------|---------|');
  for (const v of data.environmentVariables) {
    const displayValue = v.isSensitive
      ? (v.maskedValue ?? '***')
      : (v.effectiveValue ?? v.defaultValue ?? '(none)');
    const managed = v.isManaged ? 'Yes' : 'No';
    lines.push(`| ${v.schemaName} | ${v.displayName} | ${v.type} | ${displayValue} | ${managed} |`);
  }
  lines.push('');
}
```

### Impact
- Summary mode: shows 3 lines (header, count/types/sensitive, blank) instead of 75+ rows
- Full mode: unchanged
- Diverging env vars will be shown in a separate section (Fix 3)

### Lines Changed: ~15

---

## Fix 3: Diverging Env Vars in Audit Report (LOW)

### Problem

In `IntegrationAuditService.ts` `generateAuditReport()` (line 869):
```typescript
environmentVariables: envVarsResult?.allVariables,
```

The `divergingVariables` from the env vars result is never passed to the formatter. When `requiredUrlStrings` is provided, env var URLs should be validated and diverging ones shown in the report.

### Fix

#### Step 3a: Add field to AuditReportData interface

**File:** `packages/powerplatform-core/src/utils/audit-report-formatter.ts`

Add to `AuditReportData`:
```typescript
divergingEnvVars?: {
  variable: {
    schemaName: string;
    displayName: string;
    type: string;
    effectiveValue?: string;
    isSensitive: boolean;
    maskedValue?: string;
  };
  reason: string;
}[];
```

#### Step 3b: Add formatter section

**File:** `packages/powerplatform-core/src/utils/audit-report-formatter.ts`

Add new function `appendDivergingEnvVars()` called right after `appendDivergingEndpoints()`:

```typescript
function appendDivergingEnvVars(lines: string[], data: AuditReportData): void {
  if (!data.divergingEnvVars?.length) return;

  lines.push('## Diverging Environment Variables');
  lines.push('');
  lines.push('The following environment variables contain URLs that do NOT match the required patterns:');
  lines.push('');
  lines.push('| Schema Name | Display Name | Value | Reason |');
  lines.push('|-------------|-------------|-------|--------|');
  for (const d of data.divergingEnvVars) {
    const val = d.variable.isSensitive ? '***' : (d.variable.effectiveValue ?? '(none)');
    lines.push(`| ${d.variable.schemaName} | ${d.variable.displayName} | ${val} | ${d.reason} |`);
  }
  lines.push('');
}
```

Call it in `generateAuditMarkdownReport()`:
```typescript
appendExecutiveSummary(lines, data);
appendDivergingEndpoints(lines, data);
appendDivergingEnvVars(lines, data);     // NEW
appendSecurityWarnings(lines, data);
```

#### Step 3c: Pass data from service

**File:** `packages/powerplatform-core/src/services/IntegrationAuditService.ts`

In `generateAuditReport()`, add to the formatter call (after line 869):
```typescript
divergingEnvVars: envVarsResult?.divergingVariables,
```

### Impact
- When `requiredUrlStrings` is provided, env vars with URL values not matching patterns are shown in a dedicated section
- This section appears in both summary and full mode (it's critical/flagged data)
- Non-URL env vars are not affected

### Lines Changed: ~25

---

## Fix 4: Security Warnings for Sensitive Env Vars (LOW)

### Problem

The Security Warnings section only covers hardcoded secrets found in flow definitions. When env vars contain secret values that are being exposed (before Fix 1), there's no explicit security warning.

### Fix

After Fix 1 is applied, sensitive env vars are already masked. However, we should add a risk factor when sensitive env vars exist, to make it visible in the Risk Assessment section.

**File:** `packages/powerplatform-core/src/services/IntegrationAuditService.ts`

In `generateAuditReport()`, after the existing risk factor assessments (after line ~827), add:

```typescript
// Sensitive environment variables risk
const sensitiveEnvVarCount = envVarsResult?.allVariables.filter(v => v.isSensitive).length ?? 0;
if (sensitiveEnvVarCount > 0) {
  riskFactors.push({
    factor: 'Sensitive Environment Variables',
    severity: 'Medium',
    details: `${sensitiveEnvVarCount} environment variable(s) contain sensitive values (secrets, keys, tokens). Values are masked in this report.`,
  });
  recommendations.push('Consider using Dataverse Secret-type environment variables instead of String-type for sensitive values');
}
```

### Impact
- Risk Assessment section now shows a "Sensitive Environment Variables" factor
- Recommendations section suggests using proper Secret type
- Visible in both summary and full modes

### Lines Changed: ~10

---

## Fix 5: Consolidated URL References (LOW)

### Problem

No single view of all URLs found across the environment. URLs are scattered across service endpoints, flow HTTP actions, and environment variables.

### Fix

**File:** `packages/powerplatform-core/src/utils/audit-report-formatter.ts`

Add a new `appendUrlReferencesAggregation()` function that consolidates all URLs into one table. This section appears in **full mode only** (it would be redundant in summary mode since flagged URLs are already shown).

#### Step 5a: Add to AuditReportData interface

No new fields needed - all URL data is already available:
- `endpointsResult.endpoints[].url` - Service endpoint URLs
- `flowUrls[].urls[].url` - Flow HTTP action URLs
- `environmentVariables[].effectiveValue` - Env var URL values (filtered for `://`)

#### Step 5b: Add formatter function

```typescript
function appendUrlReferencesAggregation(lines: string[], data: AuditReportData): void {
  const allUrls: { source: string; name: string; url: string }[] = [];

  // Service endpoints with URLs
  for (const ep of data.endpointsResult.endpoints) {
    if (ep.url) {
      allUrls.push({ source: 'Service Endpoint', name: ep.name, url: ep.url });
    }
  }

  // Flow HTTP action URLs
  if (data.flowUrls) {
    for (const flow of data.flowUrls) {
      for (const u of flow.urls) {
        allUrls.push({ source: `Flow: ${flow.flowName}`, name: u.actionName, url: u.url });
      }
    }
  }

  // Environment variables with URL values
  if (data.environmentVariables) {
    for (const v of data.environmentVariables) {
      if (!v.isSensitive && v.effectiveValue?.includes('://')) {
        allUrls.push({ source: 'Environment Variable', name: v.schemaName, url: v.effectiveValue });
      }
    }
  }

  if (allUrls.length === 0) return;

  lines.push('## All URL References');
  lines.push('');
  lines.push(`**Total URLs found:** ${allUrls.length}`);
  lines.push('');
  lines.push('| Source | Name | URL |');
  lines.push('|--------|------|-----|');
  for (const entry of allUrls) {
    lines.push(`| ${entry.source} | ${entry.name} | ${entry.url} |`);
  }
  lines.push('');
}
```

Call it in `generateAuditMarkdownReport()` in full mode only:
```typescript
if (!isSummary) {
  appendOutboundIntegrations(lines, data);
  appendInboundIntegrations(lines, data);
}

appendFlowComplexity(lines, data, isSummary);

if (!isSummary) {
  appendPluginInventory(lines, data);
  appendUrlReferencesAggregation(lines, data);  // NEW
}
```

### Impact
- Full mode: new "All URL References" section at the end with consolidated URL table
- Summary mode: not shown (flagged URLs are already in their own sections)
- Sensitive env var URLs excluded (won't show `***` values)

### Lines Changed: ~35

---

## Implementation Order

```
1. Fix 1: Name-based secret detection (CRITICAL)
   └── IntegrationAuditService.ts: Add SENSITIVE_NAME_PATTERNS, update isSensitive check

2. Fix 2: Summary mode env vars (MEDIUM)
   └── audit-report-formatter.ts: Update appendEnvironmentVariables()

3. Fix 3: Diverging env vars in audit (LOW)
   ├── audit-report-formatter.ts: Add divergingEnvVars to interface + appendDivergingEnvVars()
   └── IntegrationAuditService.ts: Pass divergingVariables to formatter

4. Fix 4: Sensitive env var risk factor (LOW)
   └── IntegrationAuditService.ts: Add risk factor for sensitive env vars

5. Fix 5: URL references aggregation (LOW)
   └── audit-report-formatter.ts: Add appendUrlReferencesAggregation()

6. Build & Test
   ├── npm run build
   └── MCP local tester: gen-integration-audit (full + summary), get-env-variables
```

## Files Modified

| File | Fixes | Est. Lines Changed |
|------|-------|--------------------|
| `packages/powerplatform-core/src/services/IntegrationAuditService.ts` | 1, 3, 4 | ~20 |
| `packages/powerplatform-core/src/utils/audit-report-formatter.ts` | 2, 3, 5 | ~75 |
| **Total** | | **~95** |

No new files. No interface changes to exports. No tool registration changes needed.
