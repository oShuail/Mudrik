# 6.3: one command from a fresh clone to a running app on Windows.
# Run from the repo root:  .\start.bat   (or: powershell -ExecutionPolicy Bypass -File scripts\run_local.ps1)
# Options: -Dev (hot reload instead of a production build), -SkipInstall (reuse .venv and node_modules).
param([switch]$Dev, [switch]$SkipInstall)
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

function Step($text) { Write-Host "`n== $text" -ForegroundColor Cyan }
function Fail($text) { Write-Host "`n$text" -ForegroundColor Red; exit 1 }

# ---- 1. Python 3.10+ and Node 20+ -------------------------------------------------------------
Step 'Checking Python and Node'
$py = $null
foreach ($candidate in @(@('py', '-3.11'), @('py', '-3.12'), @('python'), @('py', '-3'))) {
    try {
        $v = & $candidate[0] $candidate[1..9] -c 'import sys; print(sys.version_info[0]*100+sys.version_info[1])' 2>$null
        if ($LASTEXITCODE -eq 0 -and [int]$v -ge 310) { $py = $candidate; break }
    } catch { }
}
if (-not $py) { Fail 'Python 3.10 or newer was not found. Install Python 3.11 from python.org (tick "Add to PATH").' }
try { $nodeMajor = [int]((node -v).TrimStart('v').Split('.')[0]) } catch { $nodeMajor = 0 }
if ($nodeMajor -lt 20) { Fail 'Node 20 or newer was not found. Install Node 22 LTS from nodejs.org.' }
Write-Host "Python: $($py -join ' ')   Node: $(node -v)"

$venvPy = Join-Path $Root '.venv\Scripts\python.exe'

# ---- 2. Install -----------------------------------------------------------------------------
if (-not $SkipInstall) {
    Step 'Backend: virtual environment and requirements'
    if (-not (Test-Path $venvPy)) { & $py[0] $py[1..9] -m venv .venv }
    & $venvPy -m pip install --upgrade pip --quiet
    & $venvPy -m pip install -r backend\requirements.txt --quiet
    if ($LASTEXITCODE -ne 0) { Fail 'pip install failed (see the error above).' }

    Step 'Frontend: npm ci'
    Push-Location frontend
    npm ci --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { Pop-Location; Fail 'npm ci failed (see the error above).' }
    Pop-Location
}
if (-not (Test-Path $venvPy)) { Fail 'No .venv yet: run once without -SkipInstall.' }

# ---- 3. Build the frontend (needs internet once: next/font downloads the Arabic fonts) ---------
if (-not $Dev) {
    Step 'Frontend: production build'
    Push-Location frontend
    npm run build
    if ($LASTEXITCODE -ne 0) { Pop-Location; Fail 'next build failed. With no internet the Google font download fails; try -Dev.' }
    Pop-Location
}

# ---- 4. Start both servers in their own windows ------------------------------------------------
Step 'Starting the API on http://localhost:8000 and the app on http://localhost:3000'
$api = "Set-Location '$Root'; & '$venvPy' -m uvicorn backend.main:app --port 8000"
Start-Process powershell -ArgumentList '-NoExit', '-Command', $api -WindowStyle Normal
$web = if ($Dev) { 'npm run dev' } else { 'npm run start' }
Start-Process powershell -ArgumentList '-NoExit', '-Command', "Set-Location '$Root\frontend'; $web" -WindowStyle Normal

# Wait for the API, then open the browser.
for ($i = 0; $i -lt 60; $i++) {
    try { Invoke-RestMethod http://localhost:8000/health -TimeoutSec 2 | Out-Null; break } catch { Start-Sleep 1 }
}
Start-Sleep 3
Start-Process 'http://localhost:3000'
Write-Host "`nRunning. Close the two server windows to stop. API docs: http://localhost:8000/docs" -ForegroundColor Green
