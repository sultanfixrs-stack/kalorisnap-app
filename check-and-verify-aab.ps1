param(
[string]$ProjectDir = "D:\RIFFILES\kalorisnap-app",
[string]$AabPath = ""
)

$ErrorActionPreference = "Stop"
Set-Location -Path $ProjectDir

Write-Host "=== 1. GIT STATUS & COMMIT TERBARU ===" -ForegroundColor Cyan
git status -s
git log -n 3 --oneline

Write-Host "`n=== 2. SIGNING DI android\app\build.gradle ===" -ForegroundColor Cyan
Select-String -Path "android\app\build.gradle" -Pattern "signingConfigs|signingConfig|KEYSTORE|storeFile|storePassword|keyAlias|keyPassword|buildTypes" -Context 2,4 |
ForEach-Object {
    Write-Host ("[{0}:{1}] {2}" -f $_.Path, $_.LineNumber, $_.Line)
    if ($_.Context.PreContext) { $_.Context.PreContext | ForEach-Object { Write-Host "  - $_" } }
    if ($_.Context.PostContext) { $_.Context.PostContext | ForEach-Object { Write-Host "  + $_" } }
}

Write-Host "`n=== 3. CEK FILE .aab ===" -ForegroundColor Cyan
if ([string]::IsNullOrWhiteSpace($AabPath)) {
$latest = Get-ChildItem -Path $ProjectDir -Filter "*.aab" -Recurse -ErrorAction SilentlyContinue |
    Sort-Object LastWriteTime -Descending | Select-Object -First 1
if ($latest) { $AabPath = $latest.FullName }
}

if (-not $AabPath -or -not (Test-Path $AabPath)) {
Write-Host "File .aab belum ditemukan. Jalankan lagi dengan parameter -AabPath ke file .aab hasil ekstrak artifact." -ForegroundColor Yellow
return
}

Write-Host "File yang dicek: $AabPath"
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::OpenRead($AabPath)
try {
$metaEntries = $zip.Entries | Where-Object { $_.FullName -like "META-INF/*" }
$sigEntries  = $zip.Entries | Where-Object { $_.FullName -match "^META-INF/.*\.(SF|RSA|DSA|EC)$" }
$debugProbes = $zip.Entries | Where-Object { $_.FullName -like "*DebugProbesKt.bin" }

Write-Host "Jumlah entri META-INF/* : $($metaEntries.Count)"
Write-Host "Jumlah file tanda tangan (.SF/.RSA/.DSA/.EC): $($sigEntries.Count)"
$sigEntries | ForEach-Object { Write-Host "  - $($_.FullName)" }
Write-Host "Terdapat DebugProbesKt.bin: $($debugProbes.Count -gt 0)"
} finally {
$zip.Dispose()
}

$jarsignerCmd = Get-Command jarsigner -ErrorAction SilentlyContinue
if (-not $jarsignerCmd -and $env:JAVA_HOME) {
$candidate = Join-Path $env:JAVA_HOME "bin\jarsigner.exe"
if (Test-Path $candidate) { $jarsignerCmd = Get-Item $candidate }
}

if ($jarsignerCmd) {
$exePath = if ($jarsignerCmd.Source) { $jarsignerCmd.Source } else { $jarsignerCmd.FullName }
& $exePath -verify -verbose -certs "$AabPath"
} else {
Write-Host "jarsigner.exe tidak ada di PATH / JAVA_HOME." -ForegroundColor Yellow
}
