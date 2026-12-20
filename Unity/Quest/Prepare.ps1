param([string]$Project="D:\PracticeWorldQuest")
$ErrorActionPreference="Stop"
$source=Join-Path $PSScriptRoot "../PracticeWorld"
if ((Test-Path $Project) -and !(Test-Path "$Project/.practice-build")) { throw "Choose a new staging directory." }
if (Test-Path "$Project/Temp/UnityLockfile") {
 try { [IO.File]::Open("$Project/Temp/UnityLockfile","Open","Read","None").Dispose() }
 catch {throw "Close the staged editor before preparing another build."}
}
New-Item -ItemType Directory -Force -Path $Project,"$Project/Packages","$Project/Assets","$Project/ProjectSettings" | Out-Null
Set-Content "$Project/.practice-build" "Generated from Unity/Quest"
node "$PSScriptRoot/../../tools/unity-export.mjs" --check
if ($LASTEXITCODE) {throw "Check the migration export."}
function Copy-QuestFile($from,$to) {
 if (!(Test-Path $to) -or (Get-FileHash $from).Hash -ne (Get-FileHash $to).Hash) {Copy-Item -LiteralPath $from -Destination $to -Force}
}
foreach ($file in Get-ChildItem "$source/Assets" -File) {Copy-QuestFile $file.FullName "$Project/Assets/$($file.Name)"}
foreach ($dir in @("$source/Assets/Generated","$PSScriptRoot/Assets")) {
 if (!(Test-Path $dir)) {continue}
 $base=if ($dir.EndsWith('Generated')) {Split-Path $dir} else {$dir}
 foreach ($file in Get-ChildItem $dir -Recurse -File) {
  $dest=Join-Path "$Project/Assets" ([IO.Path]::GetRelativePath($base, $file.FullName))
  New-Item -ItemType Directory -Force -Path (Split-Path $dest) | Out-Null
  Copy-QuestFile $file.FullName $dest
 }
}
foreach ($name in @("left.glb","right.glb","LICENSE.md")) {
 Copy-QuestFile "$PSScriptRoot/../../dist/assets/generic-hand/$name" "$Project/Assets/$name"
}
if (!(Test-Path "$Project/ProjectSettings/ProjectSettings.asset")) {
 Copy-Item "$source/ProjectSettings/*" "$Project/ProjectSettings/"
 $settings="$Project/ProjectSettings/ProjectSettings.asset"
 (Get-Content $settings -Raw).Replace("activeInputHandler: 0","activeInputHandler: 1").Replace("scriptingBackend: {}","scriptingBackend:`n    Android: 1") | Set-Content $settings -Encoding utf8
}
$packages=Get-Content "$source/Packages/manifest.json" -Raw | ConvertFrom-Json -AsHashtable
$packages.dependencies += @{
 'com.unity.xr.openxr'='1.19.0'
 'com.unity.xr.hands'='1.10.0'
 'com.unity.xr.management'='4.7.0'
 'com.unity.xr.interaction.toolkit'='3.7.0'
 'com.unity.modules.unitywebrequestaudio'='1.0.0'
 'com.unity.modules.jsonserialize'='1.0.0'
 'com.unity.modules.unitywebrequest'='1.0.0'
 'com.unity.inputsystem'='1.20.2'
 'com.unity.render-pipelines.universal'='17.7.0'
 'com.unity.webrtc'='3.0.0'
}
$packages | ConvertTo-Json | Set-Content "$Project/Packages/manifest.json" -Encoding utf8
node "$PSScriptRoot/lessons.mjs" "$Project/Assets/Resources"
if ($LASTEXITCODE) { throw "Lesson export failed" }
