param(
  [ValidatePattern('^[a-zA-Z0-9][a-zA-Z0-9_-]{0,49}$')]
  [string]$Snapshot = 'mobile-touch-final'
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$area = Join-Path $PSScriptRoot '.local'
$source = Join-Path $area $Snapshot
$manifest = Join-Path $area "$Snapshot-manifest.json"
if (!(Test-Path -LiteralPath $source)) {
  if ($Snapshot -eq 'baseline') { throw 'The archived baseline snapshot is unavailable' }
  $priorSnapshot = $env:NIPRAS_SNAPSHOT
  Push-Location $root
  try {
    $env:NIPRAS_SNAPSHOT = $Snapshot
    python (Join-Path $PSScriptRoot 'snapshot.py')
    if ($LASTEXITCODE) { throw 'Snapshot failed' }
  } finally {
    $env:NIPRAS_SNAPSHOT = $priorSnapshot
    Pop-Location
  }
}
if (!(Test-Path -LiteralPath $manifest)) { throw 'Snapshot manifest is unavailable' }

$suite = Join-Path $source 'tests/load'
New-Item -ItemType Directory -Force $suite | Out-Null
foreach ($name in 'fixture.mjs','fixture-server.mjs','ai-mock.mjs','mobile-touch.mjs','mobile-touch.config.mjs','mobile-touch.spec.mjs') {
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot $name) -Destination $suite
}
if (!$env:CHROME_PATH) { $env:CHROME_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe' }
if (!$env:NIPRAS_MONGOMS_MODULE) { $env:NIPRAS_MONGOMS_MODULE = (Resolve-Path (Join-Path $root '.local/refactor-tools/node_modules/mongodb-memory-server')).Path }
if (!$env:MONGOMS_SYSTEM_BINARY) { $env:MONGOMS_SYSTEM_BINARY = (Get-ChildItem (Join-Path $root '.local/refactor-tools/mongodb-binaries') -Filter *.exe | Select-Object -First 1).FullName }
$env:NIPRAS_VISUAL_TOOLS = Join-Path $area 'visual-tools'
$env:NIPRAS_SNAPSHOT_SHA256 = (Get-FileHash -LiteralPath $manifest).Hash
$stamp = [DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss-fff')
$env:NIPRAS_TOUCH_OUTPUT = Join-Path $area "touch-$Snapshot-$stamp"
New-Item -ItemType Directory -Force $env:NIPRAS_TOUCH_OUTPUT | Out-Null
foreach ($name in 'NIPRAS_BASE_PATH','NIPRAS_API_PROXY_TARGET','VITE_API_URL','VITE_API_BASE_URL') {
  Remove-Item -LiteralPath "Env:$name" -ErrorAction SilentlyContinue
}

Push-Location $source
try {
  if (!(Test-Path -LiteralPath 'dist/index.html')) {
    node node_modules/vite/bin/vite.js build
    if ($LASTEXITCODE) { throw 'Production build failed' }
  }
  python (Join-Path $PSScriptRoot 'monitor.py') (Join-Path $env:NIPRAS_TOUCH_OUTPUT 'host.jsonl') node tests/load/mobile-touch.mjs
  if ($LASTEXITCODE) { throw "Touch suite exited with code $LASTEXITCODE" }
} finally {
  Pop-Location
}
