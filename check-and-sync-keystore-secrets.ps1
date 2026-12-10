param(
    [Parameter(Mandatory = $true)]
    [string]$KeystorePath,
    [string]$Repo = "sultanfixrs-stack/kalorisnap-app",
    [string]$KeyAlias = "",
    [switch]$SyncToGitHub
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path -LiteralPath $KeystorePath)) {
    throw "File keystore tidak ditemukan: $KeystorePath"
}

$rawBytes = [System.IO.File]::ReadAllBytes((Resolve-Path -LiteralPath $KeystorePath).Path)
if ($rawBytes.Length -le 0) {
    throw "File keystore kosong (0 byte)."
}

$base64Str = [System.Convert]::ToBase64String($rawBytes)
$cleanedBase64 = ($base64Str -replace '\s+', '')
$decodedBytes = [System.Convert]::FromBase64String($cleanedBase64)

Write-Host "=== 1. VALIDASI KEYSTORE & BASE64 ===" -ForegroundColor Cyan
Write-Host "Ukuran file asli (byte)  : $($rawBytes.Length)"
Write-Host "Panjang string Base64    : $($cleanedBase64.Length)"
Write-Host "Ukuran hasil decode (byte): $($decodedBytes.Length)"

if ($decodedBytes.Length -gt 0 -and $decodedBytes.Length -eq $rawBytes.Length) {
    Write-Host "[OK] Validasi Base64 lolos: ukuran hasil decode > 0 byte dan cocok dengan file asli." -ForegroundColor Green
} else {
    throw "Validasi Base64 gagal: ukuran hasil decode tidak sesuai."
}

$storePassSec = Read-Host -AsSecureString "Masukkan KEYSTORE_PASSWORD"
$storePassPlain = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto(
    [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($storePassSec)
)

if ([string]::IsNullOrWhiteSpace($KeyAlias)) {
    $KeyAlias = Read-Host "Masukkan KEY_ALIAS"
}

$keyPassSec = Read-Host -AsSecureString "Masukkan KEY_PASSWORD (kosongkan jika sama dengan KEYSTORE_PASSWORD)"
$keyPassPlain = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto(
    [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($keyPassSec)
)
if ([string]::IsNullOrWhiteSpace($keyPassPlain)) {
    $keyPassPlain = $storePassPlain
}

Write-Host "`n=== 2. CEK ALIAS DI KEYSTORE DENGAN KEYTOOL ===" -ForegroundColor Cyan
$keytoolCmd = Get-Command keytool -ErrorAction SilentlyContinue
if (-not $keytoolCmd -and $env:JAVA_HOME) {
    $candidate = Join-Path $env:JAVA_HOME "bin\keytool.exe"
    if (Test-Path $candidate) { $keytoolCmd = Get-Item $candidate }
}

if ($keytoolCmd) {
    $ktExe = if ($keytoolCmd.Source) { $keytoolCmd.Source } else { $keytoolCmd.FullName }
    & $ktExe -list -v -keystore (Resolve-Path -LiteralPath $KeystorePath).Path -storepass $storePassPlain -alias $KeyAlias
    Write-Host "[OK] Alias '$KeyAlias' terverifikasi di keystore." -ForegroundColor Green
} else {
    Write-Host "[INFO] keytool.exe tidak ditemukan di PATH / JAVA_HOME; lewati pengecekan alias lokal." -ForegroundColor Yellow
}

if ($SyncToGitHub) {
    Write-Host "`n=== 3. SINKRONISASI SECRETS KE GITHUB ($Repo) ===" -ForegroundColor Cyan
    $ghCmd = Get-Command gh -ErrorAction SilentlyContinue
    if (-not $ghCmd) {
        throw "GitHub CLI (gh) tidak terpasang. Instal gh atau isi secret secara manual di GitHub."
    }

    $cleanedBase64 | gh secret set KEYSTORE_BASE64 --repo $Repo
    $storePassPlain | gh secret set KEYSTORE_PASSWORD --repo $Repo
    $KeyAlias | gh secret set KEY_ALIAS --repo $Repo
    $keyPassPlain | gh secret set KEY_PASSWORD --repo $Repo

    Write-Host "[OK] Secret KEYSTORE_BASE64, KEYSTORE_PASSWORD, KEY_ALIAS, dan KEY_PASSWORD berhasil diupdate ke $Repo." -ForegroundColor Green
} else {
    $cleanedBase64 | Set-Clipboard
    Write-Host "`n[INFO] KEYSTORE_BASE64 disalin ke clipboard. Jalankan dengan -SyncToGitHub untuk mengirim ke GitHub Secrets." -ForegroundColor Yellow
}
