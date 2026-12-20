param([string]$Project="D:\PracticeWorldQuest",
      [string]$Editor="D:\6000.7.0f1\Editor\Unity.exe")
$ErrorActionPreference="Stop"
$android=Join-Path (Split-Path $Editor) 'Data/PlaybackEngines/AndroidPlayer'
$tools=Get-ChildItem "$android/SDK/build-tools" -Directory | Sort-Object Name -Descending | Select-Object -First 1 -ExpandProperty FullName
$apk=Join-Path $Project 'Builds/PracticeWorld.apk'
if (!(Test-Path $apk)) {throw 'APK not found.'}
& "$android/OpenJDK/bin/java.exe" -jar "$tools/lib/apksigner.jar" verify --verbose $apk
if ($LASTEXITCODE) {throw 'APK signature verification failed.'}
$manifest=(& "$tools/aapt.exe" dump xmltree $apk AndroidManifest.xml) -join "`n"
if ($LASTEXITCODE) {throw 'Cannot read Android manifest.'}
foreach ($expected in @('site.practiceworld.datacentre','com.oculus.intent.category.VR','quest2','com.oculus.permission.HAND_TRACKING','android.permission.RECORD_AUDIO','android.intent.action.MAIN')) {
 if (!$manifest.Contains($expected)){throw "Missing Android manifest entry $expected"}
}
$zip=[IO.Compression.ZipFile]::OpenRead($apk)
try {
 $files=$zip.Entries.FullName
 foreach ($expected in @('lib/arm64-v8a/libunity.so','lib/arm64-v8a/libil2cpp.so','lib/arm64-v8a/libUnityOpenXR.so','lib/arm64-v8a/libwebrtc.so')) {
  if ($files -cnotcontains $expected) {throw "Missing APK file $expected"}
 }
 if ($files -cnotcontains 'assets/bin/Data/level0' -and $files -cnotcontains 'assets/bin/Data/data.unity3d') {
  throw 'Missing Unity scene data.'
 }
} finally {$zip.Dispose()}
Get-FileHash $apk
