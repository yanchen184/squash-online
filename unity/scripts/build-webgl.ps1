<#
.SYNOPSIS
  Builds the Unity project to unity/Build/WebGL from the command line.
.DESCRIPTION
  Runs WallRally.EditorTools.BuildWebGL.CommandLine in batch mode, then lists the output files.
  Exits with the editor's exit code (0 = success, 198 = no license).
#>
param(
    [string]$UnityPath = $(if ($env:UNITY_EXE) { $env:UNITY_EXE } else { 'C:\Program Files\Unity\Hub\Editor\6000.3.4f1\Editor\Unity.exe' }),
    [int]$TimeoutMinutes = 60
)

$ErrorActionPreference = 'Stop'

$projectPath = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$logDir = Join-Path $projectPath 'Logs'
$logFile = Join-Path $logDir 'build-webgl.log'
$outputDir = Join-Path $projectPath 'Build\WebGL'

if (-not (Test-Path -LiteralPath $UnityPath)) {
    [Console]::Error.WriteLine("Unity.exe not found: $UnityPath")
    exit 2
}
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

$arguments = @(
    '-batchmode',
    '-projectPath', "`"$projectPath`"",
    '-buildTarget', 'WebGL',
    '-executeMethod', 'WallRally.EditorTools.BuildWebGL.CommandLine',
    '-logFile', "`"$logFile`""
)

Write-Output "Building $projectPath -> $outputDir"
$started = Get-Date
$proc = Start-Process -FilePath $UnityPath -ArgumentList $arguments -PassThru -WindowStyle Hidden
if (-not $proc.WaitForExit($TimeoutMinutes * 60 * 1000)) {
    $proc.Kill()
    [Console]::Error.WriteLine("Build did not finish within $TimeoutMinutes min. Log: $logFile")
    exit 3
}
$exitCode = $proc.ExitCode
$elapsed = [int]((Get-Date) - $started).TotalSeconds

Write-Output "Exit code: $exitCode ($elapsed s). Log: $logFile"
Get-Content -LiteralPath $logFile | Where-Object { $_ -match '\[BuildWebGL\]|error CS|Build Failed|license' } |
    ForEach-Object { Write-Output "  $_" }

if ($exitCode -eq 0 -and (Test-Path -LiteralPath $outputDir)) {
    $files = Get-ChildItem -LiteralPath $outputDir -Recurse -File
    $files | Sort-Object Length -Descending |
        Format-Table @{ n = 'File'; e = { $_.FullName.Substring($outputDir.Length + 1) } },
                     @{ n = 'KiB'; e = { [math]::Round($_.Length / 1KB, 1) }; a = 'right' } -AutoSize |
        Out-String | Write-Output
    Write-Output ("Total: {0:N1} KiB" -f (($files | Measure-Object Length -Sum).Sum / 1KB))
}

exit $exitCode
