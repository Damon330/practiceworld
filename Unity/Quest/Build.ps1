param([string]$Project="D:\PracticeWorldQuest",
      [string]$Editor="D:\6000.7.0f1\Editor\Unity.exe",
      [switch]$SceneOnly)
$ErrorActionPreference='Stop'
if (!(Test-Path -LiteralPath $Editor)) {throw "Set -Editor to your Unity 6.7 executable."}
& "$PSScriptRoot/Prepare.ps1" -Project $Project
$method=if ($SceneOnly) {'QuestBuild.Prepare'} else {'QuestBuild.Build'}
$log=Join-Path $Project 'AndroidBuild.log'
$argsList=@('-projectPath',('"' + $Project + '"'),'-batchmode','-buildTarget','Android','-quit','-executeMethod',$method,'-logFile',('"' + $log + '"'))
$process=Start-Process $Editor -ArgumentList $argsList -WindowStyle Hidden -PassThru -Wait
if ($process.ExitCode -or !(Select-String -Path $log -SimpleMatch 'Quest scene ready:' -Quiet)) {
    throw "Unity failed. See $log"
}
if (!$SceneOnly) {
    & "$PSScriptRoot/Verify.ps1" -Project $Project -Editor $Editor
    Get-Item "$Project/Builds/PracticeWorld.apk" | Select-Object FullName,Length,LastWriteTime
}
