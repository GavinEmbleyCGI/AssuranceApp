# Flow Documentation Automation Plan

**Date:** 2026-01-05
**Status:** Proposed
**Context:** Automate flow documentation as part of CI/CD pipelines for Dataverse solution extraction

---

## Problem Statement

The `document-automation` tool successfully analyzes and documents individual flows/workflows, but currently requires manual invocation for each flow. For large solutions with dozens of flows, this is time-consuming and easy to forget.

**Desired outcome:** Automatically document all flows in a solution before extracting them to Git, ensuring repository metadata is always current.

---

## Current Tool Capabilities

The `document-automation` tool (in `@mcp-consultant-tools/powerplatform-customization`) performs:

1. ✅ Fetches flow/workflow definition from Dataverse
2. ✅ Parses definition to extract:
   - Tables modified
   - Trigger type and conditions
   - Trigger fields
   - Action count
3. ✅ Generates YAML metadata block
4. ✅ Merges with existing description (preserving manual notes below separator)
5. ✅ Updates description field in Dataverse

**This is a complete, atomic operation** - no additional processing needed.

---

## Implementation Options

### Option 1: Standalone Node.js Script ⭐ (Recommended)

**Description:** Create a Node.js script that imports and uses PowerPlatformService directly.

**Location:** `scripts/document-flows.js`

**Code Example:**

```javascript
#!/usr/bin/env node

import { PowerPlatformService } from '@mcp-consultant-tools/powerplatform-customization';

/**
 * Get all flows in a solution
 */
async function getFlowsInSolution(service, solutionName) {
  // Query workflows entity for category 5 (flows) in the solution
  const query = `api/data/v9.2/workflows?$filter=category eq 5 and statecode eq 1&$select=workflowid,name,description,modifiedon&$orderby=modifiedon desc`;

  // If solution specified, add solution component filter
  // (requires joining through solution components)

  const response = await service.makeRequest(query);
  return response.value;
}

/**
 * Document all flows in a solution
 */
async function documentFlowsInSolution(solutionName, options = {}) {
  const service = new PowerPlatformService({
    organizationUrl: process.env.POWERPLATFORM_URL,
    clientId: process.env.POWERPLATFORM_CLIENT_ID,
    clientSecret: process.env.POWERPLATFORM_CLIENT_SECRET,
    tenantId: process.env.POWERPLATFORM_TENANT_ID
  });

  console.log(`📋 Fetching flows in solution: ${solutionName || 'all'}`);
  const flows = await getFlowsInSolution(service, solutionName);
  console.log(`Found ${flows.length} flows`);

  const results = {
    total: flows.length,
    success: 0,
    failed: 0,
    skipped: 0,
    errors: []
  };

  // Document each flow
  for (const flow of flows) {
    try {
      // Skip if already documented recently (optional)
      if (options.skipIfRecent && isRecentlyDocumented(flow.description)) {
        console.log(`⏭️  Skipped: ${flow.name} (already documented)`);
        results.skipped++;
        continue;
      }

      await service.documentAutomation(flow.workflowid, 'flow');
      console.log(`✅ Documented: ${flow.name}`);
      results.success++;

      // Rate limiting (optional)
      if (options.delayMs) {
        await new Promise(resolve => setTimeout(resolve, options.delayMs));
      }
    } catch (error) {
      console.error(`❌ Failed: ${flow.name} - ${error.message}`);
      results.failed++;
      results.errors.push({
        flowId: flow.workflowid,
        flowName: flow.name,
        error: error.message
      });
    }
  }

  // Summary report
  console.log('\n📊 Documentation Summary:');
  console.log(`   Total flows: ${results.total}`);
  console.log(`   ✅ Success: ${results.success}`);
  console.log(`   ⏭️  Skipped: ${results.skipped}`);
  console.log(`   ❌ Failed: ${results.failed}`);

  if (results.errors.length > 0) {
    console.log('\n❌ Errors:');
    results.errors.forEach(e => console.log(`   - ${e.flowName}: ${e.error}`));
    process.exit(1); // Fail pipeline if any errors
  }
}

/**
 * Check if flow was documented in last 24 hours
 */
function isRecentlyDocumented(description) {
  const match = description?.match(/analyzed: (\d{4}-\d{2}-\d{2})/);
  if (!match) return false;

  const analyzedDate = new Date(match[1]);
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  return analyzedDate > oneDayAgo;
}

// CLI
const solutionName = process.argv[2];
const options = {
  skipIfRecent: process.argv.includes('--skip-recent'),
  delayMs: process.argv.includes('--delay') ? 1000 : 0
};

documentFlowsInSolution(solutionName, options)
  .then(() => console.log('\n✅ Flow documentation complete'))
  .catch(error => {
    console.error('\n❌ Fatal error:', error);
    process.exit(1);
  });
```

**Pipeline Integration (Azure DevOps):**

```yaml
# azure-pipelines.yml
trigger:
  branches:
    include:
      - main
      - develop

pool:
  vmImage: 'ubuntu-latest'

steps:
  - task: NodeTool@0
    displayName: 'Install Node.js'
    inputs:
      versionSpec: '18.x'

  - script: |
      npm install
      npm run build
    displayName: 'Build mcp-consultant-tools'
    workingDirectory: $(Build.SourcesDirectory)

  - script: |
      node scripts/document-flows.js "$(SolutionName)" --skip-recent
    displayName: 'Document flows in solution'
    env:
      POWERPLATFORM_URL: $(PowerPlatformUrl)
      POWERPLATFORM_CLIENT_ID: $(PowerPlatformClientId)
      POWERPLATFORM_CLIENT_SECRET: $(PowerPlatformClientSecret)
      POWERPLATFORM_TENANT_ID: $(PowerPlatformTenantId)

  - task: PowerPlatformToolInstaller@2
    displayName: 'Install Power Platform Tools'

  - task: PowerPlatformExportSolution@2
    displayName: 'Export solution from Dataverse'
    inputs:
      authenticationType: 'PowerPlatformSPN'
      PowerPlatformSPN: $(PowerPlatformConnection)
      SolutionName: $(SolutionName)
      SolutionOutputFile: $(Build.ArtifactStagingDirectory)/solution.zip

  - task: PowerPlatformUnpackSolution@2
    displayName: 'Unpack solution'
    inputs:
      SolutionInputFile: $(Build.ArtifactStagingDirectory)/solution.zip
      SolutionTargetFolder: $(Build.SourcesDirectory)/solutions/$(SolutionName)

  - script: |
      git config user.email "pipeline@azure.com"
      git config user.name "Azure Pipeline"
      git add solutions/$(SolutionName)
      git commit -m "Automated solution export - $(Build.BuildNumber)" || echo "No changes to commit"
      git push origin HEAD:$(Build.SourceBranch)
    displayName: 'Commit solution to Git'
```

**Pipeline Integration (GitHub Actions):**

```yaml
# .github/workflows/export-solution.yml
name: Export and Document PowerPlatform Solution

on:
  schedule:
    - cron: '0 2 * * *' # Daily at 2 AM
  workflow_dispatch:
    inputs:
      solution_name:
        description: 'Solution unique name'
        required: true
        default: 'YourSolution'

jobs:
  export:
    runs-on: ubuntu-latest

    steps:
      - name: Checkout repository
        uses: actions/checkout@v3

      - name: Setup Node.js
        uses: actions/setup-node@v3
        with:
          node-version: '18'

      - name: Install dependencies
        run: |
          npm install
          npm run build

      - name: Document flows
        run: node scripts/document-flows.js "${{ github.event.inputs.solution_name }}" --skip-recent
        env:
          POWERPLATFORM_URL: ${{ secrets.POWERPLATFORM_URL }}
          POWERPLATFORM_CLIENT_ID: ${{ secrets.POWERPLATFORM_CLIENT_ID }}
          POWERPLATFORM_CLIENT_SECRET: ${{ secrets.POWERPLATFORM_CLIENT_SECRET }}
          POWERPLATFORM_TENANT_ID: ${{ secrets.POWERPLATFORM_TENANT_ID }}

      - name: Export solution
        uses: microsoft/powerplatform-actions/export-solution@v0
        with:
          environment-url: ${{ secrets.POWERPLATFORM_URL }}
          app-id: ${{ secrets.POWERPLATFORM_CLIENT_ID }}
          client-secret: ${{ secrets.POWERPLATFORM_CLIENT_SECRET }}
          tenant-id: ${{ secrets.POWERPLATFORM_TENANT_ID }}
          solution-name: ${{ github.event.inputs.solution_name }}
          solution-output-file: solution.zip

      - name: Unpack solution
        uses: microsoft/powerplatform-actions/unpack-solution@v0
        with:
          solution-file: solution.zip
          solution-folder: solutions/${{ github.event.inputs.solution_name }}

      - name: Commit changes
        run: |
          git config user.email "actions@github.com"
          git config user.name "GitHub Actions"
          git add solutions/
          git commit -m "Automated solution export" || echo "No changes"
          git push
```

**Pros:**
- ✅ No code duplication - imports existing service
- ✅ Pipeline-agnostic (works with Azure DevOps, GitHub Actions, local scripts)
- ✅ Fast to implement (~30 minutes)
- ✅ Easy to maintain - just updates when service changes
- ✅ Can add features: filtering, parallel execution, error reporting
- ✅ Supports rate limiting and skip logic

**Cons:**
- ⚠️ Requires Node.js on pipeline agent
- ⚠️ Need to install/build mcp-consultant-tools in pipeline

**Requirements:**
- Node.js 18+ on pipeline agent
- Environment variables for Dataverse authentication
- mcp-consultant-tools package built

---

### Option 2: PowerShell Script (Native Azure DevOps)

**Description:** Pure PowerShell implementation that replicates the parsing logic.

**Location:** `scripts/Document-Flows.ps1`

**Code Example:**

```powershell
<#
.SYNOPSIS
    Document all flows in a PowerPlatform solution
.DESCRIPTION
    Analyzes flow definitions and updates their descriptions with YAML metadata
.PARAMETER SolutionName
    Solution unique name (optional - documents all flows if omitted)
.PARAMETER DataverseUrl
    Dataverse environment URL
.PARAMETER ClientId
    Azure AD app client ID
.PARAMETER ClientSecret
    Azure AD app client secret
.PARAMETER TenantId
    Azure AD tenant ID
#>
param(
    [string]$SolutionName,
    [Parameter(Mandatory=$true)]
    [string]$DataverseUrl,
    [Parameter(Mandatory=$true)]
    [string]$ClientId,
    [Parameter(Mandatory=$true)]
    [string]$ClientSecret,
    [Parameter(Mandatory=$true)]
    [string]$TenantId,
    [switch]$SkipIfRecent
)

# Get OAuth token
function Get-DataverseToken {
    $tokenBody = @{
        client_id     = $ClientId
        client_secret = $ClientSecret
        grant_type    = "client_credentials"
        scope         = "$DataverseUrl/.default"
    }

    $tokenResponse = Invoke-RestMethod `
        -Method Post `
        -Uri "https://login.microsoftonline.com/$TenantId/oauth2/v2.0/token" `
        -Body $tokenBody

    return $tokenResponse.access_token
}

# Parse flow definition to extract metadata
function Parse-FlowDefinition {
    param([object]$FlowDefinition)

    $tablesModified = @()
    $triggerInfo = "manual"
    $triggerFields = @()
    $actionCount = 0

    # Extract trigger information
    if ($FlowDefinition.properties.definition.triggers) {
        $trigger = $FlowDefinition.properties.definition.triggers.PSObject.Properties.Value | Select-Object -First 1

        if ($trigger.type -eq "OpenApiConnectionWebhook" -or $trigger.type -eq "OpenApiConnection") {
            $entityName = $trigger.inputs.parameters.entityName
            $operationId = $trigger.inputs.host.operationId

            if ($operationId -match "OnNewOrUpdatedItem") {
                $triggerInfo = "$entityName update"
            } elseif ($operationId -match "OnNewItem") {
                $triggerInfo = "$entityName create"
            } elseif ($operationId -match "OnDeleted") {
                $triggerInfo = "$entityName delete"
            }
        } elseif ($trigger.type -eq "Recurrence") {
            $triggerInfo = "scheduled"
        }
    }

    # Extract actions (recursive traversal)
    function Parse-Actions {
        param([object]$Actions)

        foreach ($action in $Actions.PSObject.Properties) {
            $actionValue = $action.Value
            $script:actionCount++

            # Extract tables modified from Dataverse actions
            if ($actionValue.type -eq "OpenApiConnection") {
                $operationId = $actionValue.inputs.host.operationId
                if ($operationId -match "CreateRecord|UpdateRecord|DeleteRecord|UpsertRecord") {
                    $entityName = $actionValue.inputs.parameters.entityName
                    if ($entityName -and $tablesModified -notcontains $entityName) {
                        $script:tablesModified += $entityName.ToLower()
                    }
                }
            }

            # Recurse into nested actions
            if ($actionValue.actions) {
                Parse-Actions -Actions $actionValue.actions
            }
            if ($actionValue.then) {
                Parse-Actions -Actions $actionValue.then
            }
            if ($actionValue.else) {
                Parse-Actions -Actions $actionValue.else
            }
        }
    }

    if ($FlowDefinition.properties.definition.actions) {
        Parse-Actions -Actions $FlowDefinition.properties.definition.actions
    }

    return @{
        TablesModified = $tablesModified
        Trigger        = $triggerInfo
        TriggerFields  = $triggerFields
        ActionCount    = $actionCount
    }
}

# Generate YAML metadata block
function New-AutoDocsYaml {
    param($Analysis)

    $today = Get-Date -Format "yyyy-MM-dd"
    $tablesStr = if ($Analysis.TablesModified) { $Analysis.TablesModified -join ", " } else { "none" }
    $fieldsStr = if ($Analysis.TriggerFields) { $Analysis.TriggerFields -join ", " } else { "none" }

    return @"
[AUTO-DOCS:v1]
tables_modified: $tablesStr
trigger: $($Analysis.Trigger)
trigger_fields: $fieldsStr
action_count: $($Analysis.ActionCount)
analyzed: $today
---
"@
}

# Merge YAML with existing description
function Merge-Description {
    param(
        [string]$YamlBlock,
        [string]$ExistingDescription
    )

    if ([string]::IsNullOrWhiteSpace($ExistingDescription)) {
        return "$YamlBlock`n[Manual notes below this line are preserved on re-analysis]"
    }

    # Check if has AUTO-DOCS tag
    if ($ExistingDescription -match '\[AUTO-DOCS:v\d+\]') {
        $separatorIndex = $ExistingDescription.IndexOf('---')
        if ($separatorIndex -gt 0) {
            $manualNotes = $ExistingDescription.Substring($separatorIndex + 3).Trim()
            if ($manualNotes) {
                return "$YamlBlock`n$manualNotes"
            }
        }
    } else {
        # No AUTO-DOCS tag - preserve entire description
        return "$YamlBlock`n$ExistingDescription"
    }

    return "$YamlBlock`n[Manual notes below this line are preserved on re-analysis]"
}

# Main script
try {
    Write-Host "📋 Connecting to Dataverse..." -ForegroundColor Cyan
    $token = Get-DataverseToken

    $headers = @{
        Authorization  = "Bearer $token"
        "Content-Type" = "application/json"
        Accept         = "application/json"
    }

    # Get flows
    Write-Host "📋 Fetching flows..." -ForegroundColor Cyan
    $filter = "category eq 5 and statecode eq 1" # Flows, Active
    $uri = "$DataverseUrl/api/data/v9.2/workflows?`$filter=$filter&`$select=workflowid,name,description,clientdata&`$orderby=modifiedon desc"

    $response = Invoke-RestMethod -Uri $uri -Headers $headers -Method Get
    $flows = $response.value

    Write-Host "Found $($flows.Count) flows" -ForegroundColor Green

    $results = @{
        Total   = $flows.Count
        Success = 0
        Failed  = 0
        Skipped = 0
        Errors  = @()
    }

    foreach ($flow in $flows) {
        try {
            # Skip if recently documented
            if ($SkipIfRecent -and $flow.description -match 'analyzed: (\d{4}-\d{2}-\d{2})') {
                $analyzedDate = [datetime]::Parse($matches[1])
                $oneDayAgo = (Get-Date).AddDays(-1)
                if ($analyzedDate -gt $oneDayAgo) {
                    Write-Host "⏭️  Skipped: $($flow.name) (already documented)" -ForegroundColor Yellow
                    $results.Skipped++
                    continue
                }
            }

            # Parse flow definition
            $flowDef = $flow.clientdata | ConvertFrom-Json
            $analysis = Parse-FlowDefinition -FlowDefinition $flowDef

            # Generate YAML and merge
            $yamlBlock = New-AutoDocsYaml -Analysis $analysis
            $newDescription = Merge-Description -YamlBlock $yamlBlock -ExistingDescription $flow.description

            # Update description
            $updateUri = "$DataverseUrl/api/data/v9.2/workflows($($flow.workflowid))"
            $updateBody = @{ description = $newDescription } | ConvertTo-Json

            Invoke-RestMethod -Uri $updateUri -Headers $headers -Method Patch -Body $updateBody | Out-Null

            Write-Host "✅ Documented: $($flow.name)" -ForegroundColor Green
            $results.Success++
        }
        catch {
            Write-Host "❌ Failed: $($flow.name) - $($_.Exception.Message)" -ForegroundColor Red
            $results.Failed++
            $results.Errors += @{
                FlowId   = $flow.workflowid
                FlowName = $flow.name
                Error    = $_.Exception.Message
            }
        }
    }

    # Summary
    Write-Host "`n📊 Documentation Summary:" -ForegroundColor Cyan
    Write-Host "   Total flows: $($results.Total)"
    Write-Host "   ✅ Success: $($results.Success)" -ForegroundColor Green
    Write-Host "   ⏭️  Skipped: $($results.Skipped)" -ForegroundColor Yellow
    Write-Host "   ❌ Failed: $($results.Failed)" -ForegroundColor Red

    if ($results.Errors.Count -gt 0) {
        Write-Host "`n❌ Errors:" -ForegroundColor Red
        foreach ($error in $results.Errors) {
            Write-Host "   - $($error.FlowName): $($error.Error)"
        }
        exit 1
    }

    Write-Host "`n✅ Flow documentation complete" -ForegroundColor Green
}
catch {
    Write-Host "❌ Fatal error: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
```

**Pipeline Integration (Azure DevOps):**

```yaml
# azure-pipelines.yml
steps:
  - task: PowerShell@2
    displayName: 'Document flows'
    inputs:
      filePath: 'scripts/Document-Flows.ps1'
      arguments: >
        -SolutionName "$(SolutionName)"
        -DataverseUrl "$(PowerPlatformUrl)"
        -ClientId "$(PowerPlatformClientId)"
        -ClientSecret "$(PowerPlatformClientSecret)"
        -TenantId "$(PowerPlatformTenantId)"
        -SkipIfRecent
      pwsh: true

  - task: PowerPlatformExportSolution@2
    displayName: 'Export solution'
    inputs:
      # ... existing config
```

**Pros:**
- ✅ Native PowerShell - no Node.js dependency
- ✅ Works well with Azure DevOps pipelines (PowerShell is built-in)
- ✅ No external package dependencies
- ✅ Can use existing pipeline service connections

**Cons:**
- ⚠️ Code duplication - must replicate parsing logic
- ⚠️ Maintenance burden - changes to parsing require updating both TS and PS
- ⚠️ More complex (100-150 lines vs 30 lines for Option 1)
- ⚠️ PowerShell JSON parsing is less elegant than JavaScript

**Requirements:**
- PowerShell 7+ on pipeline agent
- Dataverse API access via service principal

---

### Option 3: CLI Mode + MCP Tool Wrapper

**Description:** Add CLI mode to the MCP server package for direct invocation.

**Location:** `packages/powerplatform-customization/src/cli.ts`

**Code Example:**

```typescript
#!/usr/bin/env node

import { PowerPlatformService } from './PowerPlatformService.js';
import { Command } from 'commander';

interface CliConfig {
  organizationUrl: string;
  clientId: string;
  clientSecret: string;
  tenantId: string;
}

function loadEnvConfig(): CliConfig {
  return {
    organizationUrl: process.env.POWERPLATFORM_URL!,
    clientId: process.env.POWERPLATFORM_CLIENT_ID!,
    clientSecret: process.env.POWERPLATFORM_CLIENT_SECRET!,
    tenantId: process.env.POWERPLATFORM_TENANT_ID!
  };
}

async function documentFlowsCommand(
  solutionName: string | undefined,
  options: { skipRecent?: boolean; delay?: number }
) {
  const service = new PowerPlatformService(loadEnvConfig());

  // Implementation same as Option 1
  // ...
}

const program = new Command();

program
  .name('pp-customization')
  .description('PowerPlatform customization CLI')
  .version('1.0.0');

program
  .command('document-flows')
  .description('Document all flows in a solution')
  .argument('[solution]', 'Solution unique name (optional - all flows if omitted)')
  .option('--skip-recent', 'Skip flows documented in last 24 hours')
  .option('--delay <ms>', 'Delay between flows (ms)', parseInt)
  .action(documentFlowsCommand);

program.parse();
```

**package.json:**
```json
{
  "name": "@mcp-consultant-tools/powerplatform-customization",
  "bin": {
    "pp-customization": "./build/cli.js"
  }
}
```

**Pipeline Integration:**

```yaml
# azure-pipelines.yml
steps:
  - script: |
      npx @mcp-consultant-tools/powerplatform-customization document-flows "$(SolutionName)" --skip-recent
    displayName: 'Document flows'
    env:
      POWERPLATFORM_URL: $(PowerPlatformUrl)
      POWERPLATFORM_CLIENT_ID: $(PowerPlatformClientId)
      POWERPLATFORM_CLIENT_SECRET: $(PowerPlatformClientSecret)
      POWERPLATFORM_TENANT_ID: $(PowerPlatformTenantId)
```

**Pros:**
- ✅ Cleanest user experience (single command)
- ✅ No code duplication - uses existing service
- ✅ Can be published to npm for easy installation
- ✅ Versioned alongside the MCP tools
- ✅ Can add multiple CLI commands in future

**Cons:**
- ⚠️ Requires adding CLI mode to package (~50 lines)
- ⚠️ Requires `commander` dependency
- ⚠️ Need to run `npx` or install package globally

**Requirements:**
- Node.js 18+ on pipeline agent
- Add CLI mode to powerplatform-customization package
- Add `commander` dependency

---

## Comparison Matrix

| Criterion                    | Option 1: Node.js Script | Option 2: PowerShell   | Option 3: CLI Mode   |
|------------------------------|--------------------------|------------------------|----------------------|
| **Implementation time**      | 30 mins                  | 2-3 hours              | 1 hour               |
| **Code duplication**         | None ✅                  | Full duplication ❌     | None ✅              |
| **Maintenance burden**       | Low ✅                   | High ❌                 | Low ✅               |
| **Pipeline integration**     | Easy ✅                  | Very easy ✅            | Very easy ✅         |
| **Node.js dependency**       | Yes ⚠️                   | No ✅                   | Yes ⚠️               |
| **Works in Azure DevOps**    | Yes ✅                   | Yes ✅                  | Yes ✅               |
| **Works in GitHub Actions**  | Yes ✅                   | Yes ✅                  | Yes ✅               |
| **Works locally**            | Yes ✅                   | Yes ✅                  | Yes ✅               |
| **Extensibility**            | High ✅                  | Medium                  | High ✅              |
| **Error handling**           | Excellent ✅             | Good                    | Excellent ✅         |
| **User experience**          | Good                     | Good                    | Excellent ✅         |

---

## Recommendation

**Implement Option 1 (Standalone Node.js Script) first**, then **optionally add Option 3 (CLI mode) later** for better UX.

**Rationale:**

1. **Option 1 is fastest to implement** (30 minutes) and provides immediate value
2. **No code duplication** - imports existing service directly
3. **Easy to extend** with features like parallel execution, filtering, etc.
4. **Option 3 can be added later** as a thin wrapper around Option 1's logic for improved UX
5. **Option 2 has high maintenance cost** and doesn't provide significant benefits

**Implementation Priority:**

1. ✅ **Phase 1:** Implement Option 1 (standalone script) - **DO THIS FIRST**
2. ⏭️ **Phase 2:** Add Option 3 (CLI mode) if users want cleaner `npx` experience
3. ❌ **Skip:** Option 2 (PowerShell) - not worth the maintenance burden

---

## Additional Features to Consider

### 1. Parallel Execution

Document multiple flows concurrently for faster processing:

```javascript
// Instead of sequential:
for (const flow of flows) {
  await service.documentAutomation(flow.workflowid);
}

// Parallel with concurrency limit:
import pLimit from 'p-limit';
const limit = pLimit(5); // Max 5 concurrent

await Promise.all(
  flows.map(flow =>
    limit(() => service.documentAutomation(flow.workflowid))
  )
);
```

### 2. Filtering Options

```javascript
// CLI options
--active-only          // Only active flows
--modified-since DATE  // Only flows modified after date
--owner EMAIL          // Only flows owned by specific user
--tag "Production"     // Only flows with specific tag
```

### 3. Summary Report Export

```javascript
// Export JSON report for further processing
{
  "timestamp": "2026-01-05T10:30:00Z",
  "solution": "YourSolution",
  "flows_total": 45,
  "flows_documented": 43,
  "flows_failed": 2,
  "errors": [...]
}
```

### 4. Webhook Integration

```javascript
// Send summary to Teams/Slack after completion
await sendWebhook(process.env.TEAMS_WEBHOOK_URL, summaryReport);
```

### 5. Dry Run Mode

```javascript
// Preview what would be documented without making changes
--dry-run  // Shows analysis without updating Dataverse
```

---

## Implementation Steps (Option 1)

1. ✅ Create `scripts/document-flows.js`
2. ✅ Add helper function `getFlowsInSolution()`
3. ✅ Add error handling and progress reporting
4. ✅ Add CLI argument parsing
5. ✅ Create example Azure DevOps pipeline YAML
6. ✅ Create example GitHub Actions workflow
7. ✅ Add documentation to `docs/documentation/POWERPLATFORM_CUSTOMIZATION.md`
8. ✅ Test with sample solution
9. ✅ Add to release notes

**Estimated total time:** 30-45 minutes

---

## Next Steps

1. **Confirm approach** - Get approval for Option 1
2. **Implement script** - Create `scripts/document-flows.js`
3. **Test locally** - Run against dev environment
4. **Create pipeline examples** - Azure DevOps and GitHub Actions
5. **Document** - Add to POWERPLATFORM_CUSTOMIZATION.md
6. **Release** - Include in next beta

---

## Questions / Decisions Needed

1. **Solution filtering:** Should script support documenting flows across ALL solutions or require solution name?
   - Recommendation: Support both - optional parameter for solution name

2. **Rate limiting:** Should we add delays between flow updates to avoid throttling?
   - Recommendation: Add optional `--delay` flag (default: 0ms)

3. **Skip recent:** Should we skip flows already documented in last 24 hours?
   - Recommendation: Add optional `--skip-recent` flag (default: false)

4. **Error handling:** Should script fail pipeline on any error, or continue and report summary?
   - Recommendation: Continue on individual errors, fail pipeline only if any errors occurred

5. **Parallel execution:** Should we document flows in parallel or sequential?
   - Recommendation: Start with sequential, add parallel option later if performance becomes issue

---

**Status:** Ready for implementation pending approval
