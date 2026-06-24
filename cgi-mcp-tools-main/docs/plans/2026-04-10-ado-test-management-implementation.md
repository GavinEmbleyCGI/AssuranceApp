# ADO Test Management Tools — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add 7 MCP tools + CLI commands for ADO Test Management (runs, results, history, linking) to the `@mcp-consultant-tools/azure-devops` package.

**Architecture:** New `test-service.ts` service class calling ADO's `_apis/test/` REST API. New `test-tools.ts` for MCP tool registrations. New `test-commands.ts` for CLI. The service takes `AzureDevOpsClient` (for test API calls) and `WorkItemService` (for linking/hyperlinks). All runs set `isAutomated: true` to bypass Test Plan license requirements.

**Tech Stack:** TypeScript, Zod, Commander.js, ADO REST API v7.0 (`_apis/test/`)

**Spec:** `docs/plans/2026-04-10-ado-test-management-tools.md`

---

## File Structure

| File | Responsibility |
|------|---------------|
| **Create:** `services/test-service.ts` | Test run lifecycle (create, complete), results (add, query), test case history, linking (hyperlinks + TestedBy relations) |
| **Create:** `tools/test-tools.ts` | 7 MCP tool registrations calling TestService methods |
| **Create:** `cli/commands/test-commands.ts` | CLI commands mirroring each MCP tool |
| **Modify:** `types.ts` | Add `readonly test: TestService` to ServiceContext |
| **Modify:** `services/index.ts` | Export TestService |
| **Modify:** `context-factory.ts` | Add lazy `test` getter (needs both client + workItem) |
| **Modify:** `tools/index.ts` | Import + register test tools, update tool count |
| **Modify:** `cli/commands/index.ts` | Import + register test commands |
| **Modify:** `tool-examples.ts` | Add TEST_OUTCOME_EXAMPLES, TEST_RUN_NAME_EXAMPLES |

**Not modified:** `index.ts` — it delegates to `context-factory.ts` and `tools/index.ts`, no changes needed.

---

## Task 1: Add tool examples

**Files:**
- Modify: `packages/azure-devops/src/tool-examples.ts`

- [ ] **Step 1: Add test management examples**

Add at the end of `tool-examples.ts`:

```typescript
// ========================================
// Test Management Examples
// ========================================

export const TEST_OUTCOME_EXAMPLES = [
  { label: "Passed", value: "Passed" },
  { label: "Failed", value: "Failed" },
  { label: "Not executed", value: "NotExecuted" },
  { label: "Blocked", value: "Blocked" },
  { label: "Not applicable", value: "NotApplicable" },
];

export const TEST_RUN_NAME_EXAMPLES = [
  { label: "Plugin test", value: "Plugin Test — #1928 — 2026-04-10" },
  { label: "API regression", value: "API Regression — Release 30.0" },
  { label: "Integration test", value: "Integration Test — Contact Form Rules" },
];

export const TEST_RUN_STATE_EXAMPLES = [
  { label: "In progress", value: "InProgress" },
  { label: "Completed", value: "Completed" },
  { label: "Aborted", value: "Aborted" },
];

export const AUTOMATED_TEST_NAME_EXAMPLES = [
  { label: "Plugin test", value: "Plugins.ContactPlugin.PreCreate.ValidateRequiredFields" },
  { label: "API test", value: "API.Users.GetById.Returns200WithValidId" },
];
```

- [ ] **Step 2: Commit**

```bash
git add packages/azure-devops/src/tool-examples.ts
git commit -m "feat(azure-devops): add test management tool examples"
```

---

## Task 2: Create TestService

**Files:**
- Create: `packages/azure-devops/src/services/test-service.ts`
- Modify: `packages/azure-devops/src/services/index.ts`

- [ ] **Step 1: Create the service file**

Create `packages/azure-devops/src/services/test-service.ts`:

```typescript
/**
 * Test Service - ADO Test Management API
 *
 * Uses _apis/test/ (not _apis/testplan/) to avoid Azure Test Plans license requirement.
 * All runs are created with isAutomated: true to bypass the Test Plan requirement.
 */

import type { AzureDevOpsClient } from '../azure-devops-client.js';
import type { WorkItemService } from './work-item-service.js';

export class TestService {
  constructor(
    private readonly client: AzureDevOpsClient,
    private readonly workItem: WorkItemService,
  ) {}

  /**
   * Create a test run. Always sets isAutomated: true (no Test Plan needed).
   * Optionally links test cases to the run via hyperlinks.
   */
  async createTestRun(
    project: string,
    name: string,
    options?: {
      comment?: string;
      testCaseIds?: number[];
      buildId?: number;
    }
  ): Promise<{ runId: number; name: string; url: string; webAccessUrl: string }> {
    this.client.validateProject(project);

    const body: any = {
      name,
      isAutomated: true,
    };
    if (options?.comment) body.comment = options.comment;
    if (options?.buildId) body.build = { id: options.buildId };

    const response = await this.client.post<any>(
      `${project}/_apis/test/runs?api-version=7.0`,
      body
    );

    const runId = response.id;
    const webAccessUrl = response.webAccessUrl ||
      `https://dev.azure.com/${this.client.organization}/${encodeURIComponent(project)}/_testManagement/runs?runId=${runId}&_a=runCharts`;

    // Link test cases to run via hyperlinks (workaround for missing artifact link support)
    if (options?.testCaseIds && options.testCaseIds.length > 0) {
      const runUrl = webAccessUrl;
      const dateStr = new Date().toISOString().split('T')[0];
      for (const testCaseId of options.testCaseIds) {
        try {
          await this.workItem.updateWorkItem(project, testCaseId, [
            {
              op: 'add',
              path: '/relations/-',
              value: {
                rel: 'Hyperlink',
                url: runUrl,
                attributes: { comment: `Test Run #${runId} — ${name} (${dateStr})` },
              },
            },
          ]);
        } catch (err: any) {
          // Non-fatal: log but don't fail the run creation
          console.error(`Warning: failed to link test case #${testCaseId} to run #${runId}: ${err.message}`);
        }
      }
    }

    return {
      runId,
      name: response.name,
      url: response.url,
      webAccessUrl,
    };
  }

  /**
   * Add test results to an existing run.
   */
  async addTestResults(
    project: string,
    runId: number,
    results: Array<{
      title: string;
      outcome: string;
      comment?: string;
      testCaseId?: number;
      automatedTestName?: string;
    }>
  ): Promise<{ count: number; results: Array<{ id: number; title: string; outcome: string }> }> {
    this.client.validateProject(project);

    const body = results.map(r => {
      const result: any = {
        testCaseTitle: r.title,
        outcome: r.outcome,
        automatedTestName: r.automatedTestName || r.title,
        automatedTestStorage: 'mcp-test',
      };
      if (r.comment) result.comment = r.comment;
      if (r.testCaseId) result.testCase = { id: r.testCaseId };
      return result;
    });

    const response = await this.client.post<any>(
      `${project}/_apis/test/runs/${runId}/results?api-version=7.0`,
      body
    );

    const resultItems = Array.isArray(response) ? response :
      (response.value || response.results || [response]);

    return {
      count: resultItems.length,
      results: resultItems.map((r: any) => ({
        id: r.id,
        title: r.testCaseTitle || r.title,
        outcome: r.outcome,
      })),
    };
  }

  /**
   * Mark a test run as completed.
   */
  async completeTestRun(
    project: string,
    runId: number,
    comment?: string
  ): Promise<{ runId: number; state: string; totalTests: number; passedTests: number; failedTests: number; url: string }> {
    this.client.validateProject(project);

    const body: any = { state: 'Completed' };
    if (comment) body.comment = comment;

    const response = await this.client.patch<any>(
      `${project}/_apis/test/runs/${runId}?api-version=7.0`,
      body
    );

    return {
      runId: response.id,
      state: response.state,
      totalTests: response.totalTests ?? 0,
      passedTests: response.passedTests ?? 0,
      failedTests: response.unanalyzedTests ?? response.failedTests ?? 0,
      url: response.webAccessUrl || response.url,
    };
  }

  /**
   * List test runs, optionally filtered by state and date.
   */
  async getTestRuns(
    project: string,
    options?: {
      state?: string;
      maxRuns?: number;
      fromDate?: string;
    }
  ): Promise<Array<{ runId: number; name: string; state: string; totalTests: number; passedTests: number; failedTests: number; completedDate: string; url: string }>> {
    this.client.validateProject(project);

    const params: string[] = ['api-version=7.0'];
    const maxRuns = options?.maxRuns ?? 25;
    params.push(`$top=${maxRuns}`);
    if (options?.state) params.push(`state=${options.state}`);
    if (options?.fromDate) params.push(`minLastUpdatedDate=${options.fromDate}`);

    const response = await this.client.get<any>(
      `${project}/_apis/test/runs?${params.join('&')}`
    );

    return (response.value || []).map((r: any) => ({
      runId: r.id,
      name: r.name,
      state: r.state,
      totalTests: r.totalTests ?? 0,
      passedTests: r.passedTests ?? 0,
      failedTests: r.unanalyzedTests ?? 0,
      completedDate: r.completedDate || '',
      url: r.webAccessUrl || r.url,
    }));
  }

  /**
   * Get results for a specific test run.
   */
  async getTestRunResults(
    project: string,
    runId: number,
    outcome?: string
  ): Promise<Array<{ resultId: number; title: string; outcome: string; comment: string; testCaseId: number | null; duration: number }>> {
    this.client.validateProject(project);

    let endpoint = `${project}/_apis/test/runs/${runId}/results?api-version=7.0`;
    if (outcome) endpoint += `&outcomes=${outcome}`;

    const response = await this.client.get<any>(endpoint);

    return (response.value || []).map((r: any) => ({
      resultId: r.id,
      title: r.testCaseTitle || r.automatedTestName || '',
      outcome: r.outcome,
      comment: r.comment || '',
      testCaseId: r.testCase?.id || null,
      duration: r.durationInMs ?? 0,
    }));
  }

  /**
   * Get test run history for a specific test case.
   * Queries recent runs and filters results by testCase.id.
   */
  async getTestCaseHistory(
    project: string,
    testCaseId: number
  ): Promise<Array<{ runId: number; runName: string; outcome: string; completedDate: string; url: string }>> {
    this.client.validateProject(project);

    // Get recent completed runs (last 100)
    const runsResponse = await this.client.get<any>(
      `${project}/_apis/test/runs?api-version=7.0&state=Completed&$top=100`
    );

    const runs = runsResponse.value || [];
    const history: Array<{ runId: number; runName: string; outcome: string; completedDate: string; url: string }> = [];

    // Check each run for results referencing this test case
    for (const run of runs) {
      try {
        const resultsResponse = await this.client.get<any>(
          `${project}/_apis/test/runs/${run.id}/results?api-version=7.0`
        );
        const results = resultsResponse.value || [];
        const match = results.find((r: any) => r.testCase?.id === testCaseId);
        if (match) {
          history.push({
            runId: run.id,
            runName: run.name,
            outcome: match.outcome,
            completedDate: run.completedDate || '',
            url: run.webAccessUrl || run.url,
          });
        }
      } catch {
        // Skip runs we can't read results for
      }
    }

    // Sort by completedDate descending
    history.sort((a, b) => (b.completedDate || '').localeCompare(a.completedDate || ''));
    return history;
  }

  /**
   * Link a test case to a user story (TestedBy) and/or a test run (Hyperlink).
   * Idempotent — checks existing relations before adding.
   */
  async linkTestCase(
    project: string,
    testCaseId: number,
    options: {
      storyId?: number;
      runId?: number;
      runSummary?: string;
    }
  ): Promise<{ linked: string[] }> {
    this.client.validateProject(project);

    const linked: string[] = [];

    // Get existing relations to check for duplicates
    const workItemResponse = await this.client.get<any>(
      `${project}/_apis/wit/workitems/${testCaseId}?$expand=relations&api-version=${this.client.apiVersion}`
    );
    const existingRelations = workItemResponse.relations || [];

    // Link to story via TestedBy-Reverse (test case → story)
    if (options.storyId) {
      const storyUrl = `${this.client.baseUrl}/${encodeURIComponent(project)}/_apis/wit/workItems/${options.storyId}`;
      const alreadyLinked = existingRelations.some(
        (r: any) => r.rel === 'Microsoft.VSTS.Common.TestedBy-Reverse' && r.url?.includes(`/${options.storyId}`)
      );
      if (!alreadyLinked) {
        await this.workItem.updateWorkItem(project, testCaseId, [
          {
            op: 'add',
            path: '/relations/-',
            value: {
              rel: 'Microsoft.VSTS.Common.TestedBy-Reverse',
              url: storyUrl,
            },
          },
        ]);
        linked.push(`TestedBy → Story #${options.storyId}`);
      } else {
        linked.push(`TestedBy → Story #${options.storyId} (already exists)`);
      }
    }

    // Link to run via Hyperlink (no artifact link support for test runs)
    if (options.runId) {
      const runUrl = `https://dev.azure.com/${this.client.organization}/${encodeURIComponent(project)}/_testManagement/runs?runId=${options.runId}&_a=runCharts`;
      const alreadyLinked = existingRelations.some(
        (r: any) => r.rel === 'Hyperlink' && r.url === runUrl
      );
      if (!alreadyLinked) {
        const comment = options.runSummary
          ? `Test Run #${options.runId} — ${options.runSummary}`
          : `Test Run #${options.runId}`;
        await this.workItem.updateWorkItem(project, testCaseId, [
          {
            op: 'add',
            path: '/relations/-',
            value: {
              rel: 'Hyperlink',
              url: runUrl,
              attributes: { comment },
            },
          },
        ]);
        linked.push(`Hyperlink → Run #${options.runId}`);
      } else {
        linked.push(`Hyperlink → Run #${options.runId} (already exists)`);
      }
    }

    return { linked };
  }
}
```

- [ ] **Step 2: Export from services barrel**

Add to `packages/azure-devops/src/services/index.ts`:

```typescript
export { TestService } from './test-service.js';
```

- [ ] **Step 3: Build to verify compilation**

Run: `npm run build --workspace=packages/azure-devops`
Expected: Clean compilation (service is created but not wired yet — that's fine, it's just a standalone class at this point)

- [ ] **Step 4: Commit**

```bash
git add packages/azure-devops/src/services/test-service.ts packages/azure-devops/src/services/index.ts
git commit -m "feat(azure-devops): add TestService for ADO test management API"
```

---

## Task 3: Wire TestService into ServiceContext

**Files:**
- Modify: `packages/azure-devops/src/types.ts:15-25`
- Modify: `packages/azure-devops/src/context-factory.ts:10-83`

- [ ] **Step 1: Add to ServiceContext interface**

In `types.ts`, add `readonly test: TestService;` to the interface and import TestService:

```typescript
import type { TestService } from './services/test-service.js';
```

Add to interface (after `checklist`):
```typescript
  readonly test: TestService;
```

- [ ] **Step 2: Add lazy getter to context-factory.ts**

In `context-factory.ts`:

Add `TestService` to the imports (line 18, alongside ChecklistService):
```typescript
import {
  WikiService,
  WorkItemService,
  PullRequestService,
  BuildService,
  VariableGroupService,
  SyncService,
  ConfigurationService,
  ChecklistService,
  TestService,
} from './services/index.js';
```

Add null declaration (after line 71):
```typescript
  let test: TestService | null = null;
```

Add lazy getter in the return block (after the checklist getter):
```typescript
    get test() { return test ??= new TestService(getClient(), workItem ??= new WorkItemService(getClient())); },
```

Note: TestService needs both client and WorkItemService — same pattern as ChecklistService.

- [ ] **Step 3: Build to verify**

Run: `npm run build --workspace=packages/azure-devops`
Expected: Clean compilation

- [ ] **Step 4: Commit**

```bash
git add packages/azure-devops/src/types.ts packages/azure-devops/src/context-factory.ts
git commit -m "feat(azure-devops): wire TestService into ServiceContext"
```

---

## Task 4: Create MCP tools

**Files:**
- Create: `packages/azure-devops/src/tools/test-tools.ts`
- Modify: `packages/azure-devops/src/tools/index.ts`

- [ ] **Step 1: Create test-tools.ts**

Create `packages/azure-devops/src/tools/test-tools.ts`:

```typescript
/**
 * Test Management Tools - 7 tools for test runs, results, and linking
 *
 * Tools: create-test-run, add-test-results, complete-test-run,
 *        get-test-runs, get-test-run-results, get-test-case-history,
 *        link-test-case
 *
 * Uses _apis/test/ (Basic license), not _apis/testplan/ (requires Test Plans license).
 * All runs set isAutomated: true to bypass the Test Plan requirement.
 */
import { z } from 'zod';
import type { ServiceContext } from '../types.js';
import {
  descWithExamples,
  TEST_OUTCOME_EXAMPLES,
  TEST_RUN_NAME_EXAMPLES,
  TEST_RUN_STATE_EXAMPLES,
  AUTOMATED_TEST_NAME_EXAMPLES,
} from '../tool-examples.js';

export function registerTestTools(server: any, ctx: ServiceContext): void {

  // ── Core: Test Run Lifecycle ─────────────────────────────────────

  server.tool(
    "create-test-run",
    "Create an automated test run in Azure DevOps. Sets isAutomated=true automatically (no Test Plan license needed). " +
    "Optionally links test case work items to the run via hyperlinks (ADO has no native artifact link for test runs).",
    {
      project: z.string().describe("Project name"),
      name: z.string().describe(
        descWithExamples("Run name — include story ID and date for traceability", TEST_RUN_NAME_EXAMPLES)
      ),
      comment: z.string().optional().describe("Run description/context"),
      testCaseIds: z.array(z.number()).optional().describe(
        "Test Case work item IDs to link to this run (adds hyperlink from each test case to the run URL)"
      ),
      buildId: z.number().optional().describe("Build ID if run is tied to a pipeline"),
    },
    async ({ project, name, comment, testCaseIds, buildId }: any) => {
      try {
        const result = await ctx.test.createTestRun(project, name, { comment, testCaseIds, buildId });
        return {
          content: [{
            type: "text",
            text: `Created test run #${result.runId}: "${result.name}"\n` +
                  `URL: ${result.webAccessUrl}\n` +
                  (testCaseIds?.length ? `Linked ${testCaseIds.length} test case(s) via hyperlink\n` : '') +
                  `\nNext: Use add-test-results to record outcomes, then complete-test-run to finish.`,
          }],
        };
      } catch (error: any) {
        return { content: [{ type: "text", text: `Failed to create test run: ${error.message}` }], isError: true };
      }
    }
  );

  server.tool(
    "add-test-results",
    "Add test results to an existing test run. Each result represents one test step or test case with pass/fail outcome.",
    {
      project: z.string().describe("Project name"),
      runId: z.number().describe("Test run ID (from create-test-run)"),
      results: z.array(z.object({
        title: z.string().describe("Test step/case title"),
        outcome: z.string().describe(
          descWithExamples("Test outcome", TEST_OUTCOME_EXAMPLES)
        ),
        comment: z.string().optional().describe("What happened — actual values, error messages, assertions"),
        testCaseId: z.number().optional().describe("Link to Test Case work item ID"),
        automatedTestName: z.string().optional().describe(
          descWithExamples("Dot-notation test name for filtering/grouping", AUTOMATED_TEST_NAME_EXAMPLES)
        ),
      })).describe("Array of test results to add"),
    },
    async ({ project, runId, results }: any) => {
      try {
        const result = await ctx.test.addTestResults(project, runId, results);
        const passed = results.filter((r: any) => r.outcome === 'Passed').length;
        const failed = results.filter((r: any) => r.outcome === 'Failed').length;
        return {
          content: [{
            type: "text",
            text: `Added ${result.count} result(s) to run #${runId}\n` +
                  `Passed: ${passed}, Failed: ${failed}, Other: ${result.count - passed - failed}\n` +
                  `\nResults:\n${result.results.map((r: any) => `  ${r.outcome === 'Passed' ? 'PASS' : r.outcome === 'Failed' ? 'FAIL' : r.outcome} — ${r.title}`).join('\n')}`,
          }],
        };
      } catch (error: any) {
        return { content: [{ type: "text", text: `Failed to add test results: ${error.message}` }], isError: true };
      }
    }
  );

  server.tool(
    "complete-test-run",
    "Mark a test run as completed. Returns summary with pass/fail counts.",
    {
      project: z.string().describe("Project name"),
      runId: z.number().describe("Test run ID"),
      comment: z.string().optional().describe("Completion summary"),
    },
    async ({ project, runId, comment }: any) => {
      try {
        const result = await ctx.test.completeTestRun(project, runId, comment);
        return {
          content: [{
            type: "text",
            text: `Test run #${result.runId} completed\n` +
                  `State: ${result.state}\n` +
                  `Total: ${result.totalTests}, Passed: ${result.passedTests}, Failed: ${result.failedTests}\n` +
                  `URL: ${result.url}`,
          }],
        };
      } catch (error: any) {
        return { content: [{ type: "text", text: `Failed to complete test run: ${error.message}` }], isError: true };
      }
    }
  );

  // ── Query: Test History ──────────────────────────────────────────

  server.tool(
    "get-test-runs",
    "List test runs in a project, optionally filtered by state and date.",
    {
      project: z.string().describe("Project name"),
      state: z.string().optional().describe(
        descWithExamples("Filter by run state", TEST_RUN_STATE_EXAMPLES)
      ),
      maxRuns: z.number().optional().describe("Maximum runs to return (default: 25)"),
      fromDate: z.string().optional().describe("Filter runs updated after this date (ISO format, e.g., '2026-04-01')"),
    },
    async ({ project, state, maxRuns, fromDate }: any) => {
      try {
        const runs = await ctx.test.getTestRuns(project, { state, maxRuns, fromDate });
        if (runs.length === 0) {
          return { content: [{ type: "text", text: `No test runs found in ${project}${state ? ` with state ${state}` : ''}` }] };
        }
        const lines = runs.map(r =>
          `#${r.runId} — ${r.name} [${r.state}] (${r.passedTests}/${r.totalTests} passed)${r.completedDate ? ` — ${r.completedDate.split('T')[0]}` : ''}`
        );
        return {
          content: [{
            type: "text",
            text: `Test runs in ${project} (${runs.length}):\n\n${lines.join('\n')}`,
          }],
        };
      } catch (error: any) {
        return { content: [{ type: "text", text: `Failed to get test runs: ${error.message}` }], isError: true };
      }
    }
  );

  server.tool(
    "get-test-run-results",
    "Get detailed results for a specific test run.",
    {
      project: z.string().describe("Project name"),
      runId: z.number().describe("Test run ID"),
      outcome: z.string().optional().describe(
        descWithExamples("Filter by outcome", TEST_OUTCOME_EXAMPLES)
      ),
    },
    async ({ project, runId, outcome }: any) => {
      try {
        const results = await ctx.test.getTestRunResults(project, runId, outcome);
        if (results.length === 0) {
          return { content: [{ type: "text", text: `No results found for run #${runId}${outcome ? ` with outcome ${outcome}` : ''}` }] };
        }
        const lines = results.map(r =>
          `${r.outcome === 'Passed' ? 'PASS' : r.outcome === 'Failed' ? 'FAIL' : r.outcome} — ${r.title}${r.comment ? ` (${r.comment})` : ''}${r.testCaseId ? ` [TC#${r.testCaseId}]` : ''}`
        );
        return {
          content: [{
            type: "text",
            text: `Results for run #${runId} (${results.length}):\n\n${lines.join('\n')}`,
          }],
        };
      } catch (error: any) {
        return { content: [{ type: "text", text: `Failed to get test run results: ${error.message}` }], isError: true };
      }
    }
  );

  server.tool(
    "get-test-case-history",
    "Get test run history for a specific Test Case work item. Shows when it was last run and what the outcome was. " +
    "Searches recent completed runs for results referencing this test case.",
    {
      project: z.string().describe("Project name"),
      testCaseId: z.number().describe("Test Case work item ID"),
    },
    async ({ project, testCaseId }: any) => {
      try {
        const history = await ctx.test.getTestCaseHistory(project, testCaseId);
        if (history.length === 0) {
          return { content: [{ type: "text", text: `No test run history found for Test Case #${testCaseId}` }] };
        }
        const lines = history.map(h =>
          `${h.outcome === 'Passed' ? 'PASS' : h.outcome === 'Failed' ? 'FAIL' : h.outcome} — Run #${h.runId} "${h.runName}" (${h.completedDate.split('T')[0]})`
        );
        return {
          content: [{
            type: "text",
            text: `Test history for Test Case #${testCaseId} (${history.length} runs):\n\n${lines.join('\n')}`,
          }],
        };
      } catch (error: any) {
        return { content: [{ type: "text", text: `Failed to get test case history: ${error.message}` }], isError: true };
      }
    }
  );

  // ── Linking: Test Case ↔ Story ↔ Run ──────────────────────────

  server.tool(
    "link-test-case",
    "Link a test case to a user story (TestedBy relation) and/or a test run (Hyperlink). " +
    "Idempotent — skips if link already exists. " +
    "Story link uses Microsoft.VSTS.Common.TestedBy. Run link uses Hyperlink (ADO has no artifact link for test runs).",
    {
      project: z.string().describe("Project name"),
      testCaseId: z.number().describe("Test Case work item ID"),
      storyId: z.number().optional().describe("User Story ID to link via Tests/Tested By relation"),
      runId: z.number().optional().describe("Test Run ID to link via hyperlink"),
      runSummary: z.string().optional().describe("Comment for the run hyperlink (e.g., '8/8 Passed')"),
    },
    async ({ project, testCaseId, storyId, runId, runSummary }: any) => {
      try {
        if (!storyId && !runId) {
          return { content: [{ type: "text", text: "Provide at least one of storyId or runId to link" }], isError: true };
        }
        const result = await ctx.test.linkTestCase(project, testCaseId, { storyId, runId, runSummary });
        return {
          content: [{
            type: "text",
            text: `Test Case #${testCaseId} linking:\n${result.linked.map(l => `  ${l}`).join('\n')}`,
          }],
        };
      } catch (error: any) {
        return { content: [{ type: "text", text: `Failed to link test case: ${error.message}` }], isError: true };
      }
    }
  );

}
```

- [ ] **Step 2: Register in tools barrel**

In `packages/azure-devops/src/tools/index.ts`:

Add import:
```typescript
import { registerTestTools } from './test-tools.js';
```

Add registration call (after `registerVisualizeTools`):
```typescript
  registerTestTools(server, ctx);
```

Update tool count comment and calculation:
```typescript
  // 1 config + 11 wiki + 10 work-item + 6 PR-read + 3 build + 2 variable-group + 8 sync + 8 checklist + 2 visualize + 7 test = 58
  const baseToolsCount = 58;
```

Add barrel export:
```typescript
export { registerTestTools } from './test-tools.js';
```

- [ ] **Step 3: Build to verify**

Run: `npm run build --workspace=packages/azure-devops`
Expected: Clean compilation

- [ ] **Step 4: Commit**

```bash
git add packages/azure-devops/src/tools/test-tools.ts packages/azure-devops/src/tools/index.ts
git commit -m "feat(azure-devops): add 7 test management MCP tools"
```

---

## Task 5: Create CLI commands

**Files:**
- Create: `packages/azure-devops/src/cli/commands/test-commands.ts`
- Modify: `packages/azure-devops/src/cli/commands/index.ts`

- [ ] **Step 1: Create test-commands.ts**

Create `packages/azure-devops/src/cli/commands/test-commands.ts`:

```typescript
/**
 * Test Management CLI Commands - 7 commands for test runs, results, and linking
 */

import type { Command } from 'commander';
import { getGlobalFlags, handleCliError } from '@mcp-consultant-tools/core';
import type { ServiceContext } from '../../types.js';
import { outputResult } from '../output.js';

export function registerTestCommands(program: Command, ctx: ServiceContext): void {
  const test = program.command('test').description('Test management operations');

  test
    .command('create-run')
    .description('Create a test run (automated, no Test Plan needed)')
    .argument('<project>', 'Project name')
    .argument('<name>', 'Run name')
    .option('-c, --comment <text>', 'Run description')
    .option('--test-case-ids <ids>', 'Comma-separated Test Case work item IDs to link', (v: string) => v.split(',').map(Number))
    .option('--build-id <id>', 'Build ID', parseInt)
    .action(async (project: string, name: string, opts: any) => {
      try {
        const result = await ctx.test.createTestRun(project, name, {
          comment: opts.comment,
          testCaseIds: opts.testCaseIds,
          buildId: opts.buildId,
        });
        outputResult(
          { fileName: `test-run-${result.runId}`, data: result, summary: `Created test run #${result.runId}: ${result.name}\nURL: ${result.webAccessUrl}` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'create test run'); }
    });

  test
    .command('add-results')
    .description('Add test results to an existing run')
    .argument('<project>', 'Project name')
    .argument('<runId>', 'Test run ID')
    .argument('<results>', 'JSON array of results: [{"title":"...","outcome":"Passed|Failed","comment":"..."}]')
    .action(async (project: string, runId: string, resultsJson: string) => {
      try {
        const results = JSON.parse(resultsJson);
        const result = await ctx.test.addTestResults(project, parseInt(runId), results);
        outputResult(
          { fileName: `test-results-run-${runId}`, data: result, summary: `Added ${result.count} result(s) to run #${runId}` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'add test results'); }
    });

  test
    .command('complete-run')
    .description('Mark a test run as completed')
    .argument('<project>', 'Project name')
    .argument('<runId>', 'Test run ID')
    .option('-c, --comment <text>', 'Completion summary')
    .action(async (project: string, runId: string, opts: any) => {
      try {
        const result = await ctx.test.completeTestRun(project, parseInt(runId), opts.comment);
        outputResult(
          { fileName: `test-run-${runId}-complete`, data: result, summary: `Run #${result.runId}: ${result.state} — ${result.passedTests}/${result.totalTests} passed` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'complete test run'); }
    });

  test
    .command('list-runs')
    .description('List test runs')
    .argument('<project>', 'Project name')
    .option('-s, --state <state>', 'Filter by state: InProgress, Completed, Aborted')
    .option('-n, --max-runs <n>', 'Max runs to return', '25')
    .option('--from-date <date>', 'Filter runs after this date (ISO format)')
    .action(async (project: string, opts: any) => {
      try {
        const runs = await ctx.test.getTestRuns(project, {
          state: opts.state,
          maxRuns: parseInt(opts.maxRuns),
          fromDate: opts.fromDate,
        });
        outputResult(
          { fileName: `test-runs-${project}`, data: runs, summary: `Found ${runs.length} test run(s)` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'list test runs'); }
    });

  test
    .command('run-results')
    .description('Get results for a specific test run')
    .argument('<project>', 'Project name')
    .argument('<runId>', 'Test run ID')
    .option('-o, --outcome <outcome>', 'Filter by outcome: Passed, Failed, NotExecuted, Blocked')
    .action(async (project: string, runId: string, opts: any) => {
      try {
        const results = await ctx.test.getTestRunResults(project, parseInt(runId), opts.outcome);
        outputResult(
          { fileName: `test-run-${runId}-results`, data: results, summary: `Found ${results.length} result(s) for run #${runId}` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'get test run results'); }
    });

  test
    .command('case-history')
    .description('Get test run history for a Test Case work item')
    .argument('<project>', 'Project name')
    .argument('<testCaseId>', 'Test Case work item ID')
    .action(async (project: string, testCaseId: string) => {
      try {
        const history = await ctx.test.getTestCaseHistory(project, parseInt(testCaseId));
        outputResult(
          { fileName: `test-case-${testCaseId}-history`, data: history, summary: `Found ${history.length} run(s) for Test Case #${testCaseId}` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'get test case history'); }
    });

  test
    .command('link-case')
    .description('Link a test case to a story (TestedBy) and/or test run (Hyperlink)')
    .argument('<project>', 'Project name')
    .argument('<testCaseId>', 'Test Case work item ID')
    .option('-s, --story-id <id>', 'User Story ID to link', parseInt)
    .option('-r, --run-id <id>', 'Test Run ID to link', parseInt)
    .option('--run-summary <text>', 'Comment for the run hyperlink')
    .action(async (project: string, testCaseId: string, opts: any) => {
      try {
        const result = await ctx.test.linkTestCase(project, parseInt(testCaseId), {
          storyId: opts.storyId,
          runId: opts.runId,
          runSummary: opts.runSummary,
        });
        outputResult(
          { fileName: `test-case-${testCaseId}-link`, data: result, summary: `Linked: ${result.linked.join(', ')}` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'link test case'); }
    });
}
```

- [ ] **Step 2: Register in CLI commands barrel**

In `packages/azure-devops/src/cli/commands/index.ts`:

Add import:
```typescript
import { registerTestCommands } from './test-commands.js';
```

Add registration (after `registerChecklistCommands`):
```typescript
  registerTestCommands(program, ctx);
```

Add barrel export:
```typescript
export { registerTestCommands } from './test-commands.js';
```

- [ ] **Step 3: Build and verify CLI help**

Run:
```bash
npm run build --workspace=packages/azure-devops
node packages/azure-devops/build/cli.js test --help
```
Expected: Shows test subcommands (create-run, add-results, complete-run, list-runs, run-results, case-history, link-case)

- [ ] **Step 4: Commit**

```bash
git add packages/azure-devops/src/cli/commands/test-commands.ts packages/azure-devops/src/cli/commands/index.ts
git commit -m "feat(azure-devops): add test management CLI commands"
```

---

## Task 6: Update documentation

**Files:**
- Modify: `packages/azure-devops/CLAUDE.md`
- Modify: `docs/technical/AZURE_DEVOPS_TECHNICAL.md` (if it exists and has tool reference sections)

- [ ] **Step 1: Update package CLAUDE.md**

In `packages/azure-devops/CLAUDE.md`, update the tool count in the Overview section:
```
- **Tools:** 56 tools (63 with PR write enabled), 4 prompts
```

Add a new section after "Checklist Tools" and before "Reference":

```markdown
## Test Management Tools (v30+)

Tools for creating and managing automated test runs via the ADO Test Management API (`_apis/test/`). Uses the Basic license endpoint — does NOT require the Azure Test Plans extension.

**Key design decisions:**
- All runs set `isAutomated: true` to bypass the Test Plan requirement
- Test case ↔ run links use Hyperlinks (ADO doesn't support artifact links to test runs)
- Test case ↔ story links use `Microsoft.VSTS.Common.TestedBy` relation type

**Tools:**
- `create-test-run` - Create automated test run (no Test Plan needed)
- `add-test-results` - Add per-step/per-case results with outcomes
- `complete-test-run` - Mark run as completed, get summary
- `get-test-runs` - List runs with state/date filters
- `get-test-run-results` - Get detailed results for a run
- `get-test-case-history` - Run history for a Test Case work item
- `link-test-case` - Link test case to story (TestedBy) and/or run (Hyperlink)

**Workflow:**
```bash
# 1. Create a test run
create-test-run(project="MyProject", name="Plugin Test — #1928 — 2026-04-10")

# 2. Add results
add-test-results(project="MyProject", runId=175, results=[
  { title: "Validate required fields", outcome: "Passed", comment: "All 4 fields validated" },
  { title: "Check duplicate detection", outcome: "Failed", comment: "Expected error not thrown" }
])

# 3. Complete the run
complete-test-run(project="MyProject", runId=175, comment="7/8 passed, 1 duplicate detection failure")

# 4. Link test case to story and run
link-test-case(project="MyProject", testCaseId=1930, storyId=1928, runId=175, runSummary="7/8 Passed")
\```

**Key gotchas:**
- `isAutomated: true` is set automatically — no Test Plan needed
- `_apis/testplan/` endpoints require Azure Test Plans license (extra cost) — these tools avoid them
- Test run ↔ work item links are Hyperlinks, not artifact links (ADO limitation)
- `testCase.id` on results doesn't create backlinks on the work item — use `link-test-case` explicitly
```

Add to CLI Usage section:
```markdown
# Test runs
mcp-ado-cli test create-run MyProject "Plugin Test — #1928"
mcp-ado-cli test list-runs MyProject --state Completed
mcp-ado-cli test run-results MyProject 175
mcp-ado-cli test case-history MyProject 1930
mcp-ado-cli test link-case MyProject 1930 --story-id 1928 --run-id 175
```

- [ ] **Step 2: Update technical doc** (if `docs/technical/AZURE_DEVOPS_TECHNICAL.md` exists)

Add a `<test-management>` XML section documenting:
- All 7 tools with parameters
- API endpoints used
- Gotchas (isAutomated, no artifact links, hyperlink workaround)
- CLI command reference

- [ ] **Step 3: Update root README.md tool count**

Update the azure-devops entry in the root README.md to reflect the new tool count (56 → 63 with PR write, or 58 base + 7 PR write).

- [ ] **Step 4: Commit**

```bash
git add packages/azure-devops/CLAUDE.md docs/technical/AZURE_DEVOPS_TECHNICAL.md README.md
git commit -m "docs(azure-devops): add test management tools documentation"
```

---

## Task 7: Build, verify, and update release notes

**Files:**
- Verify: full build
- Modify: `docs/release-notes/` (current release notes file)

- [ ] **Step 1: Full build**

Run: `npm run build`
Expected: All packages compile cleanly

- [ ] **Step 2: Verify CLI help for all subcommands**

Run:
```bash
node packages/azure-devops/build/cli.js test --help
node packages/azure-devops/build/cli.js test create-run --help
node packages/azure-devops/build/cli.js test add-results --help
node packages/azure-devops/build/cli.js test complete-run --help
node packages/azure-devops/build/cli.js test list-runs --help
node packages/azure-devops/build/cli.js test run-results --help
node packages/azure-devops/build/cli.js test case-history --help
node packages/azure-devops/build/cli.js test link-case --help
```

- [ ] **Step 3: Verify all other CLIs still work**

Run:
```bash
for pkg in azure-devops azure-devops-admin powerplatform powerplatform-customization powerplatform-data figma application-insights log-analytics azure-sql service-bus sharepoint github-enterprise azure-b2c azure-data-factory azure-management azure-storage rest-api teams 1password; do
  node packages/$pkg/build/cli.js --help > /dev/null 2>&1 && echo "OK: $pkg" || echo "FAIL: $pkg"
done
```

- [ ] **Step 4: Update release notes**

Add to the current release notes file:

```markdown
### Azure DevOps — Test Management Tools (7 new tools)

New domain: `test` — automated test run management via ADO's `_apis/test/` endpoint (Basic license, no Test Plans extension needed).

**Core lifecycle:**
- `create-test-run` — Create automated test runs (sets `isAutomated: true` automatically)
- `add-test-results` — Record per-step/per-case outcomes (Passed, Failed, NotExecuted, Blocked)
- `complete-test-run` — Finalize run with summary stats

**Query & history:**
- `get-test-runs` — List runs with state/date filters
- `get-test-run-results` — Detailed results for a run
- `get-test-case-history` — Run history for a Test Case work item

**Linking:**
- `link-test-case` — Link test case ↔ story (TestedBy) and ↔ run (Hyperlink, idempotent)

**CLI:** All 7 tools available via `mcp-ado-cli test <command>`.

**Key design decisions:**
- Uses `_apis/test/` (Basic license), not `_apis/testplan/` (requires Test Plans license)
- Test run links use Hyperlinks (ADO has no artifact link support for test runs)
- Enables full agent-driven testing workflow: implement → test → record → link → review
```

- [ ] **Step 5: Commit**

```bash
git add docs/release-notes/
git commit -m "docs: add test management tools to release notes"
```
