<#
.SYNOPSIS
  Reports whether the local Unity Editor has an active license.
.DESCRIPTION
  Starts the editor in batch mode with no project and quits. Exit code 0 means licensed;
  198 means no valid license. The script exits with the editor's exit code.
#>
param(
    [string]$UnityPath = $(if ($env:UNITY_EXE) { $env:UNITY_EXE } else { 'C:\Program Files\Unity\Hub\Editor\6000.3.4f1\Editor\Unity.exe' }),
    [int]$TimeoutSeconds = 300
)

$ErrorActionPreference = 'Stop'

if (-not (Test-Path -LiteralPath $UnityPath)) {
    [Console]::Error.WriteLine("Unity.exe not found: $UnityPath")
    exit 2
}

$logFile = Join-Path ([IO.Path]::GetTempPath()) "unity-license-check-$PID.log"
$proc = Start-Process -FilePath $UnityPath `
    -ArgumentList @('-batchmode', '-quit', '-nographics', '-logFile', "`"$logFile`"") `
    -PassThru -WindowStyle Hidden

if (-not $proc.WaitForExit($TimeoutSeconds * 1000)) {
    $proc.Kill()
    [Console]::Error.WriteLine("Unity did not exit within $TimeoutSeconds s. Log: $logFile")
    exit 3
}

$exitCode = $proc.ExitCode
$licenseLines = Get-Content -LiteralPath $logFile |
    Where-Object { $_ -match 'Licens|entitlement|valid Unity Editor license' } |
    Select-Object -Last 8

Write-Output "Unity: $UnityPath"
Write-Output "Exit code: $exitCode"
if ($exitCode -eq 0) {
    Write-Output 'License: ACTIVE'
} elseif ($exitCode -eq 198) {
    Write-Output 'License: MISSING (sign in to Unity Hub and activate a Personal license)'
} else {
    Write-Output 'License: UNKNOWN (see log)'
}
Write-Output "Log: $logFile"
$licenseLines | ForEach-Object { Write-Output "  $_" }

exit $exitCode
