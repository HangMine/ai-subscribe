# Run in a disposable CODEX_HOME, with no GUI and no production endpoint.
param([Parameter(Mandatory)][int]$Port)
$ErrorActionPreference = 'Stop'
$rootPath = $env:CODEX_HOME
if ((Split-Path $rootPath -Leaf) -notlike 'kiki-fixture-*') { throw 'Need test home' }
. "$PSScriptRoot\..\codex\install.ps1" -Action diagnose
$gateway = "http://127.0.0.1:$Port/v1"
$path = Join-Path $rootPath 'config.toml'
$authFile = Join-Path $rootPath 'auth.json'
$keyFile = Join-Path $rootPath 'fake-key'
$SecretFile = $keyFile
$testKey = [IO.File]::ReadAllText($keyFile)
function Assert-Check([bool]$ok,[string]$why) { if (!$ok) { throw $why } }
function Confirm-KikiChange { }
function Get-ConfigText { return [IO.File]::ReadAllText($path) }
function Test-Run($mode) { $Action = $mode; Invoke-KikiSetup }
function Test-Failure($mode) {
    $bad = $false
    try { Test-Run $mode } catch { $bad = $true }
    Assert-Check $bad "Unexpected success for $mode"
}
if ($env:KIKI_DESKTOP_TEST -eq '1') {
    Assert-Check (!!(Find-CodexDesktop)) 'Desktop missing'
    Test-Run install
    Assert-Check ((Get-ConfigText).Contains($gateway)) 'Wrong endpoint'
    Test-Run diagnose
    # Fresh process, exactly the saved config, without the setup environment or a key variable.
    Invoke-DesktopCheck (Find-CodexDesktop) $rootPath -Probe
    Test-Run restore
    Assert-Check (![IO.File]::Exists($path)) 'New file left behind'
    return
}

function Find-CodexDesktop { return $null }
Test-Failure install
Assert-Check (!(Test-Path -LiteralPath $path)) 'Configuration changed before install'
function Find-CodexDesktop { return 'test-only' }
$script:probeMode = 'accept'
function Test-KikiConfig($cli,$candidate,$block) {
    Assert-Check (!$candidate.Contains($testKey)) 'Plaintext secret in TOML'
    Assert-Check ($candidate.Contains($gateway)) 'Wrong base_url'
    $helperArgs = ConvertFrom-Json -InputObject ([regex]::Match($block,'args = (.*)').Groups[1].Value)
    $raw = & $shell @helperArgs
    Assert-Check ($LASTEXITCODE -eq 0 -and $raw -ceq $testKey) 'DPAPI credential failed'
    if ($script:probeMode -eq 'reject') { throw 'Test failure' }
    if ($script:probeMode -eq 'concurrent') { [IO.File]::AppendAllText($path,"# new edit") }
}
[IO.File]::WriteAllText($authFile,'untouched')
$originalConfig = "model = 'gpt-5'`r`nmodel_provider = 'legacy' # keep`r`n[profiles.test]`r`nmodel_provider = 'other'"
[IO.File]::WriteAllText($path,$originalConfig)
Test-Run install
$data = Get-ConfigText
[IO.File]::WriteAllText($path,$data.Replace($gateway,'http://127.0.0.1:1/v1'))
Test-Failure restore
Test-Failure repair
Assert-Check ((Get-ConfigText).Contains('http://127.0.0.1:1/v1')) 'Overwrote edited provider'
[IO.File]::WriteAllText($path,$data)
Assert-Check ($data.StartsWith($selector) -and $data.Contains("model_provider = 'other'")) 'Selector'
Test-Run diagnose
$script:probeMode = 'reject'
Test-Failure rotate
Assert-Check ((Get-ConfigText) -ceq $data) 'Rotation failed to roll back'
$script:probeMode = 'accept'
$SecretFile = $null
Test-Run repair
$extra = "`n[projects.test]`ntrust_level = 'trusted'`n"
[IO.File]::AppendAllText($path,$extra)
Test-Run restore
Assert-Check ((Get-ConfigText) -ceq ($originalConfig+$extra)) 'Lost user edits'
Assert-Check ([IO.File]::ReadAllText($authFile) -ceq 'untouched') 'auth.json touched'
$SecretFile = $keyFile
$script:probeMode = 'concurrent'
Test-Failure install
Assert-Check ((Get-ConfigText).EndsWith('# new edit')) 'Concurrent edit lost'
[IO.File]::WriteAllText($path,'[model_providers.kiki_native]')
Test-Failure install
[IO.File]::WriteAllText($path,'prompt = """test"""')
Test-Failure install
Assert-Check (@(Get-ChildItem -LiteralPath $rootPath -Recurse -Filter 'key.dpapi').Count -eq 0) 'Credential leaked'
