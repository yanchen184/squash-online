<#
.SYNOPSIS
  Deploys unity/Build/WebGL to the squash-unity Cloudflare Worker (squash-unity.yanchen.app).
.DESCRIPTION
  Copies the build into unity/deploy/public, writes the current git commit to version.txt and runs wrangler deploy with the repo's pinned wrangler.
  Requires: scripts/build-webgl.ps1 has produced unity/Build/WebGL, and `npm ci` has been run at the repo root.
#>
$ErrorActionPreference = 'Stop'

$unityDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$repoRoot = (Resolve-Path (Join-Path $unityDir '..')).Path
$buildDir = Join-Path $unityDir 'Build\WebGL'
$deployDir = Join-Path $unityDir 'deploy'
$publicDir = Join-Path $deployDir 'public'
$wrangler = Join-Path $repoRoot 'node_modules\.bin\wrangler.cmd'

if (-not (Test-Path -LiteralPath (Join-Path $buildDir 'index.html'))) {
    [Console]::Error.WriteLine("No build at $buildDir. Run scripts/build-webgl.ps1 first.")
    exit 2
}
if (-not (Test-Path -LiteralPath $wrangler)) {
    [Console]::Error.WriteLine("wrangler not found at $wrangler. Run 'npm ci' in $repoRoot first.")
    exit 2
}

if (Test-Path -LiteralPath $publicDir) { Remove-Item -LiteralPath $publicDir -Recurse -Force }
Copy-Item -LiteralPath $buildDir -Destination $publicDir -Recurse
$sha = (git -C $repoRoot rev-parse HEAD).Trim()
[IO.File]::WriteAllText((Join-Path $publicDir 'version.txt'), $sha)

Push-Location $deployDir
try {
    & $wrangler deploy
    $exitCode = $LASTEXITCODE
} finally {
    Pop-Location
}
exit $exitCode
