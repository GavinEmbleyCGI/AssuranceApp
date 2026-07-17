param(
    [int]$Port = 4786,
    [int]$StartupTimeoutSeconds = 45
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$startScript = Join-Path $root "Start-AssuranceDotNetApi.ps1"
$url = "http://127.0.0.1:$Port"

function Test-AssuranceReady {
    try {
        $response = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2
        return $response.StatusCode -eq 200
    }
    catch {
        return $false
    }
}

if (-not (Test-AssuranceReady)) {
    if (-not (Test-Path -LiteralPath $startScript)) {
        throw "Assurance startup script was not found: $startScript"
    }

    $powerShell = Get-Command pwsh.exe -ErrorAction SilentlyContinue
    if (-not $powerShell) {
        $powerShell = Get-Command powershell.exe -ErrorAction Stop
    }
    $quotedScript = '"' + $startScript.Replace('"', '""') + '"'
    Start-Process `
        -FilePath $powerShell.Source `
        -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File $quotedScript -Port $Port" `
        -WindowStyle Hidden

    $deadline = [DateTime]::UtcNow.AddSeconds($StartupTimeoutSeconds)
    do {
        Start-Sleep -Milliseconds 500
        if (Test-AssuranceReady) {
            break
        }
    } while ([DateTime]::UtcNow -lt $deadline)
}

if (-not (Test-AssuranceReady)) {
    Add-Type -AssemblyName PresentationFramework
    [System.Windows.MessageBox]::Show(
        "Assurance did not start within $StartupTimeoutSeconds seconds. Run Start-AssuranceDotNetApi.ps1 in a terminal to view the error.",
        "Assurance 360",
        "OK",
        "Error"
    ) | Out-Null
    exit 1
}

Start-Process $url
