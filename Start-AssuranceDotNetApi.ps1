param(
    [int]$Port = 4786
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$dotnet = Join-Path $env:USERPROFILE ".dotnet\dotnet.exe"
if (-not (Test-Path -LiteralPath $dotnet)) {
    $dotnet = (Get-Command dotnet -ErrorAction Stop).Source
}

$env:ASPNETCORE_URLS = "http://127.0.0.1:$Port"
& $dotnet run --project (Join-Path $root "Assurance.Api\Assurance.Api.csproj") --no-launch-profile
