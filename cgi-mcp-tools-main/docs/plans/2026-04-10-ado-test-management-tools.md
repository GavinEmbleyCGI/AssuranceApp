# Feature Request: Test Management Tools for ADO MCP Server

**Package:** `@mcp-consultant-tools/azure-devops`
**Requested by:** Klemens Stelk
**Date:** 2026-04-10
**Context:** Story #1928 plugin testing — had to drop to raw REST API calls for test run creation

---

## Background

During dev testing of a Dataverse plugin (#1928), we needed to:
1. Create a Test Case work item (child of the user story)
2. Execute API-driven tests via MCP
3. Create a Test Run to record the execution
4. Add per-step test results with pass/fail outcomes
5. Complete the run
6. Link the test case back to the run and the parent story

Steps 1 and 6 (partially) were possible via existing MCP tools (`create-work-item`, `update-work-item`). Steps 2-5 required raw `curl` calls against the ADO REST API because no MCP tools exist for the Test Management API.

### What Worked

- **Automated test runs bypass the Test Plan requirement.** Setting `isAutomated: true` on `POST _apis/test/runs` allows creating runs without a Test Plan. This is critical because Test Plans require the Azure Test Plans extension (extra license), but automated test runs work on Basic.
- **Test results with per-step detail.** The `_apis/test/runs/{id}/results` endpoint accepts structured results with outcome, comments, and test case references.
- **Hyperlinks as run references.** ADO doesn't support artifact links from work items to test runs, but hyperlinks with descriptive comments (`"Test Run #171 — 8/8 Passed"`) provide a workable link from test cases to their runs.
- **"Tests" / "Tested By" relations.** The `Microsoft.VSTS.Common.TestedBy-Forward/Reverse` link type connects stories to test cases bidirectionally.

### What Didn't Work

- **`ArtifactLink` to test runs.** `vstfs:///TestManagement/TcmTestRun/{id}` is not a recognised artifact URI. No native artifact link type exists for test runs on work items.
- **Test Plan creation.** `POST _apis/testplan/plans` returns "unauthorized" — requires Azure Test Plans license. This blocks formal test suites and manual test execution tracking.
- **Native test case ↔ run association.** The `testCase.id` property on test results didn't create a visible backlink from the Test Case work item to the run. The association only works within the Test Plans UI, not on the work item itself.

---

## Proposed Tools

### Core: Test Run Lifecycle

#### `create-test-run`

Create a test run. Always sets `isAutomated: true` to bypass the Test Plan requirement.

**Parameters:**
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `project` | string | yes | Project name |
| `name` | string | yes | Run name (e.g., "Plugin Test — #1928 — 2026-04-10") |
| `comment` | string | no | Run description/context |
| `testCaseIds` | number[] | no | Test Case work item IDs to associate |
| `buildId` | number | no | Build ID if run is tied to a pipeline |

**Returns:** `{ runId, name, url, webAccessUrl }`

**Notes:**
- Sets `isAutomated: true` automatically (no Test Plan needed)
- If `testCaseIds` provided, adds hyperlinks from each test case to the run URL (with comment showing run name and date) — this is the workaround for ADO's missing native artifact link

#### `add-test-results`

Add test results (one per test step or test case) to an existing run.

**Parameters:**
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `project` | string | yes | Project name |
| `runId` | number | yes | Test run ID |
| `results` | array | yes | Array of result objects (see below) |

**Result object:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `title` | string | yes | Test step/case title |
| `outcome` | string | yes | `Passed`, `Failed`, `NotExecuted`, `Blocked`, `NotApplicable` |
| `comment` | string | no | What happened — actual values, error messages |
| `testCaseId` | number | no | Link to Test Case work item |
| `automatedTestName` | string | no | Dot-notation test name (for filtering/grouping) |

**Returns:** `{ count, results: [{ id, title, outcome }] }`

#### `complete-test-run`

Mark a test run as completed.

**Parameters:**
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `project` | string | yes | Project name |
| `runId` | number | yes | Test run ID |
| `comment` | string | no | Completion summary |

**Returns:** `{ runId, state, totalTests, passedTests, failedTests, url }`

### Query: Test History

#### `get-test-runs`

List test runs, optionally filtered.

**Parameters:**
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `project` | string | yes | Project name |
| `state` | string | no | `InProgress`, `Completed`, `Aborted` |
| `maxRuns` | number | no | Limit (default 25) |
| `fromDate` | string | no | Filter runs after this date |

**Returns:** Array of `{ runId, name, state, totalTests, passedTests, failedTests, completedDate, url }`

#### `get-test-run-results`

Get results for a specific run.

**Parameters:**
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `project` | string | yes | Project name |
| `runId` | number | yes | Test run ID |
| `outcome` | string | no | Filter by outcome (`Passed`, `Failed`, etc.) |

**Returns:** Array of `{ resultId, title, outcome, comment, testCaseId, duration }`

#### `get-test-case-history`

Get all test runs that reference a specific Test Case work item. This is the key missing piece — being able to look at a test case and see when it was last run and what the result was.

**Parameters:**
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `project` | string | yes | Project name |
| `testCaseId` | number | yes | Test Case work item ID |

**Returns:** Array of `{ runId, runName, outcome, completedDate, url }` sorted by date descending.

**Implementation note:** The ADO API doesn't provide a direct "get runs by test case" endpoint. This tool would need to query test results filtered by `testCase.id` and group by run. The query endpoint is: `GET _apis/test/results?query=TestCaseId eq {id}` or iterate recent runs.

### Linking: Test Case ↔ Story ↔ Run

#### `link-test-case`

Create proper ADO relationships between test artifacts.

**Parameters:**
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `project` | string | yes | Project name |
| `testCaseId` | number | yes | Test Case work item ID |
| `storyId` | number | no | User Story to link via "Tests" / "Tested By" |
| `runId` | number | no | Test Run to link via hyperlink (with summary comment) |
| `runSummary` | string | no | Comment for the hyperlink (e.g., "8/8 Passed") |

**Notes:**
- Story link uses `Microsoft.VSTS.Common.TestedBy-Reverse` (test case → story)
- Run link uses `Hyperlink` with descriptive comment (ADO doesn't support artifact links to test runs)
- Idempotent — skips if link already exists

---

## API Reference

All endpoints are under `https://dev.azure.com/{org}/{project}/_apis/test/`.

| Operation | Method | Endpoint | API Version |
|-----------|--------|----------|-------------|
| Create run | POST | `runs` | 7.0 |
| Update run (complete) | PATCH | `runs/{runId}` | 7.0 |
| Get run | GET | `runs/{runId}` | 7.0 |
| List runs | GET | `runs` | 7.0 |
| Add results | POST | `runs/{runId}/results` | 7.0 |
| Get results | GET | `runs/{runId}/results` | 7.0 |
| Update results | PATCH | `runs/{runId}/results` | 7.0 |

### Key Gotchas

1. **`isAutomated: true` is required** for runs without a Test Plan. Without it, the API demands a `plan.Id`.
2. **Test Plans API (`_apis/testplan/`) requires Azure Test Plans license.** The basic `_apis/test/` endpoints work on Basic access.
3. **No artifact link from work items to test runs.** `vstfs:///TestManagement/TcmTestRun/{id}` is not a valid artifact URI. Use hyperlinks as the workaround.
4. **`testCase.id` on results doesn't create a visible backlink** on the Test Case work item. The association only works within the Test Plans UI. The MCP tool should add a hyperlink explicitly.
5. **Test Case work items use `Microsoft.VSTS.TCM.Steps`** for structured test steps (XML format with `<steps>` / `<step>` elements containing `<parameterizedString>` for action and expected result).
6. **Test Case states** follow their own workflow (Design → Ready → Closed), not the standard Task/Story states.

---

## Priority

**High.** This enables a complete agent-driven testing workflow:
1. Agent implements a feature
2. Agent creates a Test Case with structured steps
3. Agent executes tests via MCP (Dataverse, SQL, REST)
4. Agent creates a Test Run with per-step results
5. Agent links everything together
6. Human reviews the test case, clicks through to the run, sees results

Without these tools, steps 3-5 require raw REST API calls that agents can't do reliably without dropping to `curl`. The current workaround (posting results as comments) loses all queryability and reporting.
