param([ValidateRange(15,1440)][int]$OlderThanMinutes = 30)

$ErrorActionPreference = 'Stop'
$area = Join-Path $PSScriptRoot '.local'
if (!(Test-Path -LiteralPath $area)) { return }
$cutoff = [DateTime]::UtcNow.AddMinutes(-$OlderThanMinutes)
foreach ($snapshot in Get-ChildItem -LiteralPath $area -Directory) {
    if ($snapshot.Attributes -band [IO.FileAttributes]::ReparsePoint) { continue }
    $work = Join-Path $snapshot.FullName '.local/load-testing'
    if (!(Test-Path -LiteralPath $work)) { continue }
    foreach ($inputDirectory in Get-ChildItem -LiteralPath $work -Directory -Filter 'nipras-k6-*') {
        if (($inputDirectory.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
            $inputDirectory.LastWriteTimeUtc -ge $cutoff) { continue }
        foreach ($filename in 'input.json','summary.json') {
            $file = Join-Path $inputDirectory.FullName $filename
            if (Test-Path -LiteralPath $file -PathType Leaf) { Remove-Item -LiteralPath $file }
        }
        if (!(Get-ChildItem -LiteralPath $inputDirectory.FullName -Force)) {
            Remove-Item -LiteralPath $inputDirectory.FullName
        }
    }
}
