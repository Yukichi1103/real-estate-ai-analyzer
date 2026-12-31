param([switch]$Worker, [string]$Node)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -and !$Worker) {
    throw 'The test account launcher is for disposable GitHub-hosted runners only.'
}

Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class ReaToken {
    [DllImport("advapi32.dll", SetLastError=true)]
    static extern bool GetTokenInformation(IntPtr token,int info,IntPtr buffer,int length,out int needed);
    [DllImport("advapi32.dll")] static extern IntPtr GetSidSubAuthorityCount(IntPtr sid);
    [DllImport("advapi32.dll")] static extern IntPtr GetSidSubAuthority(IntPtr sid,int index);
    public static int Read(IntPtr token,int info) {
        int size;
        GetTokenInformation(token,info,IntPtr.Zero,0,out size);
        if(size<=0) throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
        IntPtr mem=Marshal.AllocHGlobal(size);
        try {
            if(!GetTokenInformation(token,info,mem,size,out size))
                throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
            if(info!=25) return Marshal.ReadInt32(mem);
            IntPtr sid=Marshal.ReadIntPtr(mem);
            int count=Marshal.ReadByte(GetSidSubAuthorityCount(sid));
            return Marshal.ReadInt32(GetSidSubAuthority(sid,count-1));
        } finally { Marshal.FreeHGlobal(mem); }
    }
}
"@
function Get-QaToken {
    $id = [Security.Principal.WindowsIdentity]::GetCurrent()
    $role = [Security.Principal.WindowsPrincipal]::new($id)
    [pscustomobject]@{
        Elevated = [ReaToken]::Read($id.Token,20) -ne 0
        ElevationType = [ReaToken]::Read($id.Token,18)
        IntegrityRid = [ReaToken]::Read($id.Token,25)
        EffectiveAdmin = $role.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
        AdminSidPresent = $id.Groups.Value -contains 'S-1-5-32-544'
        Session = (Get-Process -Id $PID).SessionId
    }
}
function Invoke-QaWorker {
    param([string]$NodePath)
    $token = Get-QaToken
    "QA token: $($token | ConvertTo-Json -Compress)"
    if ($token.Elevated -or $token.IntegrityRid -ge 12288 -or $token.EffectiveAdmin) {
        throw 'Windows QA requires a non-elevated token below high integrity.'
    }
    # The process token changes even if Start-Process inherits the runner's environment.
    $scratch = (New-Item -ItemType Directory -Force 'test-results/windows-desktop/.runtime-temp').FullName
    $env:TEMP = $scratch
    $env:TMP = $scratch
    foreach ($folder in @('LocalApplicationData','ApplicationData')) {
        $resolved = [Environment]::GetFolderPath([Environment+SpecialFolder]$folder)
        if (!$resolved) { throw "The QA user profile did not expose $folder." }
        if ($folder -eq 'LocalApplicationData') { $env:LOCALAPPDATA = $resolved }
        else { $env:APPDATA = $resolved }
    }
    $env:CI = 'true'
    $env:PSNativeCommandUseErrorActionPreference = $false
    & $NodePath scripts/test-windows-desktop.mjs windows-qa/RealEstateAIAnalyzer.exe
    exit $LASTEXITCODE
}

if ($Worker) { Invoke-QaWorker $Node }
$token = Get-QaToken
"Runner token: $($token | ConvertTo-Json -Compress)"
"EnableLUA: $(Get-ItemPropertyValue -LiteralPath 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System' -Name EnableLUA)"
$nodePath = (Get-Command node.exe).Source
if (!$token.Elevated -and $token.IntegrityRid -lt 12288 -and !$token.EffectiveAdmin) { Invoke-QaWorker $nodePath }

$output = (New-Item -ItemType Directory -Force 'test-results/windows-desktop').FullName
$accountName = 'reaqa' + [guid]::NewGuid().ToString('N').Substring(0,12)
$password = ConvertTo-SecureString ('Aa1!'+[guid]::NewGuid().ToString('N')) -AsPlainText -Force
$account = New-LocalUser -Name $accountName -Password $password
$child = $null
try {
    $sid = '*' + $account.SID.Value
    & icacls.exe $PWD.Path /grant "${sid}:(OI)(CI)RX" | Out-Null
    if ($LASTEXITCODE) { throw 'Could not grant the QA account workspace read access.' }
    & icacls.exe $output /grant "${sid}:(OI)(CI)M" | Out-Null
    if ($LASTEXITCODE) { throw 'Could not grant the QA account evidence-directory write access.' }
    $scope = New-Object System.Management.Automation.PSCredential("$env:COMPUTERNAME\$accountName",$password)
    $argv = '-NoProfile -NonInteractive -File "{0}" -Worker -Node "{1}"' -f $PSCommandPath,$nodePath
    $stdout=Join-Path $output 'runner.log'
    $stderr=Join-Path $output 'runner-errors.log'
    $child = Start-Process -FilePath (Get-Process -Id $PID).Path -ArgumentList $argv -Credential $scope -LoadUserProfile -WorkingDirectory $PWD.Path -RedirectStandardOutput $stdout -RedirectStandardError $stderr -PassThru
    if (!$child.WaitForExit(420000)) { throw 'The standard-user QA worker timed out.' }
    Get-Content -LiteralPath $stdout
    Get-Content -LiteralPath $stderr
    if ($child.ExitCode -ne 0) { throw "Standard-user QA worker exited with $($child.ExitCode)." }
} finally {
    if ($child -and !$child.HasExited) { & taskkill.exe /PID $child.Id /T /F | Out-Null }
    Remove-LocalUser -SID $account.SID
}
