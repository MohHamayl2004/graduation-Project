param(
  [ValidateSet('all','login','normal','browser','resilience','gradual','local-model','visual','capacity','soak','route-profile','school-login','failure-recovery','real-media')]
  [string]$Mode = 'all'
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$area = Join-Path $PSScriptRoot '.local'
$name = if ($env:NIPRAS_SNAPSHOT) { $env:NIPRAS_SNAPSHOT } else { 'baseline' }
if ($name -notmatch '^[a-zA-Z0-9][a-zA-Z0-9_-]{0,49}$') { throw 'Use a simple snapshot name' }
$snapshot = Join-Path $area $name
$manifest = Join-Path $area "$name-manifest.json"
if ((Test-Path -LiteralPath $snapshot) -and !(Test-Path -LiteralPath $manifest)) {
  throw 'This snapshot is incomplete. Choose a new NIPRAS_SNAPSHOT name.'
}
if (!(Test-Path -LiteralPath $snapshot)) {
  Push-Location $root
  try { python (Join-Path $PSScriptRoot 'snapshot.py'); if ($LASTEXITCODE) { throw 'Snapshot failed' } }
  finally { Pop-Location }
}
$destination = Join-Path $snapshot 'tests/load'
New-Item -ItemType Directory -Force $destination | Out-Null
Get-ChildItem -LiteralPath $PSScriptRoot -File | Copy-Item -Destination $destination
if (!$env:NIPRAS_MONGOMS_MODULE) { $env:NIPRAS_MONGOMS_MODULE = (Resolve-Path (Join-Path $root '.local/refactor-tools/node_modules/mongodb-memory-server')).Path }
if (!$env:MONGOMS_SYSTEM_BINARY) { $env:MONGOMS_SYSTEM_BINARY = (Get-ChildItem (Join-Path $root '.local/refactor-tools/mongodb-binaries') -Filter *.exe | Select-Object -First 1).FullName }
if (!$env:NIPRAS_K6_PATH) { $env:NIPRAS_K6_PATH = (Get-ChildItem (Join-Path $root '.local/refactor-tools/k6') -Filter k6.exe -Recurse | Select-Object -First 1).FullName }
$env:NIPRAS_SNAPSHOT_SHA256 = (Get-FileHash -LiteralPath $manifest).Hash
$stamp = [DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss-fff')
Push-Location $snapshot
try {
  $command = switch ($Mode) {
    visual { @('node','tests/load/visual.mjs') }
    browser { @('node','tests/load/browser.mjs') }
    resilience { @('node','tests/load/resilience.mjs') }
    local-model { @('node','tests/load/local-model.mjs') }
    'route-profile' { @('node','tests/load/route-profile.mjs') }
    'school-login' { @('node','tests/load/route-profile.mjs','school') }
    'failure-recovery' { @('node','tests/load/failure-recovery.mjs') }
    'real-media' { @('node','tests/load/real-media.mjs') }
    default { @('node','tests/load/api.mjs',$Mode) }
  }
  if ($Mode -in @('browser','visual')) {
    if (!$env:CHROME_PATH) { $env:CHROME_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe' }
    $env:NIPRAS_BROWSER_BUILD = Join-Path $snapshot 'dist'
    foreach ($name in @('NIPRAS_BASE_PATH','NIPRAS_API_PROXY_TARGET','VITE_API_URL','VITE_API_BASE_URL')) {
      Remove-Item -LiteralPath "Env:$name" -ErrorAction SilentlyContinue
    }
    if (!(Test-Path -LiteralPath (Join-Path $snapshot 'dist/index.html'))) {
      node node_modules/vite/bin/vite.js build
      if ($LASTEXITCODE) { throw 'Production build failed' }
    }
  }
  if ($Mode -eq 'visual') {
    Add-Type -AssemblyName System.Windows.Forms
    $screen = [Windows.Forms.Screen]::PrimaryScreen.WorkingArea
    $env:NIPRAS_VISUAL_SCREEN = "$($screen.X),$($screen.Y),$($screen.Width),$($screen.Height)"
    $env:NIPRAS_VISUAL_TOOLS = Join-Path $area 'visual-tools'
    $env:NIPRAS_VISUAL_OUTPUT = Join-Path $area "visual-$stamp"
    New-Item -ItemType Directory -Force $env:NIPRAS_VISUAL_OUTPUT | Out-Null
  }
  python (Join-Path $PSScriptRoot 'monitor.py') (Join-Path $area "$Mode-$stamp-host.jsonl") @command
  if ($LASTEXITCODE) { throw "Benchmark $Mode exited with code $LASTEXITCODE" }
} finally { Pop-Location }
