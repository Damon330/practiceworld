param([string]$Project="D:\PracticeWorldQuest",
      [string]$Editor="D:\6000.7.0f1\Editor\Unity.exe")
$ErrorActionPreference='Stop'
if (!(Test-Path "$Project/Assets/QuestDataCentre.unity")) {throw 'Build the scene before testing.'}
& "$PSScriptRoot/Prepare.ps1" -Project $Project
$log=Join-Path $Project 'QuestSmoke.log'
$arguments=@('-projectPath',('"' + $Project + '"'),'-batchmode','-buildTarget','Android','-executeMethod','QuestSmoke.Run','-logFile',('"' + $log + '"'))
$process=Start-Process $Editor -ArgumentList $arguments -WindowStyle Hidden -Wait -PassThru
if ($process.ExitCode -or !(Select-String -Path $log -SimpleMatch 'QUEST TEST PASS:' -Quiet)) {throw "See $log"}
Select-String -Path $log -SimpleMatch 'QUEST TEST PASS:'
