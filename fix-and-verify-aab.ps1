param(
    [string]$ProjectDir = "D:\RIFFILES\kalorisnap-app",
    [string]$AabPath = "",
    [switch]$ApplyFix,
    [switch]$Push
)

$ErrorActionPreference = "Stop"
Set-Location -Path $ProjectDir

$androidBuildWf = ".github\workflows\android-build.yml"
$buildAabWf     = ".github\workflows\build-aab.yml"

if ($ApplyFix) {
    Write-Host "=== 1. MENERAPKAN PERBAIKAN WORKFLOW ===" -ForegroundColor Cyan

    # Hindari android-build.yml bentrok / menghasilkan AAB unsigned saat push ke main
    if (Test-Path $androidBuildWf) {
        $abContent = Get-Content -Path $androidBuildWf -Raw
        $abUpdated = $abContent -replace "(?m)^(\s*push:\s*\r?\n(?:\s+branches:.*\r?\n)?(?:\s+-\s+.*\r?\n)*)", ""
        if ($abUpdated -ne $abContent) {
            Set-Content -Path $androidBuildWf -Value $abUpdated -Encoding UTF8
            Write-Host "[OK] Memperbarui pemicu push pada $androidBuildWf" -ForegroundColor Green
        }
    }

    # Pastikan KEYSTORE_FILE di build-aab.yml sesuai lokasi di dalam modul android/app
    if (Test-Path $buildAabWf) {
        $aabContent = Get-Content -Path $buildAabWf -Raw
        $aabUpdated = $aabContent -replace "KEYSTORE_FILE:\s*app/release-keystore\.jks", "KEYSTORE_FILE: release-keystore.jks"
        if ($aabUpdated -ne $aabContent) {
            Set-Content -Path $buildAabWf -Value $aabUpdated -Encoding UTF8
            Write-Host "[OK] Memperbarui KEYSTORE_FILE di $buildAabWf menjadi release-keystore.jks" -ForegroundColor Green
        }
    }
}

Write-Host "`n=== 2. STATUS GIT & DIFF ===" -ForegroundColor Cyan
git status -s
git diff .github\workflows\

if ($Push) {
    Write-Host "`n=== 3. COMMIT & PUSH KE ORIGIN MAIN ===" -ForegroundColor Cyan
    git add -A
    $staged = git diff --cached --name-only
    if ($staged) {
        git commit -m "fix: use signed build-aab workflow and fix release keystore path"
        git push origin main
        Write-Host "[OK] Push berhasil. Tunggu workflow build-aab.yml selesai di tab Actions." -ForegroundColor Green
    } else {
        Write-Host "[!] Tidak ada perubahan staged untuk di-commit." -ForegroundColor Yellow
    }
}

Write-Host "`n=== 4. VERIFIKASI FILE .aab ===" -ForegroundColor Cyan
if ([string]::IsNullOrWhiteSpace($AabPath)) {
    $latest = Get-ChildItem -Path $ProjectDir -Filter "*.aab" -Recurse -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if ($latest) { $AabPath = $latest.FullName }
}

if ([string]::IsNullOrWhiteSpace($AabPath) -or -not (Test-Path $AabPath)) {
    Write-Host "[!] File .aab belum ditemukan. Unduh & ekstrak artifact terbaru lalu jalankan dengan -AabPath." -ForegroundColor Yellow
    return
}

Write-Host "Memeriksa: $AabPath"
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::OpenRead($AabPath)
try {
    $sigFiles = $zip.Entries | Where-Object { $_.FullName -match "^META-INF/.*\.(SF|RSA|DSA|EC)$" }
    Write-Host "Jumlah berkas tanda tangan (.SF/.RSA/.DSA/.EC): $($sigFiles.Count)"
    if ($sigFiles.Count -gt 0) {
        $sigFiles | ForEach-Object { Write-Host "  - $($_.FullName)" -ForegroundColor Green }
    } else {
        Write-Host "  [GAGAL] File .aab masih UN-SIGNED." -ForegroundColor Red
    }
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
    & $signerExe -verify -verbose -certs "$AabPath"
}
