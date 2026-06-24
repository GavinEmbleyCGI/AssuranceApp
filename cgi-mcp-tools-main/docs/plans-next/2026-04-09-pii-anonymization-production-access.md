# PII Anonymization for Production MCP Access

**Date:** 2026-04-09
**Status:** Plan complete and self-contained — ready for fresh-session execution.
**Updated:** 2026-04-27 — Phase 6 (Audit & Compliance Logging) added as required component; detailed design deferred to a dedicated session.
**Updated:** 2026-04-27 — Gap analysis added. Seven open questions surfaced (Q1–Q7); per-layer config toggles confirmed required.
**Updated:** 2026-04-27 — Q1 (token scope), Q3 (bypass detection), Q5 (build order), Q4 (reporting surface) all decided. Layer 5 deferred to v2 — v1 ships L1–4 only. Deployment topology written in: Layer 5 endpoint is configurable, MCP server is endpoint-agnostic. Execution Model captured: Claude as implementer, sub-agents for build + test, `mcptests.crm4.dynamics.com` as the v1 test target. **Plan is ready to start v1 implementation.** Q2 (NER library) decides at vertical-slice step 7; Q6 alongside the Phase 6 design session.
**Updated:** 2026-04-27 — Quick Start section added at top, Phase 0.5 (test data fixture spec) added before Phase 1, v1 Deliverables Checklist added near end. Plan is now fully self-contained for fresh-session execution.
**Author:** Klemens Stelk + Claude

---

## Quick Start — Executing This Plan in a Fresh Session

> **You are a fresh Claude Code session opening this plan to execute it. Read this section first, then act.**

### What this plan delivers

A 4-layer PII protection pipeline at `packages/core/src/pii/` that prevents personal data from reaching the US-hosted LLM during MCP tool calls against client production environments. **v1 ships Layers 1–4. Layer 5 is a future v2 phase — DO NOT BUILD it as part of v1.** All design decisions are settled. Execute, don't redesign.

### Read these decision blocks before writing any code

In this exact order:

1. **"Decisions already taken in this round"** below — Layer 5 deferred, per-layer toggles required, deployment topology
2. **Q1 decision** (token scope) — salted HMAC, 6-char tokens, session salt generated at startup
3. **Q3 decision** (bypass detection) — `MCP_ENVIRONMENT_TYPE` env var defaulting to `production`, refuse-to-start contract, no break-glass
4. **Q4 decision** (reporting surface) — per-call summary in v1, structured per-layer report mandatory in orchestrator
5. **Q5 decision** (build order) — vertical slice, 8 steps, in this exact order
6. **"Deployment Topology" section** under Implementation Plan — Layer 5 endpoint is just a URL
7. **"Execution Model" section** under Implementation Plan — sub-agent discipline, `mcptests.crm4.dynamics.com` as test target, day estimates illustrative

### Your first action

**Phase 0.5 — Seed test data in `mcptests.crm4.dynamics.com`.** Spec is in the dedicated subsection under Implementation Plan. Use the configured `powerplatform-data` MCP server or `mcp-pp-data-cli` (preferred for batch creates per `mcp-cli-preference` guidance). Return when seeded.

### Then proceed in this order

| Step | Phase | What gets built |
|---|---|---|
| 0.5 | Phase 0.5 (below) | Test data fixtures in `mcptests.crm4.dynamics.com` |
| 1 | 1.1 + 1.7 skeleton | Config schema, env detection, refuse-to-start, session-salt generation, pipeline orchestrator skeleton, observe-mode flag, structured per-layer report contract. **No actual redaction yet.** |
| 2 | 1.3 | Layer 2 — config-based field redaction with salted-HMAC tokens. First layer doing real work. |
| 3 | Phase 2.1 | Wire pipeline into `DataService.queryRecords` in `powerplatform-core` (NOT the package façade). One tool, end-to-end. |
| 4 | DECISION POINT | Test against the seeded data. Validate cross-call correlation, observe-mode reports, summary footer. **PAUSE and report findings here** before Step 5. |
| 5 | 1.4 | Layer 3 — regex pattern matching |
| 6 | 1.2 | Layer 1 — `$select` injection at `DataService.queryRecords` (covers all 3 PP packages from one place) |
| 7 | 1.5 | Layer 4 — NER. **Answer Q2 first** — choose between compromise.js, wink-nlp, Microsoft Presidio. JS-only preferred for Windows ergonomics. |
| 8 | Phase 3 | Cross-package rollout (Azure DevOps, Azure SQL, etc.) |

After step 8, run the **v1 Deliverables Checklist** (near the end of this plan) before declaring v1 complete.

### Sub-agent discipline (non-negotiable)

- Spawn a build sub-agent per vertical-slice step. Each sub-agent makes its own edits and returns a summary. Don't let raw file content fill the main coordination context.
- Use `mcp-local-tester` (or `/test-mcp-local`) at every validation gate. Test against `mcptests.crm4.dynamics.com`.
- Use `Agent({ isolation: "worktree" })` for steps touching multiple packages or risky shared state.

### Open questions you'll meet during the build

- **Q2 (NER library)** — answered at step 7. Compare candidates against the seeded German + English fixtures. Weight Windows-friendliness alongside accuracy.
- **Q5.1, Q5.2, Q5.3, Q5.4, Q5.5** — small inline gaps. Each is a sentence of attention as the relevant layer is built. Listed at the bottom of the Open Questions Tracker.
- **Q6 (audit logger extend vs greenfield)** — NOT in this batch. Phase 6 is a separate session.

### What is NOT in v1 (do not build)

- Layer 5 (local LLM review) — deferred to v2
- Phase 6 (audit & compliance logging) — separately scoped session
- `pii-explain-last-call` MCP tool — deferred to v1.5
- `--redaction-diff` CLI option — deferred to v1.5
- Per-client config templates beyond default + env-var overrides

---

## Open Questions Tracker

> **State as of 2026-04-27 (end of planning round):** All Phase 1.1 blockers (Q1, Q3, Q5) AND the Phase 1.7 contract shaper (Q4) have been decided. **The plan is ready for v1 implementation.**
>
> Two questions remain open and are NOT v1 blockers — they're answered as the relevant work approaches:
>
> - **Q2 (NER library)** — answer at vertical-slice step 7 (Layer 4 work begins).
> - **Q6 (audit logger extend vs greenfield)** — answer alongside the dedicated Phase 6 design session.
>
> One question (Q7 — Layer 5 silent degradation) is deferred to v2 alongside Layer 5 itself.
>
> The minor inline gaps (Q5.1–Q5.5) are flagged on the relevant sub-steps and handled as those sub-steps land.
>
> Original protocol from when these were all open: work through one at a time, smallest possible unit per turn, decisions get written inline with date + rationale, original analysis kept for the record.

### Decisions already taken in this round

- ~~**Layer 5 stays in v1.**~~ **REVISED 2026-04-27 — Layer 5 deferred to v2.** v1 ships L1–4 only. Klemens's reasoning: "Layer 5 is just for myself for now anyway" — the local-LLM safety net delivers value once the deployment topology around model hosts is real (PoC works for Klemens on his Mac but doesn't unblock broader rollout). The SI AI usage policy's "Conditional" verdict for the L1–4 column is achievable without Layer 5; the L1–5 verdict is a v2 upgrade. Layer 5 work resumes as a discrete phase once L1–4 are running in at least one real engagement. Knock-ons: Q7 (silent-degradation) is also deferred — not a v1 blocker.
- **Per-layer toggles required.** Each of L1–L5 must be independently switchable on/off via config so we can isolate behaviour during iteration and identify which layer is or isn't doing its job. Folds into Phase 1.1 config schema. Not just a master switch — per-layer.
- **Deployment topology: Layer 5 endpoint is just a URL (decided 2026-04-27).** PoC on Klemens's Mac runs against `http://localhost:11434` (native Ollama on Apple Silicon). Production deployments will use a centralised endpoint — ASSURANCE-managed model host or a client-tenant Azure VM with a GPU SKU — because most consultants run Windows corporate laptops without a discrete GPU, where local Ollama is unworkable (CPU-only inference: 15–30s per redaction sweep). The MCP server itself is endpoint-agnostic; the URL is configuration. "Local" in "Layer 5 = local LLM" means *locally-controlled, never US cloud* — not *on the consultant's laptop*. Detail in the new "Deployment Topology" section under Implementation Plan.

### Open questions — work through one at a time

#### Q1. Token scope and consistency across calls — DECIDED 2026-04-27

> **Decision: Option D — per-session salted HMAC, 6-character truncated tokens.**
>
> - **Token format:** `[REDACTED:{type}:{6-char-hex}]` (e.g. `[REDACTED:name:a7f3c2]`)
> - **Hash derivation:** `truncate(HMAC-SHA256(session_salt, value), 6 chars)`
> - **`session_salt`:** 256-bit cryptographically random value generated at MCP server startup, held in process memory only, never persisted to disk, never logged. Discarded on process exit.
> - **Same value within one server lifetime** → same token. Agent can correlate occurrences of the same person across calls (essential for investigation usability).
> - **Server restart** → new salt → same value gets a different token. Privacy hygiene at investigation boundaries; tokens don't survive long-term.
> - **6 characters** (16M-entry space) → birthday-paradox-safe to thousands of distinct entities per session. 4 chars too tight (collisions at ~200 entities); 8 chars unnecessary noise.
> - **Salt confined to process memory** → tokens are not reversible to anyone outside the local machine even if they know the hashing scheme.
>
> **Why this beats the originally-listed options:** B (per-session in-memory dedup) requires a growing map plus collision management in a 4-char space. D has neither — it's stateless apart from the salt itself, and the salt is a single value, not a table. The plan's original "no mapping table" framing is honoured more honestly by D than by B.
>
> **Implementation lives in:** Phase 1.3 (Layer 2 token generator). Phase 1.1 config loader needs an entry point for the salt — generated at startup, not configured.

The original analysis (kept for the record):

The plan says "stateless, no mapping, hash from a counter". Three possible scopes for that counter, each with a different agent-experience trade-off:

- **Per-response.** Same person in two consecutive calls gets different tokens. Agent loses the link between records. Investigation-breaking. *Rejected.*
- **Per-session (in-memory dedup by value).** Same person stays consistent for the MCP server process lifetime. Cleared on restart. No on-disk mapping. Working recommendation at the time. *Rejected in favour of D — D achieves the same correlation property without a growing map.*
- **Per-value (hash of value).** Deterministic forever. Reversible: 4-char hash of a UK first name is brute-forceable in seconds. *Rejected.*
- **Per-session HMAC with random salt (added during the discussion).** Selected.

---

#### Q2. NER library — eval corpus and Presidio re-evaluation

Plan flags compromise.js / wink-nlp / spaCy-sidecar but doesn't decide and doesn't define an eval set. Microsoft Presidio is not currently in the running but is recommended in the SI AI usage policy doc Section 5 — MIT-licensed, EU-language recognisers, Microsoft-aligned. The redaction plan and the policy doc currently recommend different tools.

**Smallest decision unit:** is Presidio in the comparison or not? If yes, the spike compares 3 candidates instead of 2.

**Subsequent micro-decisions (not for this turn):** what corpus, which languages, what scoring rule.

**Can wait until:** Layer 4 starts.

**Cross-cutting consideration (added 2026-04-27):** Most production deployments target Windows consultant laptops. Python-dependent NER (spaCy sidecar, Microsoft Presidio) means every laptop needs a working Python install or a bundled runtime — significant operational friction. JS-only options (compromise.js, wink-nlp) ship as npm dependencies and run on any Node install. Weight Windows ergonomics alongside detection accuracy in the spike. See "Deployment Topology" section under Implementation Plan.

---

#### Q3. Bypass detection — DECIDED 2026-04-27

> **Decision: env-var-driven detection, fail-safe default, refuse-to-start enforcement, no break-glass.**
>
> **Detection (Q3a):** Single env var `MCP_ENVIRONMENT_TYPE` accepting `production` / `uat` / `dev`. Operator sets it per `.mcp.json`. **If the var is unset, the server treats the environment as `production`** (fail-safe — paranoid default catches the case where someone forgets to set it). No URL pattern-matching, no per-target sensitivity tags in v1; both rejected as unnecessary v1 complexity.
>
> **Enforcement (Q3b):** Plan's Option 1. Server **refuses to start** if `MCP_ENVIRONMENT_TYPE=production` AND (`PII_PROTECTION` is unset/false OR the config fails to validate). Loud error message, exit code 1. No warn-then-continue, no first-call-blocking, no audit-only detection.
>
> **No break-glass.** No env override that bypasses redaction in production. If a user genuinely needs to investigate without redaction, they fork the binary or modify the source — both are deliberate human acts that Phase 6's audit log catches retrospectively. We do not provide a runtime "off switch" for the agent to stumble into.
>
> **Tampered-build detection** is out of scope. Phase 6 catches it post-hoc. We are not protecting against malicious operators who rebuild the binary; we are protecting against agent misuse and operator forgetfulness.
>
> **Klemens's framing (captured here so design reviewers see it):** The acceptance test is *"users feel comfortable letting their agent loose against an environment they've declared production"*. The whole posture comes from that — operator declares the environment, server enforces redaction unconditionally for that declaration, agent can roam. If we add break-glass paths or auto-detection, we erode the comfort and the design fails its own test.
>
> **Implementation lives in:** Phase 1.1 (config loader contract).

The original analysis (kept for the record):

Plan punts to Phase 6. The SI AI policy's "Conditional" verdicts (rows 5 and 6, L1–4 and L1–5 columns) are conditional on the pipeline being live. If there is any runtime path to disable redaction, an autonomous agent will eventually hit it.

Three options, ordered by strength:

1. Production-mode binary refuses to start unless `PII_PROTECTION=true` and config validates. No env override. *Selected.*
2. Server boots but logs a mandatory refusal on first prod-tagged tool call. *Rejected — too weak; agent could see "refused" and try a workaround.*
3. Layer-fired-but-unlogged detection at audit time. *Rejected — different threat model; doesn't prevent leakage in the first place.*

---

#### Q4. Reporting surface during a live investigation — DECIDED 2026-04-27

> **Decision:**
>
> - **Per-call redaction summary appended to the MCP response — YES, in v1.** The orchestrator (Phase 1.7) emits a structured per-layer report; the MCP tool wrapper appends a compact human-readable footer to each response, e.g. `[PII protection: 3 names + 2 emails + 1 phone redacted across 4 records by L2/L3]`. Agent sees what was denied → can adapt query strategy. Consultant sees the same line in the Claude Code transcript. Free testing artefact during the build phase ("test early, test a lot" hooks directly into this signal).
> - **`pii-explain-last-call` tool — DEFERRED to v1.5.** Useful escape hatch when the summary footer proves insufficient. Wait for field experience before adding the tool registration overhead.
> - **CLI diff view (`mcp-pp-data-cli query --redaction-diff`) — DEFERRED to v1.5.** Best DPO demo artefact but zero agent-loop value. Add when there's a client demo on the calendar.
>
> **Containment for the over-react risk:** Layer 1's $select injection prevents the agent from asking for excluded fields at all, so the workaround surface is small. Counts-by-category in the summary leak structural information but never values; structural facts ("contact records contain names") are free from context anyway.
>
> **Implementation lives in:** Phase 1.7 (orchestrator output contract — structured per-layer report is mandatory from day one in v1, not deferred).

The original analysis (kept for the record):

Plan's stderr `[PII:Lx]` tags are operational debug. They serve none of the three actual audiences:

- Consultant during a live Claude Code session — can't see stderr in the transcript
- Client DPO during a 10-minute demo — won't open a terminal
- Compliance auditor after the fact — Phase 6's job, separate question

Three candidate channels — pick one, two, or all three:

- **Per-call redaction summary appended to the MCP response.** *Selected for v1.*
- **`pii-explain-last-call` tool.** *Deferred to v1.5.*
- **CLI diff view.** *Deferred to v1.5.*

---

#### Q5. Build order — vertical slice vs horizontal — DECIDED 2026-04-27

> **Decision: vertical slice, L1–4 only in v1, Layer 5 deferred.**
>
> **v1 build order (8 steps):**
>
> 1. Config schema + per-layer toggles + pipeline contract + observe-mode flag + session-salt generation + refuse-to-start contract (no actual redaction yet, but the loader is fully wired and the salt is generated on startup)
> 2. Layer 2 only — simplest deterministic layer; exercises the entire token-format / HMAC / config plumbing
> 3. Wire pipeline into ONE tool — **`DataService.queryRecords` in `powerplatform-core`** (NOT the `powerplatform-data` façade — Layer 1 lives once at the leverage point, per Q5.5). Include the per-call structured summary for whichever shape Q4 lands on.
> 4. **Decision point:** run end-to-end against `mcptests.crm4.dynamics.com` with deliberately-seeded PII records. Does the structure actually help the agent? Are tokens correlating across calls (Q1 verification)? Does observe-mode produce useful "would have redacted" reports? If anything is wrong, fix here before adding more layers.
> 5. Add Layer 3 (regex), test against the same baseline
> 6. Add Layer 1 ($select injection) at `powerplatform-core/services/DataService` — cheap once the pipeline is alive; covers all three PP packages from one place
> 7. Decide Layer 4 candidate via the eval corpus (Q2), then ship Layer 4
> 8. Cross-package rollout (existing Phase 2/3 — extend pipeline to Azure DevOps, SQL, etc.)
>
> **v2 (deferred):** Layer 5 (local LLM review). Resumes once L1–4 has at least one real engagement of usage and Klemens has a stable model-host endpoint to point at.
>
> **Test data prerequisite (added during the discussion):** Step 4's "decision point" requires known-PII records in `mcptests.crm4.dynamics.com`. Either seed deliberately as part of step 0.5, or accept that PoC validation is qualitative until real data is available.
>
> **Observe-mode at step 1 is the unsung win.** Pipeline runs but does not replace values; emits "would have redacted X" to a side channel. Essential for validating recall against real production-shaped responses before committing to any redaction behaviour.

The original analysis (kept for the record):

Plan order is horizontal: all 5 layers in isolation (1.2–1.6), then orchestrator (1.7), then tests (1.8). Long feedback loop. *Rejected — the pipeline contract only sees end-to-end traffic at the very end, by which point all 5 layers are sunk cost if the contract is wrong.*

Vertical slice: build the pipeline orchestrator skeleton + observe mode first, then add layers one at a time, each tested end-to-end before the next. *Selected, modified to defer Layer 5.*

---

#### Q6. Phase 6 — extend the existing audit logger, or greenfield?

`packages/core/src/utils/audit-logger.ts` already exists with operation logging, file output, CSV/JSON export, in-memory retention, statistics, and an `auditOperation` wrapper. Phase 6 reads as if this doesn't exist.

**Smallest decision unit:** does Phase 6 extend the existing logger (add per-redaction structured fields, hash chain, append-only persistence) or greenfield a new system?

**Can wait until:** Phase 6 design session.

---

#### Q7. Layer 5 silent-degradation behaviour — DEFERRED 2026-04-27

> **Status: deferred.** Layer 5 is no longer in v1 (see "Decisions already taken" — Layer 5 deferred to v2). Q7 is therefore not a v1 blocker. Revisit when Layer 5 work resumes.

The original analysis (kept for the record):

Plan: if Ollama unreachable, skip Layer 5 with a stderr warning. Problem: the SI policy gives different verdicts for L1–4 and L1–5. Silent degradation means consultants believe they're on L1–5 when they're actually on L1–4.

Two options:

- **Hard require.** Refuse to start in L1–5 mode if Ollama unreachable at startup. A flaky M1 server breaks production investigations.
- **Visible degradation.** Emit a per-response notice: "Layer 5 unavailable, you are now on L1–4". Plus an audit event.

**Smallest decision unit:** hard require vs visible degradation?

**Decide before:** Layer 5 ships (now v2).

---

### Other gaps — sentence-of-attention before each layer ships

These are smaller — handle inline as the relevant layer is being built. Listed here so they don't get lost.

- **Q5.1 — `query-records` already takes user-supplied `select`.** What does Layer 1 ($select injection) do when the user already passed a select list with PII fields? Drop silently / drop-with-warning / refuse. Decide before Layer 1 ships.
- **Q5.2 — `http-server.ts` exists in PP packages.** Third path alongside MCP and CLI. Verify it shares ServiceContext (inherits redaction for free) or document it as a known bypass to fix before production use.
- **Q5.3 — `createContextSafeResponse` writes raw responses to disk** (`.context/.mcp-{abbrev}-cache/`). State as an invariant that the pipeline runs before this helper sees the data. Add a test that asserts no PII pattern appears in the cache directory after a known-PII tool call.
- **Q5.4 — Token format edge cases.** Tokens inside JSON keys (custom fields named `john_smith_*`), partial matches (email local part redacted, domain kept?), concatenation context (the LLM can sometimes reconstruct from punctuation around tokens). Decide as Layer 3 ships.
- **Q5.5 — `powerplatform-core` is the leverage point for PP, not the three PP packages.** `query-records` and friends delegate to `DataService` in `packages/powerplatform-core/src/services/DataService.ts`. Layer 1 ($select injection) belongs there, once, not duplicated across the three PP packages. Confirm before Layer 1 ships.

---

### How to use this section in the next session

These are listed roughly in the order they need answering. Don't try to take more than one per turn.

For each:

1. Klemens reads the question.
2. Discussion — keep the back-and-forth tight, smallest unit at a time.
3. Decide. Insert the answer inline in the relevant section of this plan.
4. Strike the question from this list (don't delete — leave a one-line "decided: X (date)" so we have a record of the rationale).
5. Move to the next.

**Blocks Phase 1.1:** ~~Q1~~ (decided 2026-04-27), ~~Q3~~ (decided 2026-04-27), ~~Q5~~ (decided 2026-04-27). **All v1 blockers resolved.**
**Shapes Phase 1.7 contract:** ~~Q4~~ (decided 2026-04-27 — per-call summary in v1).
**Decide before Layer 4 ships:** Q2 (still open — answer at step 7 of the vertical slice).
**Decide alongside Phase 6 design:** Q6.
**Decide before Layer 5 ships:** ~~Q7~~ deferred to v2 alongside Layer 5.

The smaller Q5.x items can be handled inline as the relevant layer is built.

---

## Problem Statement

MCP servers in this project give AI agents (Claude Code) access to client environments including production. The LLM powering the agent runs on US infrastructure. European clients have European production data containing personal data (names, emails, dates of birth, phone numbers).

Under GDPR Article 44+, transferring personal data to a third country (the US) requires adequate safeguards. **If we anonymize personal data before it reaches the model, the anonymized data is no longer "personal data" under GDPR, and the transfer concern disappears.**

### Goal

Ensure no identifiable personal data reaches the US-hosted model during production investigations, without materially impacting the agent's ability to investigate issues.

### Constraints

- Agent has **read-only** access to production environments
- Anonymization must be **stateless** (no mapping tables, no session state)
- Replaced values must be **obviously synthetic** (e.g., `[REDACTED:name:a7f3]`), not fake-but-plausible names
- Both **MCP tools and CLI tools** must honor the same rules
- Speed is not critical — these are autonomous investigations; minutes of additional latency are acceptable
- Must work across all MCP packages (PowerPlatform, Azure DevOps, SQL, etc.)

---

## Approach 1: MCP-Layer Field Redaction Harness

### How It Works

A config file per client/environment declares which entity fields contain PII. A redaction layer in the service pipeline replaces those field values with synthetic tokens before the MCP response is constructed.

```json
{
  "redaction": {
    "enabled": true,
    "token_format": "[REDACTED:{field_type}:{hash4}]",
    "entities": {
      "contact": ["firstname", "lastname", "emailaddress1", "birthdate", "mobilephone"],
      "account": ["emailaddress1"],
      "systemuser": ["fullname", "internalemailaddress"]
    },
    "global_patterns": ["email", "phone", "date_of_birth"]
  }
}
```

### Where to Intercept

Currently there is no middleware layer in the MCP tool pipeline. Each tool handler constructs its own `{ content: [{ type: "text", text }] }` response directly. Options:

1. **Service layer** (recommended) — Data is still structured JSON, field-level redaction is precise. Shared by both MCP and CLI via ServiceContext.
2. **Wrap `server.tool()`** — Proxy the registration method to wrap each handler's return value. Operates on already-formatted text, making field-level redaction harder.
3. **Response post-processing** — Scan text content for values. Unreliable since we don't know the values ahead of time.

The `createContextSafeResponse` pattern in core already does response post-processing (size-based). A similar pattern could apply redaction.

### Implementation Effort

~2-3 days

1. Config schema + loader in core (half day)
2. Redaction utility: field-based + regex patterns (1 day)
3. Wire into service return paths or wrap tool handlers (1 day)
4. CLI honors same config (shares ServiceContext, mostly free)

### SWOT

| | |
|---|---|
| **Strengths** | Deterministic, auditable, fast. No external dependencies. Testable with unit tests. Config is the spec — hand it to a client's DPO and say "this is what gets redacted." Works for both MCP and CLI automatically if done at service layer. |
| **Weaknesses** | Only catches what's explicitly configured. Free-text fields (descriptions, notes, comments) can contain PII that slips through. Dataverse relationship/lookup display names often embed contact names (e.g., `"Maria Schmidt - Contoso Ltd"` as a connection name). Requires per-client config effort. |
| **Opportunities** | Combine with regex patterns for emails/phones to catch unconfigured fields. Layer on NER for free-text without a full LLM. Config could be partially auto-generated by scanning entity metadata for fields of type "Email", "Phone", etc. |
| **Threats** | False sense of security — "configured = complete" but PII leaks through unexpected paths. Agent could theoretically edit the config (low risk, mitigated by file permissions). A new Dataverse column added by the client without updating the config would be unprotected. |

---

## Approach 2: Local Model Proxy (Ollama)

### How It Works

When targeting a production environment, Claude Code doesn't process MCP responses directly. A local model (Ollama on the M1 server or MacBook) sits in the path: it makes the MCP call, scans the response for any PII using its language understanding, replaces PII with synthetic tokens, and returns the sanitized response.

### Architecture Options

- **A) Proxy MCP server** — A new MCP server wraps the real one. Claude Code connects to the proxy. The proxy calls the real MCP server, pipes responses through Ollama, returns sanitized data. *Most architecturally clean.*
- **B) Tool-call routing** — Claude Code calls a "query-production" meta-tool that delegates to the local model agent, which has direct MCP access.
- **C) PostToolUse hook + local script** — Hook intercepts responses and pipes through local model. *Non-viable: Claude Code hooks can approve/reject tool calls but cannot transform response payloads.*

### Implementation Effort

~5-7 days

1. Proxy MCP server scaffold (1 day)
2. Ollama integration for PII scanning (1-2 days)
3. Prompt engineering for reliable PII detection (1-2 days)
4. Routing logic: which environments go through the proxy (half day)
5. Error handling, timeouts, fallbacks (1 day)
6. CLI equivalent path (1 day)

### SWOT

| | |
|---|---|
| **Strengths** | Catches PII in unexpected places — free-text descriptions, relationship names, concatenated fields. Adaptive: improves as local models improve. Strong GDPR narrative: "personal data never leaves local infrastructure." No per-field config needed (though it helps). |
| **Weaknesses** | Non-deterministic — the local model might miss PII or false-positive on non-PII. Slower (each tool call adds model inference latency, ~2-10s depending on response size and model). Harder to audit ("what exactly does the model redact?" is not a crisp answer). Local model quality matters — smaller models are worse at NER. Complex architecture with more failure modes. |
| **Opportunities** | Use a fast, specialized NER model instead of a general LLM (e.g., spaCy with a fine-tuned NER pipeline — local, sub-second, deterministic-ish). Cache redaction decisions for repeated entities. The proxy pattern is reusable for other compliance needs (audit logging, rate limiting). |
| **Threats** | Model hallucination could corrupt non-PII data (changes a product name thinking it's a person's name). False negatives create legal exposure you think you've mitigated. Ollama availability/stability on the M1 becomes a dependency for production investigations. Debugging difficulty: when the agent gets wrong data, is it a real issue or a redaction artifact? |

---

## Approach 3: Deterministic Proxy MCP Server (No LLM)

### How It Works

A thin proxy MCP server sits between Claude Code and the real MCP server. It applies deterministic rules: configured field names + regex patterns for emails, phones, DOBs. No LLM involved. Pure deterministic processing.

This is essentially Approach 1 extracted into a separate process rather than baked into the MCP server code. The proxy is a standalone MCP server that forwards tool calls and scrubs responses.

### Implementation Effort

~3-4 days

### SWOT

| | |
|---|---|
| **Strengths** | Clean separation — MCP servers remain unmodified. Reusable across any MCP server, not just ours. Deterministic and auditable. Fast (no model inference). Can be unit tested with known inputs/outputs. Single point of enforcement. |
| **Weaknesses** | Can't catch unstructured PII (names in free text). Regex-only approach misses names that don't follow patterns. Still needs per-client entity/field config. Adds a network hop (minor latency). |
| **Opportunities** | Add NER as an optional module without restructuring. Open-source as a generic MCP privacy proxy. Serve as the foundation for Approach 2 (add local model as optional enhancement). |
| **Threats** | Proxy must keep pace with tool schema changes (forwards calls, must understand the protocol). Same false-completeness risk as Approach 1. Only covers MCP path — CLI would need a separate solution. |

---

## Approach 4: Query-Time Field Exclusion

### How It Works

When querying in production mode, automatically inject `$select` to exclude PII fields from the query itself. The data is never requested from the source system. For Dataverse OData, this is native. For SQL, it means rewriting SELECT clauses.

### Implementation Effort

~1-2 days (for Dataverse; more for SQL)

### SWOT

| | |
|---|---|
| **Strengths** | Strongest possible guarantee — data never leaves the source system. GDPR-perfect: you never collected it. Simplest conceptually. No post-processing, no redaction artifacts. |
| **Weaknesses** | Only works where you control the query structure ($select support). Doesn't help with free-text fields that mix PII with useful data. Lookup/relationship display names are returned by OData $expand and can't be selectively excluded. Some tools return fixed schemas. If the investigation specifically needs PII fields, you're blocked entirely (no graceful degradation). |
| **Opportunities** | Auto-detect PII-candidate fields from Dataverse metadata (fields of type "Email", "Phone", string fields named `*name*`, `*email*`). Combine with Approach 1 as a first defense layer. |
| **Threats** | OData `$expand` on lookups returns display names containing PII. Can't exclude individual fields from expanded entities easily. Some investigation scenarios genuinely need the PII fields. |

---

## Approach 5: NER Pipeline (No LLM, Local, Fast)

### How It Works

Instead of a full LLM, use a dedicated Named Entity Recognition library like spaCy (Python) or compromise.js (JavaScript). These run locally, are fast (~50ms per response), and are specifically trained to detect person names, locations, organizations, emails, etc. Wire this into the redaction layer.

### Implementation Effort

~3-4 days

### SWOT

| | |
|---|---|
| **Strengths** | Catches names in free text without an LLM. Fast (milliseconds, not seconds). Runs locally. More predictable than an LLM. Widely used in GDPR compliance tooling. Purpose-built for exactly this problem. |
| **Weaknesses** | NER models have false positives/negatives (less than LLMs, but still). Needs a good multilingual model (European names in potentially multiple languages). JavaScript NER options (compromise.js) are less mature than Python (spaCy). Adds a dependency. |
| **Opportunities** | Run spaCy as a sidecar process (Python) called from Node.js. compromise.js is pure JS but English-focused. Hybrid: compromise.js for English + regex for structured patterns. |
| **Threats** | European name detection accuracy varies by language. A false positive on a product name or technical term could corrupt investigation data. |

---

## Approach 6: Hybrid Layered Defense (Recommended)

### How It Works

Combine multiple approaches for defense in depth. Each layer catches what the previous one missed. Layers 1-4 are baked into the MCP server, **on by default for production environments**, toggleable off per environment. Layer 5 (local LLM) is optional and requires local infrastructure.

```
Layer 1: Query-time field exclusion ($select)
   | PII fields never requested where possible
   v
Layer 2: Config-based field redaction (service layer)
   | Known PII fields in returned data get tokenized
   v
Layer 3: Regex pattern matching (emails, phones, DOBs)
   | Catches structured PII patterns in any field
   v
Layer 4: NER pipeline (local, fast, baked in)
   | Catches person names, orgs, locations in free text
   v
Layer 5 (optional): Local LLM review (Ollama)
   | Final sweep — catches edge cases the deterministic layers missed
```

**Default behavior:**
- **Production environments:** Layers 1-4 enabled. Layer 5 enabled if local model endpoint is configured.
- **UAT environments:** Layers 1-4 enabled (some clients do data copybacks). Can be toggled off if the UAT is known to have anonymized data.
- **Dev/Training environments:** All layers off by default. Can be toggled on if needed.

### Config Structure

```json
{
  "pii_protection": {
    "enabled": true,
    "token_format": "[REDACTED:{type}:{hash}]",
    "environment_overrides": {
      "dev": { "enabled": false },
      "uat": { "enabled": true, "ner": true, "llm": false },
      "production": { "enabled": true, "ner": true, "llm": "auto" }
    },
    "field_rules": {
      "contact": {
        "exclude_from_select": ["firstname", "lastname", "birthdate"],
        "redact_in_response": ["emailaddress1", "mobilephone"]
      },
      "account": {
        "redact_in_response": ["emailaddress1"]
      },
      "systemuser": {
        "redact_in_response": ["fullname", "internalemailaddress"]
      }
    },
    "global_regex": {
      "email": true,
      "phone": true,
      "date_of_birth": true
    },
    "ner": {
      "enabled": true,
      "scan_fields": ["description", "notetext", "comments", "body"],
      "scan_odata_annotations": true
    },
    "llm": {
      "enabled": false,
      "endpoint": "http://m1server.local:11434",
      "model": "llama3.2:3b",
      "timeout_ms": 15000
    }
  }
}
```

**Config location:** Alongside `.mcp.json` or as env vars (e.g., `PII_PROTECTION=true`, `PII_CONFIG_PATH=./pii-config.json`). Loaded at server startup, immutable during the session. The agent cannot modify it via MCP tools.

**`"llm": "auto"`** means: use the local LLM if the endpoint is reachable at startup; silently skip if not. This makes Layer 5 zero-config on machines that have Ollama running.

### Layer Details

#### Layer 1: Query-Time Field Exclusion

Automatically inject `$select` to exclude configured PII fields before the query is sent. Data never leaves the source system.

- **Applies to:** Dataverse OData queries (`$select`), SQL queries (`SELECT` column lists)
- **Cannot help with:** OData `$expand` display names, free-text fields, fixed-schema tool responses
- **Intercept point:** Service layer, before the HTTP request is made

#### Layer 2: Config-Based Field Redaction

After data is returned but before it's formatted into an MCP response, replace known PII field values with synthetic tokens.

- **Applies to:** Any structured response where field names are known
- **Token format:** `[REDACTED:name:a7f3]`, `[REDACTED:email:b2c1]`, `[REDACTED:dob:d4e5]`
- **Intercept point:** Service layer, on the structured response object

#### Layer 3: Regex Pattern Matching

Scan all string values in the response for structured PII patterns regardless of field name.

- **Patterns:** Email addresses, phone numbers (international formats), dates that look like DOBs, national ID formats (configurable per country)
- **Catches:** PII in unexpected fields, OData annotation values, concatenated strings
- **Intercept point:** After Layer 2, on all string values in the response

#### Layer 4: NER Pipeline

Run Named Entity Recognition on free-text fields to detect person names, organizations, and locations that regex can't catch.

- **Engine:** compromise.js (pure JS, zero external dependencies) for English. Evaluate multilingual options (spaCy sidecar or wink-nlp) for European languages.
- **Scans:** Configured free-text fields (`description`, `notetext`, `comments`) plus OData annotation values (catches relationship display names like `"Maria Schmidt - Contoso Ltd"`)
- **Speed:** ~10-50ms per field. Negligible for typical responses.
- **Intercept point:** After Layer 3, on text fields flagged for scanning

#### Layer 5: Local LLM Review (DEFERRED to v2 — 2026-04-27)

> **Not in v1.** Layer 5 is deferred to a discrete future phase once L1–4 is in real-engagement use. PoC scope of Layer 5 is single-user (Klemens on his Mac); it doesn't gate broader rollout. The section below describes Layer 5 as designed but is not a v1 deliverable.

Final sweep using a local model. The entire response (post-layers 1-4) is sent to a locally-controlled Ollama endpoint with instructions to identify any remaining PII that slipped through.

- **Model:** Small and fast (e.g., `llama3.2:3b` or `phi-3-mini`). This is a classification task, not generation — small models are adequate.
- **Prompt:** "Review this data for any remaining personal identifiable information (names, emails, addresses, phone numbers, dates of birth, ID numbers). Return only the values that should be redacted and their locations. If none found, return CLEAN."
- **Speed:** ~2-5s per response depending on size and model.
- **Intercept point:** After Layer 4, on the complete response text before it's returned to the MCP client.
- **Failure mode:** Q7 (open) — hard-require on startup vs visible-degradation per response. Decide when Layer 5 work resumes.

### Implementation Effort

- Layers 1-3: ~3-4 days
- Layer 4 (NER): ~2-3 days
- ~~Layer 5 (LLM): ~2-3 days~~ — deferred to v2
- Integration testing across packages: ~2 days
- **v1 total (L1–4 + integration): ~7-9 days**

> Day estimates are illustrative — see Execution Model section under Implementation Plan. Claude as the executor compresses these significantly; treat the numbers as a relative-cost ranking between phases.

### SWOT

| | |
|---|---|
| **Strengths** | Defense in depth — five layers, each catching what others miss. Layers 1-4 are baked in and on by default — no per-deployment decision needed. Deterministic layers (1-3) are auditable and explainable to a DPO. NER (Layer 4) catches names in free text without LLM cost. Layer 5 provides a final safety net. Works for both MCP and CLI via shared ServiceContext. Graceful degradation: if NER or LLM is unavailable, earlier layers still protect. |
| **Weaknesses** | Per-client config still required for entity/field mappings (layers 1-2). NER false positives could redact non-PII (product names, technical terms). LLM layer adds latency and non-determinism. Five layers make debugging harder — need clear logging of which layer redacted what. JS NER ecosystem less mature than Python for multilingual European names. |
| **Opportunities** | Auto-generate field config from Dataverse metadata scanning. NER and LLM layers improve independently as libraries/models improve. Reusable across all packages. Could become a differentiating feature — "GDPR-safe AI investigations." Layer 5 could evolve into a more sophisticated local agent that not only redacts but also summarizes. |
| **Threats** | Complexity could lead to misplaced confidence. Unlock mechanisms create bypass paths. NER false positives on European names in unfamiliar languages. LLM hallucination could corrupt data. Config drift as clients add custom fields. |

---

## Comparison Matrix

### Individual Approaches

| Criterion | Field Redaction | Local Model Proxy | Deterministic Proxy | Query Exclusion | NER Pipeline |
|---|---|---|---|---|---|
| **Catches configured fields** | Yes | Yes | Yes | Yes (excludes) | N/A |
| **Catches emails/phones in any field** | With regex | Yes | With regex | No | Yes |
| **Catches names in free text** | No | Yes | No | No | Yes |
| **Deterministic** | Yes | No | Yes | Yes | Mostly |
| **Auditable** | Yes | Difficult | Yes | Yes | Moderate |
| **Speed impact** | Negligible | 2-10s/call | Negligible | None (faster) | ~50ms/call |
| **Implementation effort** | 2-3 days | 5-7 days | 3-4 days | 1-2 days | 3-4 days |
| **Per-client config needed** | Yes | Minimal | Yes | Yes | Minimal |
| **Works for MCP + CLI** | Yes | Harder for CLI | MCP only | Yes | Yes |
| **Agent can bypass** | Theoretically | No | No (separate process) | Theoretically | Theoretically |

### Hybrid Layered (Chosen Approach) — Layer Coverage

| What it catches | L1: $select | L2: Field redact | L3: Regex | L4: NER | L5: Local LLM |
|---|---|---|---|---|---|
| Known PII fields | Excludes | Redacts | — | — | — |
| Emails in any field | — | — | Catches | Catches | Catches |
| Phone numbers in any field | — | — | Catches | — | Catches |
| DOBs in any field | — | — | Catches | — | Catches |
| Names in free text | — | — | — | Catches | Catches |
| Names in OData annotations | — | — | — | Catches | Catches |
| Names in relationship labels | — | — | — | Catches | Catches |
| Unusual/edge-case PII | — | — | — | Sometimes | Catches |
| **Speed** | 0ms | <1ms | <1ms | ~10-50ms | ~2-5s |
| **Deterministic** | Yes | Yes | Yes | Mostly | No |
| **On by default (prod)** | Yes | Yes | Yes | Yes | Auto (if available) |

---

## Key Risks

### 1. The Relationship Name Problem

Dataverse lookup fields return display names via OData annotations:
```
"_primarycontactid_value@OData.Community.Display.V1.FormattedValue": "Maria Schmidt"
```
These aren't in the entity's own fields — they come from OData annotations on expand/lookup. Redaction config for the `contact` entity won't catch this when it appears on an `account` record. The regex layer catches emails but not necessarily names.

### 2. The Notes/Annotation Problem

Dataverse `annotation` records (notes) have a `notetext` field that is free text. Users paste all sorts of PII in there. Field-level redaction can't help — regex or NER is needed to scan the content.

### 3. The "Unlock" Problem

Sometimes the investigation specifically needs PII fields. Any unlock mechanism creates a bypass. Best approach: make unlocking a deliberate, logged action — the user runs a CLI command locally (not through the agent) and views the data in their terminal, then tells the agent what they found. The agent never sees the raw PII.

### 4. Config Drift

Clients add custom fields. A new `cr123_personal_id_number` column won't be in the config until someone adds it. Metadata scanning (auto-detecting fields of type "Email", "Phone", or with names matching patterns) helps but isn't foolproof.

### 5. Agent Circumvention

Low risk but worth noting: if the agent has write access to the filesystem, it could theoretically edit the config. Mitigation: config is read once at server startup (immutable during session), or lives in a location the agent can't write to (e.g., the `.mcp.json` env vars themselves).

---

## Decision

**Implement the Hybrid Layered approach. v1 ships Layers 1–4; Layer 5 deferred to v2 (decided 2026-04-27).** Layers 1-4 are baked into the MCP server and on by default for production. Layer 5 (local LLM) is included in the architecture and config schema but its implementation phase is deferred until L1–4 is in real-engagement use.

### Why This Over the Alternatives

1. **It's in our codebase.** We control the service layer. We can intercept at the point where data is still structured, which is far more reliable than post-processing text or running a proxy.
2. **It covers both MCP and CLI.** Both share the ServiceContext. Redaction at the service layer protects both paths automatically.
3. **Layers 1-3 are deterministic and auditable.** You can explain to a DPO exactly what gets redacted and why.
4. **Layer 4 (NER) catches what config can't.** Names in free text, OData annotations, relationship display names — the long tail of PII leakage.
5. **Layer 5 (local LLM) is the safety net.** It catches edge cases that even NER misses, and it keeps all data local. It's optional but zero-config on machines with Ollama.
6. **The proxy approach adds architectural complexity for no benefit.** Since we own the MCP servers, there's no advantage to intercepting externally.

### Why the LLM Is Layer 5, Not Layer 1

The local model is powerful but non-deterministic and slow. Making it the primary mechanism would mean every tool call depends on model availability and adds seconds of latency. By placing it last, layers 1-4 handle 95%+ of PII deterministically and fast. Layer 5 only needs to catch what slipped through — a much simpler task for a small model.

---

## Implementation Plan

### Scope

Build the full 5-layer PII protection system into `@mcp-consultant-tools/core`, then wire it into all packages. The system is controlled by a single env var (`PII_PROTECTION=true`) plus an optional config file for per-client field mappings.

### Environment Behavior

| Environment | Default | Layers Active (v1) |
|---|---|---|
| Dev / Training | Off | None (toggle on with `PII_PROTECTION=true`) |
| UAT | On | 1-4 (toggle off with `PII_PROTECTION=false` if data is known-anonymized) |
| Production | On | **1-4** (Layer 5 deferred to v2; activates in v2 if a locally-controlled endpoint is reachable) |

Environment type is determined by existing env vars or a new `ENVIRONMENT_TYPE` var.

### Deployment Topology — Where Layer 5 Actually Runs

**Layers 1–4 run inside the MCP server** as pure JS/TS. No native dependencies, no platform-specific code, identical behaviour on Mac/Windows/Linux/ARM/x64. Cross-platform is free for these layers.

**Layer 5 is an HTTP client** to a configurable endpoint. The endpoint URL is the only platform-relevant decision; the MCP server itself doesn't care where it points. Three deployment shapes, all valid, all share the same code path:

| Mode | Endpoint | Use case | Status |
|---|---|---|---|
| **PoC** | `http://localhost:11434` (Ollama on the consultant's machine) | Klemens's iteration loop on Apple Silicon. Fast (~30+ tok/s on 16GB+), zero infra. | **Current target.** |
| **ASSURANCE-team mode** | `https://...` pointing at ASSURANCE-managed model host (M1 server today; dedicated Linux+GPU box later) | Realistic deployment for the Windows majority. One model host serves many consultants. No per-laptop GPU requirement. | Document as a deployment option once PoC works. |
| **Client-tenant mode** | Azure VM with GPU SKU (NC-series) inside the client's subscription | Strongest data-sovereignty story. Required where the contract forbids data leaving the client tenant, even to SI infrastructure. Per-engagement deploy cost (GPU VMs aren't cheap idle). | Deploy per-engagement when contracted. |

**Why this matters:**
- **Most consultants are on Windows corporate laptops without a discrete GPU.** Ollama runs there but only on CPU — 5–10 tok/s for a 3B model, 15–30s per redaction sweep. That's unworkable as a per-call dependency.
- **Apple Silicon is the unicorn.** Native Ollama on an M-series Mac is fast enough that local-on-laptop is genuinely viable. That makes Klemens's machine a fine PoC platform but a misleading benchmark for everyone else.
- **Endpoint-agnostic build wins.** Because we treat Layer 5 as just a URL, none of the above is hard-coded. Switching from `localhost:11434` to a remote SI host or a client-tenant VM is one config change. No code changes per environment.

**Constraint that makes "centralised model host" not equivalent to "send PII to the cloud":**
The model host MUST be locally-controlled. "Local" in this plan never means "on the laptop" — it means *not US-cloud, not behind any third party that processes data outside the agreed jurisdiction*. ASSURANCE-managed UK infra and client-tenant Azure both satisfy this. OpenAI / Anthropic / Bedrock / etc. do not, by definition, satisfy it (they ARE the threat the redaction protects against).

**Implication for Layer 4 (NER):** This deployment reality strengthens the case for JS-only NER libraries (compromise.js, wink-nlp) over Python-dependent options (spaCy sidecar, Microsoft Presidio). Every Windows laptop running Python is a per-machine install/maintenance/IT-policy headache. JS NER ships as an npm dependency. Captured as a cross-cutting consideration on Q2 above.

### Execution Model — How This Gets Built

**Implementer:** Claude (Sonnet/Opus) operating in this repo, with Klemens as design reviewer at the four decision-point gates of the vertical slice (steps 1, 4, 6, 8).

**Time estimates in this plan are illustrative, not literal.** The original "~10 days" / "~3 days" effort numbers were drafted as if a human were writing this. With Claude as the executor the wall-clock is dramatically shorter; what matters is the *step boundaries* and *validation gates*, not the day count. Treat day estimates as a relative-cost ranking between phases, nothing more.

**Sub-agent discipline.** To keep the main coordination context clean, use sub-agents heavily:
- **Build sub-agents** for each vertical-slice step. Spawn one sub-agent per layer implementation; it sees the relevant files, makes edits, returns a summary. Don't keep raw file content + iteration noise in the main context.
- **Test sub-agents** for verification. The `mcp-local-tester` subagent (`/test-mcp-local`) is the canonical path for verifying that an MCP server change works against the test environment. It runs the build, spawns the server as a subprocess, exercises the tool, and reports pass/fail. Use it at every validation gate.
- **Worktree isolation** for any step that touches multiple packages or risks breaking an in-progress thread. The `Agent` tool's `isolation: "worktree"` mode is appropriate.

**The "pretend production" environment.** All v1 validation runs against `https://mcptests.crm4.dynamics.com` — Klemens's safe Dataverse test environment (per the project CLAUDE.md). This is the test target for the step-4 decision point and every subsequent layer test. Sub-agents can write their own scratch `.mcp.json` files pointing at it as needed. Never use real client environments during v1 build.

**What the test environment needs:** known PII seeded into a few representative entities (`contact`, `account`, `systemuser`, an `annotation` record with PII in `notetext`) before the step-4 decision point can produce a meaningful answer. The Phase 0.5 subsection below specifies the exact records to seed.

### Phase 0.5: Seed Test Data (DO THIS FIRST)

**Goal:** Populate `mcptests.crm4.dynamics.com` with deliberate PII fixtures that exercise every redaction layer. Step 4's "decision point" is meaningless without known-PII data to test against.

**Tooling:** Use the configured `powerplatform-data` MCP server (or `mcp-pp-data-cli` for batch creates — see `mcp-cli-preference` skill in CLAUDE.md). Verify the target environment is `mcptests.crm4.dynamics.com`, NOT a client environment.

**All values below are synthetic.** None of these are real people. If a name happens to coincide with a real person, that is incidental — the test environment is not contractually privacy-constrained. Do not substitute real client data.

#### Record 1 — Contact: Maria Schmidt (German PII, multilingual NER target)

| Field | Value |
|---|---|
| `firstname` | `Maria` |
| `lastname` | `Schmidt` |
| `emailaddress1` | `maria.schmidt@contoso.de` |
| `birthdate` | `1985-03-12` |
| `mobilephone` | `+49 30 12345678` |
| `description` | `Spoke with Maria Schmidt about the Q1 issue. She mentioned john.smith@example.com is the right contact at the partner. Her German colleague Klaus Müller is on holiday until 2026-05-15.` |

**Exercises:** Layer 2 (configured fields), Layer 3 (regex on `description` for embedded email/phone/DOB-like dates), Layer 4 (NER for "Maria Schmidt", "Klaus Müller"), and Q1 cross-call correlation (the same Maria appearing across multiple queries must produce the same token within one server lifetime).

#### Record 2 — Contact: John Smith (English PII baseline)

| Field | Value |
|---|---|
| `firstname` | `John` |
| `lastname` | `Smith` |
| `emailaddress1` | `john.smith@example.com` |
| `birthdate` | `1978-08-22` |
| `mobilephone` | `+44 20 1234 5678` |
| `description` | `Long-term customer. Last spoke 2024-11-03. Reachable on +44 20 1234 5678.` |

**Exercises:** English-name NER baseline. Tests Layer 4 false-positive risk — "John Smith" is a common-enough name that NER must catch without flagging surrounding common words.

#### Record 3 — Contact: Klaus Müller (Unicode + non-English NER)

| Field | Value |
|---|---|
| `firstname` | `Klaus` |
| `lastname` | `Müller` |
| `emailaddress1` | `klaus.mueller@example.de` |

**Exercises:** Unicode handling end-to-end. Some NER libraries silently mangle non-ASCII names — this fixture catches that.

#### Record 4 — Account: Contoso Deutschland GmbH

| Field | Value |
|---|---|
| `name` | `Contoso Deutschland GmbH` |
| `emailaddress1` | `info@contoso.de` |
| `primarycontactid` | Lookup → Maria Schmidt's contact (record 1) |

**Exercises:** OData expansion path. When the account is queried with `$expand=primarycontactid` (or with `?$select=...&$expand=primarycontactid($select=...)`) Dataverse returns a `_primarycontactid_value@OData.Community.Display.V1.FormattedValue: "Maria Schmidt"` annotation. This is the "relationship name problem" called out in Key Risks — Layer 4 must catch it because Layer 2's per-entity field rules can't (the name appears on the *account* record, not the contact record).

#### Record 5 — Annotation (note) on Maria Schmidt's contact

| Field | Value |
|---|---|
| `subject` | `Customer call notes` |
| `notetext` | `Customer reported issue 2026-04-15. Spoke with Maria Schmidt at maria.schmidt@contoso.de, mobile +49 30 12345678. DOB confirmed 12 March 1985. Original escalation came from John Smith (john.smith@example.com).` |
| `objectid` | Lookup → Maria Schmidt's contact (record 1) |
| `objecttypecode` | `contact` |

**Exercises:** Layer 3 (regex on free text), Layer 4 (NER on free text), AND demonstrates Layer 2's structural limitation — note records use the generic `notetext` field across all entities, so per-entity field config can't redact PII inside it. Forces the regex/NER layers to do real work.

#### Verification of seeding

After creating the fixtures, run these checks (manually or via tool calls):

1. `query-records` against `contact` filtered by `lastname eq 'Schmidt'` → returns Maria with all five PII fields populated.
2. `query-records` against `account` filtered by `name eq 'Contoso Deutschland GmbH'` with `$expand=primarycontactid` → response includes the `_primarycontactid_value@OData.Community.Display.V1.FormattedValue: "Maria Schmidt"` annotation.
3. `query-records` against `annotation` filtered by `_objectid_value eq <maria-contact-id>` → returns the note with `notetext` containing all the embedded PII.
4. Confirm none of the values inadvertently match a real person — quick eyeball.

**Once seeded, log the action and proceed to Step 1 (Phase 1.1 + 1.7 skeleton).**

### Phase 1: Core Redaction Engine (packages/core)

**Goal:** Build the shared redaction infrastructure that all packages will use.

> **DISCUSS BEFORE BUILD:** the 1.1–1.8 sub-step ordering itself is an open question (Q5 in "This is not yet complete before implementation" above). The horizontal slice below is the original draft; a vertical-slice alternative is on the table. Don't start 1.1 before Q5 is decided.

#### 1.1 Config Schema and Loader
- Define TypeScript types for PII protection config
- Support loading from: JSON config file (`PII_CONFIG_PATH`), env vars (simple on/off), or defaults
- **Per-layer toggles required** — each of L1–L5 individually switchable on/off so we can isolate behaviour during iteration. Not just a master switch.
- Config is immutable after load — read once at startup
- Provide sensible defaults (common Dataverse PII fields, standard regex patterns)
- **Environment detection (decided 2026-04-27, Q3):** Read `MCP_ENVIRONMENT_TYPE` env var. Accept `production` / `uat` / `dev`. **If unset, treat as `production`** (fail-safe default).
- **Refuse-to-start contract (decided 2026-04-27, Q3):** If `MCP_ENVIRONMENT_TYPE=production` AND (`PII_PROTECTION` is unset/false OR the loaded config fails schema validation OR any required Layer 1–4 component fails its self-check), the loader throws and the process exits with code 1 and a stderr message that names the missing piece. No silent fallback. No "warn and continue" branch. No env override that bypasses redaction.
- **Session salt generation (decided 2026-04-27, Q1):** Generate a 256-bit cryptographically random salt at loader-init time using `crypto.randomBytes(32)`. Hold it on the config object in process memory only. Never log it. Never persist it. Discarded on process exit.
- **Files:** `packages/core/src/pii/config.ts`, `packages/core/src/pii/types.ts`

> **DISCUSS BEFORE BUILD:** Q5 (build order) determines whether 1.1 gets built ahead of 1.2–1.6 in one go (horizontal slice) or alongside Layer 2 in a vertical slice. Decide before starting any code.

#### 1.2 Layer 1 — Query-Time Field Exclusion
- Utility function: given an entity name and config, return the list of fields to exclude from `$select`
- Integration point: services call this before constructing OData/SQL queries
- **Files:** `packages/core/src/pii/field-exclusion.ts`

#### 1.3 Layer 2 — Config-Based Field Redaction
- Utility function: given a structured response object, entity name, and config, replace known PII field values with tokens
- Token generation: `[REDACTED:{type}:{6-char-hex}]` where `hex = truncate(HMAC-SHA256(session_salt, value), 6)`. `session_salt` is a 256-bit cryptographically random value generated at MCP server startup, held in process memory only, never persisted. (Decided in Q1 — see "This is not yet complete" section above.)
- Must handle nested objects, arrays of records, OData `@OData.Community.Display.V1.FormattedValue` annotations
- **Files:** `packages/core/src/pii/field-redaction.ts`

> **DECIDED 2026-04-27 (Q1):** Token scope is per-session via salted HMAC. Token format `[REDACTED:{type}:{6-char-hex}]` with `hex = truncate(HMAC-SHA256(session_salt, value), 6)`. Same value within one server lifetime → same token; cross-call correlation preserved. Restart cycles the salt. See Q1 in "This is not yet complete" section for full rationale.

#### 1.4 Layer 3 — Regex Pattern Matching
- Utility function: scan all string values in a response for structured PII patterns
- Built-in patterns: email, phone (international), DOB-like dates, common EU national ID formats
- Extensible: config can add custom patterns per client
- Runs after Layer 2 — catches PII in fields not explicitly configured
- **Files:** `packages/core/src/pii/regex-redaction.ts`

#### 1.5 Layer 4 — NER Pipeline
- Evaluate and integrate a JS NER library (compromise.js as first candidate, wink-nlp as fallback)
- Scan configured free-text fields for PERSON, ORG, LOCATION entities
- Also scan OData annotation values (relationship display names)
- Configurable: which fields to scan, which entity types to redact
- **Files:** `packages/core/src/pii/ner-redaction.ts`

> **DISCUSS BEFORE BUILD:** Q2 (library shortlist + eval corpus). Microsoft Presidio is not currently in the candidate list but the SI AI usage policy doc Section 5 recommends it. Decide whether Presidio is in the spike, and define the eval set (which languages, which scoring rule) before any library work starts.

#### 1.6 Layer 5 — Local LLM Review — DEFERRED to v2 (2026-04-27)

> **Not in v1.** Layer 5 is deferred per the decision in "Decisions already taken in this round". The section below stays for context when v2 work picks up.

- HTTP client for Ollama API (`/api/generate` or `/api/chat`)
- Startup probe: check if endpoint is reachable, cache result
- Prompt template for PII detection (classification, not generation)
- Parse LLM response to identify remaining PII values and their positions
- Apply redaction tokens to identified values
- Timeout and fallback: behaviour depends on Q7 outcome (open, deferred to v2)
- **Files:** `packages/core/src/pii/llm-redaction.ts`

#### 1.7 Pipeline Orchestrator
- Compose layers 1-5 into a single `PiiProtectionPipeline` class
- Configurable: which layers are active (per-layer toggle from 1.1)
- **Observe-mode flag** — pipeline runs but does not replace values; emits "would have redacted X" to a side channel so we can validate recall against real production-shaped responses without breaking the agent. Required for safe rollout.
- Logging: each layer logs what it redacted (to stderr, not stdout) with a tag (`[PII:L1]`, `[PII:L2]`, etc.) for debugging
- **Structured per-layer report** must be exposed (not just stderr-tagged log lines) so the per-call redaction summary, the explain-last-call tool, and the CLI diff view can all consume it. Stderr is operational debug; the structured report is the supply for the consultant/DPO/auditor surfaces.
- Expose a simple API: `pipeline.redactResponse(entityName, data)` and `pipeline.getExcludedFields(entityName)`
- **Files:** `packages/core/src/pii/pipeline.ts`, `packages/core/src/pii/index.ts`

> **DECIDED 2026-04-27 (Q4):** Per-call summary IS in v1. Orchestrator's output contract carries the structured per-layer report from day one. MCP tool wrappers append a compact human-readable footer derived from that report to every response. The `pii-explain-last-call` tool and the CLI diff view are deferred to v1.5 but the structured report they would consume is built today.

#### 1.8 Unit Tests
- Test each layer in isolation with known inputs/outputs
- Test pipeline composition (layers running in sequence)
- Test config loading and defaults
- Test graceful degradation (NER unavailable, LLM unreachable)
- **Files:** `packages/core/src/pii/__tests__/`

> **DISCUSS BEFORE BUILD:** if Q5 picks the vertical-slice ordering, per-layer tests live with each layer (not all batched at the end), and 1.8 becomes integration-test-only.

### Phase 2: PowerPlatform Integration

**Goal:** Wire the PII pipeline into the PowerPlatform packages (highest PII density).

#### 2.1 powerplatform-data (Read/Write CRUD)
- Integrate Layer 1: modify query-building in service methods to exclude PII fields via `$select`
- Integrate Layers 2-5: wrap service return values through the pipeline before MCP response construction
- Update `context-factory.ts` to initialize `PiiProtectionPipeline` and make it available on ServiceContext
- **Key services:** `read-service.ts` (queries), `write-service.ts` (responses after create/update)

> **DISCUSS BEFORE BUILD:**
> - The actual leverage point for `query-records` and friends is `DataService.queryRecords` in `packages/powerplatform-core/src/services/DataService.ts` — `powerplatform-data` is a thin facade. Putting Layer 1 ($select injection) at the core level covers all three PP packages from one place. Decide: layer-1 in `powerplatform-core/services/DataService` (recommended), or duplicate across the three PP packages.
> - The file references above (`read-service.ts`, `write-service.ts`) don't exist as separate files — `powerplatform-data` has tools split into `read-tools.ts` / `write-tools.ts` but service logic delegates to `powerplatform-core`. Update file references when the build path is decided.
> - Q5.1: what does Layer 1 do when the user already passes a `select` array containing PII fields?
> - Q5.3: `createContextSafeResponse` writes responses to disk in `.context/.mcp-{abbrev}-cache/` — pipeline must run before that helper, asserted by test.
> - Q5.2: `http-server.ts` exists in this package — third path alongside MCP and CLI. Verify it shares ServiceContext.

#### 2.2 powerplatform (Read-Only Metadata + Queries)
- Lighter integration: mainly Layer 2-5 on tool responses
- Some tools return entity metadata (no PII) — skip those
- Tools that return record data (e.g., sample queries, environment data) need full pipeline

#### 2.3 CLI Integration
- CLI shares ServiceContext, so pipeline is available automatically
- Verify that `outputResult()` in CLI path also passes through the pipeline
- Test CLI commands with PII protection enabled

#### 2.4 Integration Tests
- Test with real Dataverse responses (from test environment, with known PII seeded)
- Verify: configured fields redacted, emails caught by regex, names caught by NER
- Verify: OData annotation display names caught
- Verify: Layer 5 catches anything layers 1-4 missed (use deliberately tricky PII)

### Phase 3: Cross-Package Rollout

**Goal:** Extend PII protection to all other packages.

#### 3.1 Azure DevOps
- Work item fields: `System.AssignedTo`, `System.CreatedBy`, `System.ChangedBy` contain user display names and emails
- Comments and discussion threads contain free text with potential PII
- Wiki pages: unlikely PII but free text

#### 3.2 Azure SQL
- Query results can contain anything — rely on Layers 3-5 (regex, NER, LLM) since we don't know the schema ahead of time
- Could auto-detect from column names (heuristic: columns named `*name*`, `*email*`, `*phone*`)

#### 3.3 Other Packages
- Application Insights / Log Analytics: trace data may contain user identifiers in custom dimensions
- SharePoint: document metadata, list items may contain names
- Service Bus: message bodies are opaque — scan with regex + NER
- Teams: messages contain user names and content

#### 3.4 Package-Specific Config Defaults
- Each package ships with sensible default field mappings for its domain
- e.g., PowerPlatform knows that `contact.firstname`, `contact.lastname` are PII
- e.g., Azure DevOps knows that `System.AssignedTo` is PII
- Client config extends/overrides these defaults

### Phase 4: Testing and Validation

#### 4.1 End-to-End Testing
- Set up a test scenario: production-like Dataverse environment with seeded PII
- Run a typical investigation workflow with PII protection enabled
- Verify: agent can still diagnose issues effectively with redacted data
- Verify: no PII leaks through any layer

#### 4.2 Performance Benchmarking
- Measure latency impact of each layer
- Verify: Layers 1-4 add <100ms total
- Verify: Layer 5 adds <5s and doesn't block if unavailable

#### 4.3 Local LLM Validation — DEFERRED to v2 (Layer 5)
- Test with multiple Ollama models (llama3.2:3b, phi-3-mini, mistral)
- Measure PII detection accuracy per model
- Establish recommended minimum model for reliable detection
- Test timeout and fallback behavior

#### 4.4 NER Accuracy Assessment
- Test compromise.js / wink-nlp with European names (German, Dutch, French, Polish, etc.)
- Measure false positive rate on technical terms and product names
- If JS NER is insufficient for multilingual, evaluate spaCy sidecar approach

### Phase 5: Documentation and Rollout

#### 5.1 Configuration Guide
- How to enable/disable per environment
- How to add client-specific field mappings
- How to set up the local LLM endpoint
- Troubleshooting: "why was this field redacted?" (check logs with `[PII:Lx]` tags)

#### 5.2 Client Onboarding Template
- Per-client PII config template
- Checklist: which entities contain PII in this client's Dataverse
- Include auto-detection tool that scans metadata and suggests config

#### 5.3 Update Existing Documentation
- Update all package CLAUDE.md files with PII protection section
- Update technical docs with PII pipeline architecture
- Update README with the feature overview

---

## v1 Deliverables Checklist

A v1 implementation is complete when all of the following pass. Run this checklist before declaring v1 done; gaps mean Step 8 isn't finished.

### Functional

- [ ] `packages/core/src/pii/` directory exists with `config.ts`, `types.ts`, `pipeline.ts`, `field-redaction.ts`, `regex-redaction.ts`, `field-exclusion.ts`, `ner-redaction.ts`, `index.ts`. **`llm-redaction.ts` is NOT created in v1.**
- [ ] `MCP_ENVIRONMENT_TYPE` env var honoured. Missing or `production` → triggers refuse-to-start when `PII_PROTECTION` is unset/false or config validation fails.
- [ ] Refuse-to-start path tested: server with `MCP_ENVIRONMENT_TYPE=production` and no `PII_PROTECTION` exits with non-zero code and a stderr message that names the missing piece.
- [ ] Session salt generated at startup via `crypto.randomBytes(32)`. Never logged. Never persisted. Discarded on process exit. (Spot-check: stderr/log output for any string that could be the salt; assert the absence.)
- [ ] Token format `[REDACTED:{type}:{6-char-hex}]` produced by `truncate(HMAC-SHA256(session_salt, value), 6)`.
- [ ] Per-layer toggles (`l1`, `l2`, `l3`, `l4`) work independently — each can be turned off in config without affecting the others.
- [ ] Observe-mode flag emits "would have redacted X" reports without modifying response data.
- [ ] Per-call summary footer appended to MCP responses with redaction counts by category and layer (e.g. `[PII protection: 3 names + 2 emails + 1 phone redacted across 4 records by L2/L3]`).
- [ ] Pipeline integrated at `DataService.queryRecords` in `packages/powerplatform-core/src/services/DataService.ts` — single leverage point covering all 3 PowerPlatform packages.
- [ ] CLI commands honour the same pipeline (shared ServiceContext via `context-factory.ts`).

### Test coverage

- [ ] Unit tests per layer in `packages/core/src/pii/__tests__/` covering: known inputs/outputs, edge cases (empty values, nested objects, OData annotations), and graceful degradation.
- [ ] Integration test against the seeded test data validates ALL of:
  - [ ] Layer 1 excludes configured fields from `$select` (queried response simply does not contain them).
  - [ ] Layer 2 redacts configured field values on `contact` (firstname, lastname, emailaddress1, birthdate, mobilephone) and `account.emailaddress1`.
  - [ ] Layer 3 catches the embedded email + phone + DOB-pattern in `description` and `notetext` when those fields are NOT in the entity's Layer 2 config.
  - [ ] Layer 4 catches "Maria Schmidt", "Klaus Müller", "John Smith" when they appear in free-text fields.
  - [ ] Same Maria across two separate queries produces the same token within one server lifetime (Q1 correlation).
  - [ ] Server restart produces a different token for the same Maria (Q1 cross-session privacy).
  - [ ] OData annotation `_primarycontactid_value@OData.Community.Display.V1.FormattedValue: "Maria Schmidt"` IS redacted when querying the account with `$expand`.

### Cross-package

- [ ] PowerPlatform packages (powerplatform, powerplatform-data, powerplatform-customization) all routed through the pipeline via shared ServiceContext.
- [ ] Azure DevOps — `System.AssignedTo`, `System.CreatedBy`, `System.ChangedBy`, `System.AssignedToDisplayName` redacted; comments / discussion threads scanned by Layer 3+4.
- [ ] At least one other package (Azure SQL or Application Insights) demonstrably routes through the pipeline.

### Documentation

- [ ] Each affected package's `CLAUDE.md` mentions PII protection and points to the technical doc.
- [ ] `docs/technical/PII_PROTECTION_TECHNICAL.md` (new) documents architecture, config schema, env vars, and how to add per-client field rules.
- [ ] `docs/documentation/pii-protection.md` (new, short, ≤100 lines) — user-facing config guide.
- [ ] Repo-root `README.md` mentions the feature.

### Operational

- [ ] No `console.log` / stdout writes in any new file (MCP stdio hygiene per CLAUDE.md cross-repo contract).
- [ ] Pre-commit hook passes (no secret patterns in any new file).
- [ ] All new env vars added to `.env.example`.
- [ ] Beta release notes drafted at `docs/release-notes/vX.Y.Z-beta.N.md` describing the feature.
- [ ] Release-notes commit-push workflow runnable.

### Out of v1 scope (DO NOT BUILD — listed for fresh-session clarity)

- Layer 5 (local LLM review) — deferred to v2.
- Phase 6 (audit & compliance logging) — separately scoped session.
- `pii-explain-last-call` MCP tool — deferred to v1.5.
- `--redaction-diff` CLI option — deferred to v1.5.
- Per-client config templates beyond default + env-var overrides — v1.5+.
- Auto-detection of PII-candidate fields from Dataverse metadata — v1.5+.

---

## Phase 6: Audit and Compliance Logging — DESIGN PENDING

> **Status:** Requirement established 2026-04-27. Detailed design and implementation deferred to a dedicated session. **Do not begin Phase 6 implementation as part of Phases 1–5 work** — it needs its own scope.
>
> **DISCUSS BEFORE PHASE 6 DESIGN SESSION:** an `auditLogger` already exists at `packages/core/src/utils/audit-logger.ts` with operation logging, file output, CSV/JSON export, in-memory retention, statistics, and an `auditOperation` wrapper. Phase 6 should likely **extend** this rather than greenfield a new system. Q6 in "This is not yet complete before implementation" — decide before the Phase 6 design session.

### Why this is needed

The five-layer redaction pipeline (Phases 1–5) prevents PII from reaching the LLM. But "we anonymise before sending" is **unfalsifiable without an audit trail**. If a client alleges a breach — or a regulator asks what data the LLM saw during an engagement — there must be a per-investigation forensic record showing exactly what was redacted, what was sent, and what came back.

This is the difference between a technical control (the pipeline) and a defensible compliance posture (pipeline + audit). Both are required for the SI AI usage policy to authorise enterprise-tier external LLMs against production data via this pipeline.

Reference: `~/Obsidian/assurance-work/Smartimpact/ai-usage-policy-crm-work.md` — the policy document explicitly conditions the "Conditional" verdicts in the L1–4 and L1–5 columns on Phase 6 being live.

### High-level requirements

The audit log must capture, per investigation session:

- **Inbound prompt manifest** — timestamp, consultant identity, client identity, environment, redaction layers applied, redaction *counts by category* (e.g. "3 emails, 2 phone numbers, 1 person name redacted from response"). **Never the raw values.**
- **Outbound response manifest** — what came back from the LLM, redactions re-applied if any.
- **Tool-call trail** — each MCP tool invocation, the entity/query, fields excluded vs redacted vs passed.
- **Failure events** — Layer 5 unreachable, NER timeout, regex catching something Layers 1–2 missed.
- **Anchor to the ADO work item** — every audit batch links to the ticket where the work was authorised; investigations have a single forensic address.

### Critical design constraints (non-negotiable)

1. **The audit log must NOT itself contain PII.** Log "redacted 1 person name from `contact.firstname`", never "redacted 'Maria Schmidt'". Otherwise the audit log becomes the breach. This constraint pervades every design decision below.
2. **Local or client-tenant only.** Audit storage in Azure Storage in the client's tenant, or ASSURANCE-controlled UK storage. Never US cloud — the audit log existing in the US would defeat the purpose of redacting before sending to the US LLM.
3. **Append-only / tamper-evident.** Hash chain or signed entries so a consultant cannot retroactively edit what they redacted.
4. **Retention aligned to GDPR.** Investigations get logged for the duration the client retains the underlying records, plus a window. Document the retention policy as part of the per-client AI register.
5. **Searchable for breach forensics.** "What did consultant X see between dates Y and Z, in client Z, against entities A and B?" — answerable in under 60 seconds.

### Open design questions (for the dedicated session)

- **Storage backend.** Azure Storage in the client tenant, ASSURANCE-central UK Azure Storage, ADO project, or a hybrid? Decision likely depends on contract scoping with each client.
- **Hash chain mechanism.** Self-rolled, immutable blob storage, third-party append-only log, or a combination?
- **Retention enforcement.** Per-client policy file? Tied to the per-client AI register that the SI policy doc references?
- **Access control.** Who can read the audit log — the consultant who created it, an SI compliance lead, the client DPO on request? Separation of concerns matters.
- **Schema versioning.** Audit format will evolve. Versioning baked in from day one.
- **Integration with existing logging infrastructure.** SI uses ADO + AppInsights + Azure Storage today. What survives, what's new, what gets unified?
- **Performance impact.** Audit must not slow the agent loop. Async / batched / fire-and-forget vs synchronous / blocking?
- **Bypass detection.** What stops a consultant from running the MCP server with audit disabled? Mandatory build flag? Server refuses to start without audit configured? Layer-by-layer "this layer fired but did not log" detection?
- **Breach-simulation test fixtures.** How do we prove the audit trail would actually surface a breach — what do the synthetic test scenarios look like?

### What this is not

This section deliberately does NOT specify:

- The wire format for the per-layer "what got redacted" reporting
- The exact schema of an audit record
- The choice between Azure Storage, immutable blob, ADL Gen 2, or something else
- Cost modelling at scale
- Migration/retention rotation tooling

Those are the deliverables of the dedicated Phase 6 design session.

### Effort estimate

**Not yet estimated.** Implementation requires its own scoping session before commitment. Rough order of magnitude: comparable to a single layer of the pipeline (~3–5 days of code) plus design work (~1–2 days) and integration testing (~2 days). But this is a guess — do the scoping session first.

### Until Phase 6 ships

Phases 1–5 are still the right architecture and can be built independently of Phase 6. But the SI AI usage policy should NOT authorise enterprise-tier external LLMs against production data via the redaction pipeline alone. The pipeline is the technical mitigation; the audit log is what makes it defensible. **Both are needed.**
