param([Parameter(Mandatory)][int]$ProcessId)
$ErrorActionPreference='Stop'
try {
    Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
    $app = Get-Process -Id $ProcessId
    if (!$app.MainWindowHandle) { 'Windows UIA: no main window.'; exit 0 }
    $window = [Windows.Automation.AutomationElement]::FromHandle($app.MainWindowHandle)
    $condition = [Windows.Automation.PropertyCondition]::new(
        [Windows.Automation.AutomationElement]::NameProperty,'顧客別投資シミュレーター')
    $element = $window.FindFirst([Windows.Automation.TreeScope]::Descendants,$condition)
    "Windows UIA: main window present; simulator heading present: $($null -ne $element)."
} catch {
    "Windows UIA probe unavailable: $($_.Exception.GetType().Name)"
}
