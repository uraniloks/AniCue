#Requires -Version 5.1
<#
  .\build.ps1
  .\build.ps1 -Offline
  .\build.ps1 -Bootstrapper C:\path\MicrosoftEdgeWebview2Setup.exe -IsccPath C:\path\ISCC.exe

  Build the Windows x64 portable archive. If a signed WebView2 bootstrapper is
  supplied, also compile the Inno Setup installer. No publish or install step.
#>
[CmdletBinding()]
param(
    [switch]$Offline,
    [string]$Bootstrapper,
    [string]$IsccPath = 'ISCC.exe'
)

$ErrorActionPreference = 'Stop'
$triple = 'x86_64-pc-windows-gnu'
$cargoFlags = @('--locked')
if ($Offline) { $cargoFlags += '--offline' }
if ($Bootstrapper) {
    $bootstrap = (Get-Item -LiteralPath $Bootstrapper).FullName
    $signature = Get-AuthenticodeSignature -LiteralPath $bootstrap
    if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch '(^|, )O=Microsoft Corporation(,|$)') {
        throw 'Expected a Microsoft-signed WebView2 bootstrapper.'
    }
    $compiler = (Get-Command -Name $IsccPath -CommandType Application).Source
}

$previousEncoding = [Console]::OutputEncoding
Push-Location -LiteralPath $PSScriptRoot
try {
    [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
    & cargo build @cargoFlags --release --target $triple
    if ($LASTEXITCODE) { throw 'Cargo build failed.' }
    $metadata = & cargo metadata @cargoFlags --format-version 1 --filter-platform $triple
    if ($LASTEXITCODE) { throw 'Cannot locate the built program and WebView2 loader.' }
    $project = $metadata | ConvertFrom-Json
    $package = $project.packages | Where-Object name -eq 'anicue'
    $version = $package.version
    $webview = $project.packages | Where-Object name -eq 'webview2-com-sys'
    $loader = Join-Path (Split-Path -Parent $webview.manifest_path) 'x64\WebView2Loader.dll'
    $release = Join-Path $project.target_directory "$triple\release"
    $exe = Get-Item -LiteralPath (Join-Path $release 'anicue.exe')
    if ($exe.VersionInfo.ProductVersion -ne $version) { throw 'Check the version in app.rc.' }
    Copy-Item -LiteralPath $loader -Destination $release -Force

    # Never package a previous install, a local profile or untracked project files.
    $stage = Join-Path $project.target_directory ('package-' + [guid]::NewGuid().ToString('N'))
    $payload = Join-Path $stage 'payload'
    $out = Join-Path $PSScriptRoot 'dist'
    New-Item -ItemType Directory -Force -Path $payload,$out | Out-Null
    Copy-Item -LiteralPath $exe.FullName -Destination (Join-Path $payload 'AniCue.exe')
    Copy-Item -LiteralPath $loader,'README.md','LICENSE','THIRD_PARTY.md','PORTRAITS.txt' -Destination $payload
    Copy-Item -LiteralPath 'licenses' -Destination $payload -Recurse
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $level = [IO.Compression.CompressionLevel]::Optimal
    $vendor = Join-Path $PSScriptRoot 'vendor'
    [IO.Compression.ZipFile]::CreateFromDirectory($vendor, (Join-Path $payload 'licenses\components.zip'), $level, $true)
    $archive = Join-Path $stage "AniCue-$version-Portable-x64.zip"
    [IO.Compression.ZipFile]::CreateFromDirectory($payload, $archive, $level, $false)
    Copy-Item -LiteralPath $archive -Destination $out -Force
    Write-Output "Run: $($exe.FullName)"
    Write-Output "Portable: $out\AniCue-$version-Portable-x64.zip"

    if ($Bootstrapper) {
        $innoVersion = (Select-String -Path 'setup.iss' -Pattern '^AppVersion=(.+)$').Matches.Groups[1].Value
        if ($innoVersion -ne $version) { throw 'Check AppVersion in setup.iss.' }
        Copy-Item -LiteralPath 'setup.iss','app.ico' -Destination $stage
        Copy-Item -LiteralPath $bootstrap -Destination (Join-Path $stage 'MicrosoftEdgeWebview2Setup.exe')
        & $compiler /Q "/O$out" (Join-Path $stage 'setup.iss')
        if ($LASTEXITCODE) { throw 'Inno Setup compilation failed.' }
        Write-Output "Installer: $out\AniCue-Setup.exe"
    }
} finally {
    Pop-Location
    [Console]::OutputEncoding = $previousEncoding
}
