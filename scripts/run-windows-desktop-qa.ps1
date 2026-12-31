param([switch]$Worker, [string]$Node)
$ErrorActionPreference = 'Stop'
$path = Join-Path $PWD 'test-results/windows-desktop'
New-Item -ItemType Directory -Force -Path $path | Out-Null
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
$elevated = $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$log = Join-Path $path 'runner.log'
$done = Join-Path $path 'runner-exit.txt'

if ($Worker) {
    $status = 1
    try {
        "WebView2 QA elevated token: $elevated" | Set-Content -LiteralPath $log
        if ($elevated) { throw 'The interactive QA task was not launched with a limited token.' }
        $env:CI = 'true'
        $env:PSNativeCommandUseErrorActionPreference = $false
        & $Node scripts/test-windows-desktop.mjs windows-qa/RealEstateAIAnalyzer.exe *>> $log
        $status = $LASTEXITCODE
    } catch {
        $_ | Out-String | Add-Content -LiteralPath $log
    } finally {
        [IO.File]::WriteAllText($done,[string]$status)
    }
    exit $status
}

Write-Output "Windows workflow elevated token: $elevated"
if (!$elevated) {
    node scripts/test-windows-desktop.mjs windows-qa/RealEstateAIAnalyzer.exe
    exit $LASTEXITCODE
}
$task = 'REA-WebViewQA-' + [guid]::NewGuid()
$workerPath = (Resolve-Path -LiteralPath $PSCommandPath).Path
$nodeCommand = (Get-Command node.exe).Source
$shellPath = (Get-Process -Id $PID).Path
$action = New-ScheduledTaskAction -Execute $shellPath -Argument ('-NoProfile -NonInteractive -File "{0}" -Worker -Node "{1}"' -f $workerPath,$nodeCommand) -WorkingDirectory $PWD.Path
$user = New-ScheduledTaskPrincipal -UserId $identity.Name -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $task -Action $action -Principal $user | Out-Null
try {
    Start-ScheduledTask -TaskName $task
    $deadline = (Get-Date).AddMinutes(7)
    while (!(Test-Path -LiteralPath $done) -and (Get-Date) -lt $deadline) { Start-Sleep -Seconds 2 }
    if (Test-Path -LiteralPath $log) { Get-Content -LiteralPath $log }
    if (!(Test-Path -LiteralPath $done)) {
        Get-ScheduledTaskInfo -TaskName $task | Format-List LastRunTime,LastTaskResult
        throw 'The limited interactive QA worker did not return a result.'
    }
    exit [int](Get-Content -LiteralPath $done -Raw)
} finally {
    Stop-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue
    Unregister-ScheduledTask -TaskName $task -Confirm:$false
}
