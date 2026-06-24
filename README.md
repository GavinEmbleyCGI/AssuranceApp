# Assurance — Client Setup Guide

Assurance CLI tools scan Azure, Power Platform, and M365 environments. This folder contains shared setup files and per-client subfolders with credentials and cached output.

## Folder Structure

```
C:\Users\gavin.embley\Documents\Codex\repo\Assurance\  # main folder
├── README.md                       # this file
├── install.ps1                     # one-time install script
├── update-skills.ps1               # update skills & templates from main branch
├── assurance.md               # assessment instructions for AI agents
├── .gitignore                      # ignores .env and cache folders
├── client-folder/
│   └── .env.example                # credential template (copy into each client folder)
│
├── .claude/                        # Claude Code config (auto-created by install.ps1)
│   ├── settings.json               # CLI permissions
│   └── skills/                     # report workflow definitions (assurance-*)
│
├── contoso\                        # client folder
│   ├── .env                        # Contoso credentials
│   ├── .arm-cache/                 # assurance-arm output
│   │   ├── DEV/
│   │   └── UAT/
│   ├── .la-cache/                  # assurance-la output
│   │   ├── DEV/
│   │   └── UAT/
│   ├── .pp-cache/                  # assurance-pp output
│   │   ├── DEV/
│   │   └── UAT/
│   ├── .eid-cache/                 # assurance-eid output
│   ├── .mc-cache/                  # assurance-mc output
│   ├── .cr-cache/                  # assurance-cr output
│   ├── .def-cache/                 # assurance-def output
│   ├── .sql-cache/                 # assurance-sql output
│   │   ├── DEV/
│   │   └── UAT/
│   ├── .ado-cache/                 # assurance-ado output
│   └── reports/
│       └── 2026-03-10/
│           ├── azure-infrastructure-report.md
│           └── ...
│
├── fabrikam\                       # another client folder
│   ├── .env
│   ├── .arm-cache/
│   └── ...
```

## Quick Start

### Run the local app

The Assurance folder includes a local web app for client operations:

```powershell
.\Start-AssuranceApp.ps1
```

Open:

```text
http://127.0.0.1:4785
```

The app discovers clients under `client-folder/`, reads non-secret values from each client's `.env`, and uses the existing Windows Credential Manager secret convention for Power Platform operations.

Current app skills:

- `Test Dataverse Connection` — run a read-only query that lists the top 20 account records and writes a connection evidence report under `markdown/_connection-tests/`.
- `Document Cloud Flows` — select a Power Platform solution, or use a local exported solution `.zip`/extracted folder, and generate a solution-scoped documentation pack under the client's `markdown/<solution-slug>/` folder.
- `Cloud Flow Health Report` — select a Power Platform solution and generate a run-history health report for its cloud flows, with configurable 7, 30, or 90 day reporting windows. Local solution packages can produce package-only flow evidence, but run history still requires a live environment.
- `Review Solution OOTB Columns` — select a Power Platform solution, or use a local exported solution `.zip`/extracted folder, and generate Markdown and Word-compatible `.doc` OOTB column reports for table components, including copy-safe field-type labels. Live Dataverse mode also includes lookup relationships and selected-solution dependency subgrids.
- `Dynamics App Customisation Breakdown` — select a model-driven Dynamics app plus one or more Power Platform solutions, or use a local exported solution `.zip`/extracted folder for package-level scoring, then generate Markdown and Word-compatible `.doc` reports that classify UI, data model, automation, integrations, and code footprint as low, medium, or high customisation using area-specific score thresholds and selected solution evidence, including plugin step components from the selected solution(s).

For skills that support local packages, choose `Local solution ZIP/folder` as the solution source and enter either the exported `.zip` path or the extracted folder path. ZIP files are expanded under the selected client's `.local-solution-cache` folder. Offline package analysis cannot read Dataverse dependencies, run history, live app membership, or enriched metadata that is not present in the exported package.

### 1. Install the tools (one-time)

Run the install script with your GitHub Enterprise PAT (needs `read:packages` scope):

```powershell
.\install.ps1 -GitHubPAT "ghp_your_token_here"
```

This configures `~/.npmrc`, installs all CLIs globally (`assurance-pp`, `assurance-arm`, `assurance-la`, `assurance-eid`, `assurance-mc`, `assurance-cr`, `assurance-def`, `assurance-sql`, `assurance-ado`), creates `.claude/settings.json` with CLI permissions, and downloads the latest report skill definitions into `.claude/skills/`.

### 2. Create a client folder

Create a subfolder for each client and copy the credential template into it:

```powershell
mkdir contoso
cp .env.example contoso\.env
notepad contoso\.env
```

Only fill in sections relevant to that client. Unused variables are harmlessly ignored.

For Power Platform / Dataverse clients, fill in `PP_ENVIRONMENT_URL`, `PP_CLIENT_ID`, and `PP_TENANT_ID`. `PP_TENANT_ID` is a non-secret identifier and should be stored in the client `.env` file so tools do not need to discover it from the Dataverse API.

### 3. Run commands

`cd` into the client folder, then run any CLI. The tools automatically load `.env` from the current directory:

```powershell
cd C:\Users\gavin.embley\Documents\Codex\repo\Assurance\contoso
assurance-arm list-subscriptions
assurance-la workspaces
assurance-eid list-app-registrations
```

Cache output (`.arm-cache/`, `.la-cache/`, etc.) is written to the current directory, so each client's data stays isolated.

### 4. Update skills and templates

To get the latest report skill definitions and template files from the main branch:

```powershell
.\update-skills.ps1 -GitHubPAT "ghp_your_token_here"
```

This downloads the `assurance-*` skill directories into `.claude/skills/` and updates `assurance.md`, `README.md`, `.gitignore`, and `.env.example`. Client folders and `.env` files are never touched.

Skills are also downloaded automatically during the initial `install.ps1` run.

## Switching Between Clients

### Option A: Just `cd` (simplest)

```powershell
cd C:\Users\gavin.embley\Documents\Codex\repo\Assurance\contoso
assurance-arm list-subscriptions

cd C:\Users\gavin.embley\Documents\Codex\repo\Assurance\fabrikam
assurance-arm list-subscriptions
```

### Option B: PowerShell helper function (recommended for daily use)

Add this to your PowerShell profile (`notepad $PROFILE`):

```powershell
$env:ASSURANCE_ROOT = "C:\Users\gavin.embley\Documents\Codex\repo\Assurance"

function assurance {
    param([string]$ClientName)

    if (-not $ClientName) {
        # No argument — list available clients
        Write-Host "Available clients:"
        Get-ChildItem $env:ASSURANCE_ROOT -Directory | ForEach-Object {
            $current = if ($PWD.Path -eq $_.FullName) { " (active)" } else { "" }
            Write-Host "  $($_.Name)$current"
        }
        return
    }

    $clientPath = Join-Path $env:ASSURANCE_ROOT $ClientName
    if (-not (Test-Path $clientPath)) {
        Write-Error "Client folder not found: $clientPath"
        return
    }
    Set-Location $clientPath
    Write-Host "Switched to $ClientName"
}

# Tab completion for client names
Register-ArgumentCompleter -CommandName assurance -ParameterName ClientName -ScriptBlock {
    param($cmd, $param, $word)
    Get-ChildItem $env:ASSURANCE_ROOT -Directory |
        Where-Object { $_.Name -like "$word*" } |
        ForEach-Object { $_.Name }
}
```

Then use it:

```powershell
assurance             # list all clients
assurance contoso     # switch to Contoso
assurance-arm list-subscriptions

assurance fabrikam    # switch to Fabrikam
assurance-la workspaces
```

Tab completion works — type `assurance con<Tab>` to autocomplete `contoso`.

### Option C: Windows Terminal profiles

Add per-client profiles to Windows Terminal settings so each tab opens directly in the right folder:

```json
{
    "name": "Assurance - Contoso",
    "commandline": "pwsh -NoExit -Command \"cd C:\\Users\\gavin.embley\\Documents\\Codex\\repo\\Assurance\\contoso\"",
    "icon": "C:\\Users\\gavin.embley\\Documents\\Codex\\repo\\Assurance\\icon.png"
},
{
    "name": "Assurance - Fabrikam",
    "commandline": "pwsh -NoExit -Command \"cd C:\\Users\\gavin.embley\\Documents\\Codex\\repo\\Assurance\\fabrikam\"",
    "icon": "C:\\Users\\gavin.embley\\Documents\\Codex\\repo\\Assurance\\icon.png"
}
```

## Available CLIs

| CLI | Package | Purpose |
|-----|---------|---------|
| `assurance-pp` | `@assurance/assurance-powerplatform` | Dataverse metadata, records, plugins, flows |
| `assurance-arm` | `@assurance/assurance-azure-resource-manager` | Azure infrastructure discovery |
| `assurance-la` | `@assurance/assurance-azure-log-analytics` | Log Analytics workspace queries |
| `assurance-eid` | `@assurance/assurance-azure-entra-id` | App registration audit |
| `assurance-mc` | `@assurance/assurance-ms-message-center` | M365 Message Center and Service Health |
| `assurance-cr` | `@assurance/assurance-code-review` | Repository analysis |
| `assurance-def` | `@assurance/assurance-azure-defender` | Defender for Cloud security posture |
| `assurance-sql` | `@assurance/assurance-azure-sql` | SQL diagnostics |
| `assurance-ado` | `@assurance/assurance-azure-devops` | Azure DevOps work items |

Run `assurance-<abbrev> --help` for each tool's available commands.
