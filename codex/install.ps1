# Release=v0.1.3
[CmdletBinding()]
param(
    [ValidateSet('install','repair','rotate','diagnose','restore')][string]$Action = 'install',
    [switch]$Account, [string]$SecretFile
)
$ErrorActionPreference = 'Stop'
# A parent agent running pwsh can prepend PowerShell 7 modules that Windows
# PowerShell cannot load. Use this process's built-in modules only.
$env:PSModulePath = "$PSHOME\Modules"
Import-Module "$PSHOME\Modules\Microsoft.PowerShell.Security\Microsoft.PowerShell.Security.psd1"
$utf8 = [Text.UTF8Encoding]::new($false,$true)
$gateway = 'https://transfer.ki-ki.app/v1'
$download = 'https://apps.microsoft.com/detail/9plm9xgg6vks'
$shell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$selector = 'model_provider = "kiki_native"'
$conflict = '配置已变更或存在冲突。请先检查 Codex 服务商设置，未覆盖配置。'
$reader = @'
$ErrorActionPreference = 'Stop'
try {
    if (-not [Console]::IsOutputRedirected) { exit 1 }
    $env:PSModulePath = "$PSHOME\Modules"
    Import-Module "$PSHOME\Modules\Microsoft.PowerShell.Security\Microsoft.PowerShell.Security.psd1"
    $cipher = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'key.dpapi'))
    $secret = ConvertTo-SecureString -String $cipher
    [Console]::WriteLine([Net.NetworkCredential]::new('', $secret).Password)
} catch { exit 1 }
'@

function Find-CodexDesktop {
    $pkg = Get-AppxPackage -Name OpenAI.Codex | Where-Object PackageFamilyName -eq 'OpenAI.Codex_2p2nqsd0c76g0' | Select-Object -First 1
    if ($pkg) {
        $path = Join-Path $pkg.InstallLocation 'app\resources\codex.exe'
        if ([IO.File]::Exists($path)) { return $path }
    }
}

function Confirm-KikiChange([string]$message) {
    Add-Type -AssemblyName PresentationFramework
    if ([Windows.MessageBox]::Show($message,'KIKI / Codex','YesNo','Question','No') -ne 'Yes') { throw '已取消。' }
}

function Read-KikiSecret {
    if ($SecretFile) {
        $plain = [IO.File]::ReadAllText($SecretFile,$utf8).Trim()
        if (!$plain) { throw '私密输入为空，已停止。' }
        return ConvertTo-SecureString -String $plain -AsPlainText -Force
    }
    if ($Account) { Start-Process 'https://transfer.ki-ki.app/' }
    Add-Type -AssemblyName PresentationFramework
    $window = [Windows.Window]::new()
    $window.Title = 'KIKI / Codex'
    $window.WindowStartupLocation = 'CenterScreen'
    $window.SizeToContent = 'WidthAndHeight'
    $window.ResizeMode = 'NoResize'
    $panel = [Windows.Controls.StackPanel]::new()
    $panel.Margin = 24
    $window.Content = $panel
    $label = [Windows.Controls.TextBlock]::new()
    $label.Text = '请粘贴 KIKI API Key。密钥由当前 Windows 账户加密保存。'
    $field = [Windows.Controls.PasswordBox]::new()
    $field.Margin = '0,14,0,14'
    $field.Padding = 7
    $field.MaxLength = 2048
    $ok = [Windows.Controls.Button]::new()
    $ok.Content = '验证并配置 Codex'
    $ok.Padding = 7
    $ok.IsDefault = $true
    $ok.Add_Click({ $window.DialogResult = $true })
    foreach ($item in @($label,$field,$ok)) { [void]$panel.Children.Add($item) }
    $window.Add_ContentRendered({ [void]$field.Focus() })
    if (!$window.ShowDialog() -or !$field.SecurePassword.Length) { throw '已取消。' }
    return $field.SecurePassword
}

function Get-KikiBlock($dir) {
    $command = ConvertTo-Json -Compress -InputObject $shell
    $argsJson = ConvertTo-Json -Compress -InputObject @('-NoProfile','-NonInteractive','-WindowStyle','Hidden','-File',(Join-Path $dir 'credential.ps1'))
    return @"
# >>> KIKI native $(Split-Path $dir -Leaf)
[model_providers.kiki_native]
name = "KIKI"
base_url = "$gateway"
wire_api = "responses"
requires_openai_auth = false
[model_providers.kiki_native.auth]
command = $command
args = $argsJson
timeout_ms = 15000
refresh_interval_ms = 300000
# <<< KIKI native
"@
}

# Only edit a simple root selector. Let the desktop's TOML parser check the candidate.
function Set-KikiProvider([string]$text) {
    if ($text -match '"""|''{3}|kiki_native|# KIKI previous:|# >>> KIKI native') { throw $conflict }
    $at = [regex]::Match($text,'(?m)^[ \t]*\[')
    $root = if ($at.Success) { $text.Substring(0,$at.Index) } else { $text }
    if ($root -match '(?m)^[ \t]*["'']?(profile|model_catalog_json)["'']?\s*=') { throw $conflict }
    $match = [regex]::Match($root,'(?m)^[ \t]*["'']?model_provider["'']?[ \t]*=[^\r\n]*')
    if ($match.Success) {
        if ($match.Value -notmatch '=[ \t]*("[^"]*"|''[^'']*'')[ \t]*(#.*)?$') { throw $conflict }
        $text = $text.Insert($match.Index,'# KIKI previous: ')
    }
    return $selector + "`n" + $text
}

function Get-KikiOriginal([string]$text,$dir) {
    $block = "`n" + (Get-KikiBlock $dir) + "`n"
    if (!$text.StartsWith($selector + "`n") -or !$text.Contains($block)) { throw $conflict }
    $clean = $text.Substring($selector.Length + 1).Replace($block,'')
    if ($clean -match 'kiki_native|# >>> KIKI native') { throw $conflict }
    return [regex]::Replace($clean,'(?m)^# KIKI previous: ','')
}

function Invoke-DesktopCheck($cli,$dir,[switch]$Probe) {
    $start = [Diagnostics.ProcessStartInfo]::new()
    $start.FileName = $cli
    $start.WorkingDirectory = $dir
    $start.UseShellExecute = $false
    $start.CreateNoWindow = $true
    $start.RedirectStandardInput = $true
    $start.RedirectStandardOutput = $true
    $start.RedirectStandardError = $true
    $start.EnvironmentVariables.Clear()
    foreach ($name in 'SystemRoot','WINDIR','PATH','PATHEXT','LOCALAPPDATA','APPDATA','USERPROFILE','HOME','TMP','TEMP','HTTPS_PROXY','HTTP_PROXY','NO_PROXY','ALL_PROXY','SSL_CERT_FILE') {
        $value = [Environment]::GetEnvironmentVariable($name)
        if ($value) { $start.EnvironmentVariables[$name] = $value }
    }
    $start.EnvironmentVariables['CODEX_HOME'] = $dir
    $start.Arguments = 'app-server --print-startup-config'
    if ($Probe) {
        $start.Arguments = 'exec --ephemeral --json --skip-git-repo-check --ignore-rules --sandbox read-only -c features.shell_tool=false -c features.multi_agent=false -c web_search=\"disabled\" "Do not use any tools. Reply only OK."'
    }
    $p = [Diagnostics.Process]::Start($start)
    try {
        $p.StandardInput.Close()
        $output = $p.StandardOutput.ReadToEndAsync()
        $errors = $p.StandardError.ReadToEndAsync()
        if (!$p.WaitForExit(90000)) { $p.Kill(); throw 'Codex 检查超时。请检查网络和客户端版本。' }
        if (!$output.Wait(5000) -or !$errors.Wait(5000)) { throw 'Codex 检查未完成。' }
        if (!$Probe) {
            if ($p.ExitCode -ne 0) { throw 'Codex 无法加载配置。请检查 TOML 或更新桌面应用。' }
            return
        }
        $reply = $false
        $done = $false
        foreach ($line in ($output.Result -split "`n")) {
            if (!$line.StartsWith('{')) { continue }
            $eventData = ConvertFrom-Json -InputObject $line
            if ($eventData.type -eq 'item.completed' -and $eventData.item.type -eq 'agent_message' -and $eventData.item.text.Trim()) { $reply = $true }
            if ($eventData.type -eq 'turn.completed') { $done = $true }
        }
        if ($p.ExitCode -ne 0 -or !$reply -or !$done) {
            $detail = $output.Result + $errors.Result
            if ($detail -match '401|invalid_api_key') { throw 'Key 无效或已过期，请更换 Key。' }
            if ($detail -match '403|402|429|insufficient_quota') { throw '请检查 KIKI 权限、额度和限流。' }
            if ($detail -match 'credential command|auth command|failed to execute') { throw 'Codex 无法读取本机密钥。请检查脚本权限或联系管理员。' }
            throw '未能验证 GPT 回复。请检查网络、模型权限和桌面版兼容性。'
        }
    } finally { $p.Dispose() }
}

function Test-KikiConfig($cli,$candidate,$block) {
    $tmp = [IO.Directory]::CreateDirectory((Join-Path ([IO.Path]::GetTempPath()) ('kiki-' + [guid]::NewGuid()))).FullName
    try {
        $file = Join-Path $tmp 'config.toml'
        [IO.File]::WriteAllText($file,$candidate,$utf8)
        Invoke-DesktopCheck $cli $tmp
        # Never run the user's hooks, MCP entries or project instructions in the probe.
        $root = ($candidate -split '(?m)^[ \t]*\[',2)[0]
        $prefs = [regex]::Matches($root,'(?m)^[ \t]*(model|model_reasoning_effort)[ \t]*=[ \t]*("[\w.-]+"|''[\w.-]+'')[ \t]*(?:#.*)?\r?$')
        $probe = $selector + "`n"
        foreach ($m in $prefs) { $probe += $m.Value + "`n" }
        $probe += $block.Replace('wire_api =',("request_max_retries = 0" + "`n" + "stream_max_retries = 0" + "`n" + "wire_api ="))
        [IO.File]::WriteAllText($file,$probe,$utf8)
        Invoke-DesktopCheck $cli $tmp -Probe
    } finally { [IO.Directory]::Delete($tmp,$true) }
}

function Get-ConfigHash($file) {
    if (![IO.File]::Exists($file)) { return 'missing' }
    $sha = [Security.Cryptography.SHA256]::Create()
    try { return [BitConverter]::ToString($sha.ComputeHash([IO.File]::ReadAllBytes($file))).Replace('-','') }
    finally { $sha.Dispose() }
}

function Save-KikiConfig($file,$hash,$text,[bool]$remove) {
    $pending = "$file.$([guid]::NewGuid()).tmp"
    try {
        [IO.File]::WriteAllText($pending,$text,$utf8)
        if ((Get-ConfigHash $file) -ne $hash) { throw $conflict }
        if ($remove) { [IO.File]::Delete($file) }
        elseif ($hash -eq 'missing') { [IO.File]::Move($pending,$file) }
        else { [IO.File]::Replace($pending,$file,"$pending.bak") }
    } finally {
        [IO.File]::Delete($pending)
        [IO.File]::Delete("$pending.bak")
    }
}

function Invoke-KikiSetup {
    $homeDir = if ($env:CODEX_HOME) { $env:CODEX_HOME } else { Join-Path $HOME '.codex' }
    if ($homeDir -notmatch '^[a-zA-Z]:[\\/]') { throw '请使用本机 Codex 的绝对配置路径。' }
    $homeDir = [IO.Path]::GetFullPath($homeDir)
    $base = Join-Path $homeDir 'ai-subscribe\native'
    $file = Join-Path $homeDir 'config.toml'
    foreach ($path in @($homeDir,(Join-Path $homeDir 'ai-subscribe'),$base,$file)) {
        if ((Test-Path -LiteralPath $path) -and ((Get-Item -Force -LiteralPath $path).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw $conflict }
    }
    if ($Action -ne 'restore') {
        $cli = Find-CodexDesktop
        if (!$cli) { throw "未检测到官方 Codex 桌面版。请从 Microsoft Store 安装或更新，完全退出后再继续。$download" }
    }
    $hash = Get-ConfigHash $file
    $text = if ($hash -eq 'missing') { '' } else { [IO.File]::ReadAllText($file,$utf8) }
    $original = $text
    $oldDir = $null
    if ($text -cmatch '(?m)^# >>> KIKI native ([a-f0-9]{32})$') {
        $oldDir = Join-Path $base $Matches[1]
        if ((Get-Item -LiteralPath $oldDir -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw $conflict }
        $original = Get-KikiOriginal $text $oldDir
        $oldKey = Join-Path $oldDir 'key.dpapi'
        $oldReader = Join-Path $oldDir 'credential.ps1'
    }
    if ($Action -eq 'restore') {
        if (!$oldDir) { throw '没有可恢复的 KIKI 原生脚本配置。' }
        Confirm-KikiChange '请先退出 Codex。恢复之前的服务商，并删除本次保存的加密 Key？'
        $remove = !$original -and [IO.File]::Exists((Join-Path $oldDir 'no-config'))
        Save-KikiConfig $file $hash $original $remove
        try { [IO.File]::Delete($oldKey) } catch { throw '已恢复原配置，但旧凭据未能移除。' }
        Write-Output '已恢复原配置。'
        return
    }
    if ($Action -eq 'diagnose') {
        if (!$oldDir -or ![IO.File]::Exists($oldKey) -or ![IO.File]::Exists($oldReader) -or [IO.File]::ReadAllText($oldReader) -cne $reader) {
            throw '未配置或凭据文件异常，请执行配置或修复。'
        }
        $secret = ConvertTo-SecureString -String ([IO.File]::ReadAllText($oldKey))
        if (!$secret.Length) { throw '凭据不可用，请更换 Key。' }
        Write-Output '已检测到 Codex、KIKI 服务地址和本机凭据。未发送请求。'
        return
    }
    $selected = Set-KikiProvider $original
    Confirm-KikiChange '请完全退出 Codex。将默认服务商切换到 transfer.ki-ki.app，之后模型请求可能包含项目内容。现在验证一次 GPT 回复，可能产生少量费用。继续吗？'
    $dir = Join-Path $base ([guid]::NewGuid().ToString('N'))
    [void][IO.Directory]::CreateDirectory($dir)
    $saved = $false
    try {
        $block = Get-KikiBlock $dir
        $candidate = $selected + "`n" + $block + "`n"
        $cipher = $null
        if ($oldDir -and $Action -ne 'rotate' -and !$Account -and !$SecretFile -and [IO.File]::Exists($oldKey)) {
            $cipher = [IO.File]::ReadAllText($oldKey)
        }
        if (!$cipher) {
            $secret = Read-KikiSecret
            $cipher = ConvertFrom-SecureString -SecureString $secret
        }
        [IO.File]::WriteAllText((Join-Path $dir 'key.dpapi'),$cipher,$utf8)
        [IO.File]::WriteAllText((Join-Path $dir 'credential.ps1'),$reader,$utf8)
        Test-KikiConfig $cli $candidate $block
        if ($hash -ne 'missing') { [IO.File]::Copy($file,(Join-Path $dir 'before.toml')) }
        if ($hash -eq 'missing' -or ($oldDir -and [IO.File]::Exists((Join-Path $oldDir 'no-config')))) {
            [IO.File]::WriteAllText((Join-Path $dir 'no-config'),'')
        }
        Save-KikiConfig $file $hash $candidate $false
        $saved = $true
    } finally {
        if (!$saved) { [IO.Directory]::Delete($dir,$true) }
    }
    if ($oldDir) {
        try { [IO.File]::Delete($oldKey) } catch { throw '已切换服务商，但旧凭据未能移除。' }
    }
    Write-Output '✅ Codex 已配置成功。'
}

if ($MyInvocation.InvocationName -ne '.') {
    if ([Console]::IsOutputRedirected) { [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false) }
    try { Invoke-KikiSetup }
    catch {
        if ($_.Exception -is [Management.Automation.RuntimeException] -and $_.FullyQualifiedErrorId -eq $_.Exception.Message) {
            [Console]::Error.WriteLine($_.Exception.Message)
        } else { [Console]::Error.WriteLine('操作未完成。请检查本机脚本权限、Codex 版本及配置目录，勿关闭安全保护。') }
        exit 1
    }
}
