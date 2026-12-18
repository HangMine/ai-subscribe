# KIKI Codex setup. Always verify the pinned binary before launching it.
[CmdletBinding()]
param(
    [ValidateSet('install','diagnose','repair','rotate','restore')]
    [string]$Action = 'install',
    [switch]$Account,
    [string]$SecretFile,
    [switch]$VerifyOnly
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$Pins = ConvertFrom-StringData @'
Release=v0.1.0
amd64=13b0c99aadad510f303c1a7274bd8c87e07295547122d289d0e0b5e0dd850c88
arm64=f4c8810cb1f6d46c6b8978c433994c84ae1b365fb4014207055892c4bf8c7099
'@
$Cpu = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
$Arch = $Cpu.ToLowerInvariant()
if ($Arch -notin @('arm64','amd64')) { throw 'Use 64-bit Windows.' }
$Name = "kiki-windows-$Arch.exe"
$TempFile = Join-Path ([IO.Path]::GetTempPath()) ("kiki-" + [guid]::NewGuid().ToString('N') + '.exe')
$Base = 'https://github.com/HangMine/ai-subscribe/releases/download/' + $Pins.Release
try {
    try {
        Invoke-WebRequest -UseBasicParsing -Uri "$Base/$Name" -OutFile $TempFile -TimeoutSec 120
    } catch {
        Invoke-WebRequest -UseBasicParsing -Uri "https://hangmine.github.io/ai-subscribe/codex/bin/$Name" -OutFile $TempFile -TimeoutSec 120
    }
    if ((Get-FileHash -LiteralPath $TempFile -Algorithm SHA256).Hash -ne $Pins[$Arch]) { throw 'KIKI checksum mismatch. Stopped.' }
    if ($VerifyOnly) { Write-Output 'Verified'; return }
    $Arguments = @('-action', $Action)
    if ($Account) { $Arguments += '-account' }
    if ($SecretFile) { $Arguments += @('-secret-file', $SecretFile) }
    [Console]::OutputEncoding = [Text.Encoding]::UTF8
    & $TempFile @Arguments
    if ($LASTEXITCODE -ne 0) { throw 'KIKI setup did not finish.' }
} finally {
    if (Test-Path -LiteralPath $TempFile) { Remove-Item -LiteralPath $TempFile -Force }
}
