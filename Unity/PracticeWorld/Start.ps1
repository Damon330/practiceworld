param([string]$Editor, [switch]$BuildPreview, [switch]$TestPreview)
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    node ../../tools/unity-export.mjs
    if ($LASTEXITCODE) { throw "Export failed" }
    node ../../tools/unity-export.mjs --check
    if ($LASTEXITCODE) { throw "Validation failed" }
    if (!$Editor) {
        $Editor = Get-ChildItem -Path "$env:ProgramFiles/Unity/Hub/Editor/6000.*/Editor/Unity.exe","D:/Unity/Hub/Editor/6000.*/Editor/Unity.exe","D:/6000.*/Editor/Unity.exe" -ErrorAction SilentlyContinue |
            Sort-Object LastWriteTime -Descending | Select-Object -First 1 -ExpandProperty FullName
    }
    if (!$Editor) { Write-Host 'Export verified. Open this folder in Unity Hub or supply -Editor with your Unity.exe path.'; return }
    $Editor = (Resolve-Path -LiteralPath $Editor).Path
    $arguments = @('-projectPath', ('"' + $PSScriptRoot + '"'))
    if ($BuildPreview -or $TestPreview) {
        if (Test-Path 'Temp/UnityLockfile') { throw 'Close the PracticeWorld editor before running a batch job.' }
    }
    if ($BuildPreview) {
        $arguments += @('-batchmode','-quit','-executeMethod','PracticeImporter.Build','-logFile',('"' + $PSScriptRoot + '/Import.log"'))
        $result = Start-Process -FilePath $Editor -ArgumentList $arguments -WindowStyle Hidden -Wait -PassThru
        if ($result.ExitCode) { throw 'Check Import.log for Unity errors.' }
    }
    if ($TestPreview) {
        $testArguments = @('-projectPath', ('"' + $PSScriptRoot + '"'), '-batchmode','-executeMethod','PracticeSmoke.Run','-logFile',('"' + $PSScriptRoot + '/Smoke.log"'))
        $result = Start-Process -FilePath $Editor -ArgumentList $testArguments -WindowStyle Hidden -Wait -PassThru
        if ($result.ExitCode -or !(Select-String -Path Smoke.log -SimpleMatch 'PRACTICE PASS:' -Quiet)) { throw 'Check Smoke.log for Play Mode errors.' }
        Write-Host 'Play Mode passed. Camera capture saved to Preview.png.'
    } elseif (!$BuildPreview) {
        $scene = Get-ChildItem -Path 'Assets/DataCentrePreview*.unity' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
        if ($scene) { $arguments += @('-openfile',('"' + $scene.FullName + '"')) }
        Start-Process -FilePath $Editor -ArgumentList $arguments
    }
} finally { Pop-Location }
