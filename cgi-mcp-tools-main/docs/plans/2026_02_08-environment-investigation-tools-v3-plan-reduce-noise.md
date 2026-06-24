# Plan: OOTB Exclusion & Analyze All Data

## Context

The integration audit of AOP-dev returned 100 webhooks (81 OOTB), 82 env vars (65 OOTB), 16 endpoints (with internal OOTB ones), but only analyzed 50 of 148 flows due to `max_flows=50` default. The report is dominated by Microsoft OOTB noise. We need to:
1. Remove the flow analysis cap — analyze ALL flows
2. Exclude OOTB Microsoft items from all data types so the report focuses on custom/relevant items
3. Apply existing flow exclusion patterns (`config/exclusions.yaml`) to the audit

## Data Analysis (from AOP-dev test run)

| Data Type | Total | OOTB | Custom | Best Exclusion Signal |
|-----------|-------|------|--------|----------------------|
| Webhooks | 100 | ~82 | ~18 | `trigger_message` prefix (`msdyn*`, `msevtmgt_*`, `msgdpr_*`) + OOTB entity with generic msg |
| Env Vars | 82 | 65 | 17 | `is_managed=true` (100% correlation) |
| Endpoints | 16 | ~5 internal | ~11 with URLs | No URL = internal OOTB (exclude from URL validation) |
| Flows | 148 | ~20-30 | ~100-120 | Existing `exclusions.yaml` patterns |

## Implementation Steps

### Step 1: New file `core/audit_exclusions.py` (~100 LoC)

Constants and filter functions for OOTB exclusion:

```python
# OOTB webhook trigger_message prefixes
OOTB_WEBHOOK_PREFIXES = {
    "msdyn", "msdyncrm_", "msdynmkt_", "msevtmgt_", "msgdpr_",
    "_Downloademailasattachment",
}

# OOTB entities (webhooks with Create/Update/Delete on these = OOTB)
OOTB_ENTITIES = {
    "chat", "msevtmgt_event", "msevtmgt_session",
    "msevtmgt_eventteammember",
}

# OOTB env var schema_name prefixes
OOTB_ENV_VAR_PREFIXES = {"msdyn_", "msdynmkt_", "AllowUpdate"}

# OOTB endpoint name patterns (internal, no URL)
OOTB_ENDPOINT_NAMES = {
    "IoT Message", "Managed Data Lake",
}
OOTB_ENDPOINT_PREFIXES = {"orch-engine-"}

def is_ootb_webhook(trigger_message, trigger_entity) -> bool
def is_ootb_env_var(schema_name, is_managed) -> bool
def is_ootb_endpoint(name) -> bool
```

**Key decision**: Use `is_managed=true` as the primary signal for env vars (perfect correlation). For webhooks, use trigger_message prefix matching since `is_managed` is always false. For endpoints, exclude internal ones with no URL that match OOTB patterns.

### Step 2: Modify `core/integration_audit_scanner.py`

**2a. Remove max_flows cap**:
- Change `max_flows` default from `50` to `0` (0 = unlimited)
- When `max_flows == 0`, don't slice: `limited_flows = flows if self.max_flows == 0 else flows[:self.max_flows]`

**2b. Add flow exclusion support**:
- Add optional `flow_exclusion_filter: Optional[FlowExclusionFilter]` parameter to `__init__`
- Before flow analysis, filter: `flows = [f for f in flows if not filter.should_exclude(f)]`

**2c. Add OOTB filtering in processing methods**:
- `_process_webhooks()`: Call `is_ootb_webhook()`, skip OOTB items, log count
- `_process_env_vars()`: Call `is_ootb_env_var()`, skip OOTB items, log count
- `_process_endpoints()`: Call `is_ootb_endpoint()`, skip OOTB items, log count

**2d. Add OOTB counts to result** for reporting:
- Add `ootb_excluded` dict to `IntegrationAuditResult`: `{"webhooks": 82, "env_vars": 65, "endpoints": 5, "flows": 20}`

### Step 3: Modify `core/integration_audit_models.py`

- Add `ootb_excluded: Dict[str, int] = Field(default_factory=dict)` to `IntegrationAuditResult`
- Add `total_flows_before_exclusion: int = 0` for the "analyzed X of Y" metric

### Step 4: Modify `cli.py`

- Change `--max-flows` default from `50` to `0`
- Add `--include-ootb` flag: `store_true`, default False — when set, disables OOTB filtering
- Load `exclusions.yaml` in `run_audit()` and pass `FlowExclusionFilter` to scanner
- Same for `run_audit_compare()`

### Step 5: Update formatters

**`output/audit_markdown_formatter.py`**:
- In Executive Summary, add row: `| OOTB Excluded | {webhooks} webhooks, {env_vars} env vars, {endpoints} endpoints, {flows} flows |`
- Add note under header: "Excludes OOTB Microsoft components. Use `--include-ootb` to include."

**`output/audit_json_formatter.py`**:
- Add `ootb_excluded` to both agent output summary and detailed report

### Step 6: Update tests

- Add `tests/test_audit_exclusions.py` — test each `is_ootb_*` function with known OOTB and custom names
- Update `tests/test_integration_audit_scanner.py` — test that OOTB items are filtered when exclusion is active

### Step 7: Re-run against AOP-dev

- Execute audit with new defaults (no max_flows, OOTB excluded)
- Overwrite `docs/tests/aop-dev-integration-audit.md` and `.json`
- Verify report is focused on custom items only

## Files Modified

| File | Change |
|------|--------|
| `core/audit_exclusions.py` | **NEW** — OOTB constants + filter functions |
| `core/integration_audit_scanner.py` | Remove max_flows cap, add OOTB filtering, add flow exclusion filter |
| `core/integration_audit_models.py` | Add `ootb_excluded` dict + `total_flows_before_exclusion` |
| `core/integration_audit_comparison.py` | Pass through OOTB exclusion to per-env scanners |
| `cli.py` | `--max-flows` default 0, `--include-ootb` flag, load exclusions |
| `output/audit_markdown_formatter.py` | OOTB exclusion note in report |
| `output/audit_json_formatter.py` | OOTB counts in JSON output |
| `tests/test_audit_exclusions.py` | **NEW** — OOTB filter tests |
| `tests/test_integration_audit_scanner.py` | Updated tests for OOTB filtering |

## Verification

1. Run `pytest -v` — all tests pass
2. Run audit against AOP-dev, verify:
   - ALL flows analyzed (not capped at 50)
   - Webhooks: ~18 custom shown (not 100)
   - Env vars: ~17 custom shown (not 82)
   - Endpoints: All with URLs shown (OOTB internal excluded)
   - OOTB exclusion counts in report header
3. Run with `--include-ootb` to confirm all data shown when requested
