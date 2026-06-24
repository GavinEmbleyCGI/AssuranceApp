param(
    [int]$Port = 4785
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$server = Join-Path $root "assurance-app\server.js"

$env:PORT = [string]$Port
node $server
