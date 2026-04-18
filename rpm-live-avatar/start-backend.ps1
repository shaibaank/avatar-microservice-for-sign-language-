Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$scriptRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location (Join-Path $scriptRoot "backend")

$port = 8000
$inUse = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
if ($inUse) {
	$port = 8010
	Write-Host "Port 8000 is already in use. Starting on port 8010 instead." -ForegroundColor Yellow
}

python -m uvicorn app.main:app --reload --host 0.0.0.0 --port $port