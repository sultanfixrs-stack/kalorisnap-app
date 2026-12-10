param(
    [string]$ProjectDir = "D:\RIFFILES\kalorisnap-app",
    [string]$AabPath = "",
    [switch]$Push
)

$ErrorActionPreference = "Stop"
Set-Location -Path $ProjectDir

Write-Host "=== 1. CEK FILE WORKFLOW & BUILD.GRADLE ===" -ForegroundColor Cyan
$workflows = Get-ChildItem -Path ".github\workflows" -Filter "*.yml" -ErrorAction SilentlyContinue
if (-not $workflows) {
    Write-Host "[!] Tidak ditemukan file workflow di .github\workflows" -ForegroundColor Red
} else {
    foreach ($wf in $workflows) {
        Write-Host "Workflow: $($wf.FullName)" -ForegroundColor Yellow
        Select-String -Path $wf.FullName -Pattern "keystore|KEYSTORE|SIGN|sign|bundleRelease|secrets\." -Context 1, 2 |
            ForEach-Object {
                Write-Host ("  [{0}] {1}" -f $_.LineNumber, $_.Line.Trim())
            }
    }
}

$gradlePath = "android\app\build.gradle"
if (-not (Test-Path $gradlePath)) {
    throw "File tidak ditemukan: $gradlePath"
}

Write-Host "`nKonfigurasi signing & buildTypes di $gradlePath :" -ForegroundColor Yellow
Select-String -Path $gradlePath -Pattern "signingConfigs|signingConfig|buildTypes|release|debug|KEYSTORE|storeFile|keyAlias" -Context 1, 3 |
    ForEach-Object {
        Write-Host ("  [{0}] {1}" -f $_.LineNumber, $_.Line.Trim())
    }

Write-Host "`n=== 2. CEK STATUS GIT ===" -ForegroundColor Cyan
git status -s

if ($Push) {
    Write-Host "`n=== 3. COMMIT & PUSH KE ORIGIN MAIN ===" -ForegroundColor Cyan
    git add -A
    $hasStaged = git diff --cached --name-only
    if ($hasStaged) {
        git commit -m "chore: update release build and signing workflow"
        git push origin main
        Write-Host "[OK] Push ke origin main selesai. Pantau tab Actions di GitHub." -ForegroundColor Green
    } else {
        Write-Host "[!] Tidak ada perubahan baru untuk di-commit." -ForegroundColor Yellow
    }
}

Write-Host "`n=== 4. VERIFIKASI FILE .aab ===" -ForegroundColor Cyan
if ([string]::IsNullOrWhiteSpace($AabPath)) {
    $latestAab = Get-ChildItem -Path $ProjectDir -Filter "*.aab" -Recurse -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTime -Descending |
        Select-Object -First 1
    if ($latestAab) {
        $AabPath = $latestAab.FullName
    }
}

if ([string]::IsNullOrWhiteSpace($AabPath) -or -not (Test-Path $AabPath)) {
    Write-Host "[!] File .aab belum ditemukan. Ekstrak artifact ke folder proyek lalu jalankan dengan -AabPath." -ForegroundColor Yellow
    return
}

Write-Host "Memeriksa: $AabPath"
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::OpenRead($AabPath)
try {
    $sigFiles = $zip.Entries | Where-Object { $_.FullName -match "^META-INF/.*\.(SF|RSA|DSA|EC)$" }
    $debugProbes = $zip.Entries | Where-Object { $_.FullName -like "*DebugProbesKt.bin" }

    Write-Host "Jumlah berkas tanda tangan (.SF/.RSA/.DSA/.EC): $($sigFiles.Count)"
    if ($sigFiles.Count -gt 0) {
        $sigFiles | ForEach-Object { Write-Host "  - $($_.FullName)" -ForegroundColor Green }
    } else {
        Write-Host "  [GAGAL] Tidak ada tanda tangan di META-INF/ (.aab masih UN-SIGNED)." -ForegroundColor Red
    }
    Write-Host "Terdapat DebugProbesKt.bin: $($debugProbes.Count -gt 0)"
} finally {
    $zip.Dispose()
}

$jarsigner = Get-Command jarsigner -ErrorAction SilentlyContinue
if (-not $jarsigner -and $env:JAVA_HOME) {
    $javaBin = Join-Path $env:JAVA_HOME "bin\jarsigner.exe"
    if (Test-Path $javaBin) { $jarsigner = Get-Item $javaBin }
}

if ($jarsigner) {
    $signerExe = if ($jarsigner.Source) { $jarsigner.Source } else { $jarsigner.FullName }
    Write-Host "`nMenjalankan jarsigner..." -ForegroundColor Cyan
    & $signerExe -verify -verbose -certs "$AabPath"
} else {
    Write-Host "[INFO] jarsigner.exe tidak ada di PATH / JAVA_HOME; pengecekan META-INF sudah selesai." -ForegroundColor Yellow
}
