param(
    [Parameter(Mandatory = $true)]
    [string]$AabPath
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path -LiteralPath $AabPath)) {
    throw "File AAB tidak ditemukan: $AabPath"
}

$resolvedAab = (Resolve-Path -LiteralPath $AabPath).Path
$fileInfo = Get-Item -LiteralPath $resolvedAab
Write-Host "=== 1. INFORMASI FILE AAB ===" -ForegroundColor Cyan
Write-Host "Path   : $($fileInfo.FullName)"
Write-Host "Ukuran : $($fileInfo.Length) byte"

Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::OpenRead($resolvedAab)
try {
    $metaEntries = $zip.Entries | Where-Object { $_.FullName -like "META-INF/*" }
    Write-Host "`n=== 2. ENTRI META-INF ===" -ForegroundColor Cyan
    if ($metaEntries.Count -eq 0) {
        Write-Host "[WARN] Tidak ada entri di META-INF/ (AAB kemungkinan belum di-sign)." -ForegroundColor Yellow
    } else {
        $metaEntries | Select-Object FullName, Length | Format-Table -AutoSize
    }
} finally {
    $zip.Dispose()
}

$jarsignerCmd = Get-Command jarsigner -ErrorAction SilentlyContinue
if (-not $jarsignerCmd -and $env:JAVA_HOME) {
    $candidate = Join-Path $env:JAVA_HOME "bin\jarsigner.exe"
    if (Test-Path $candidate) { $jarsignerCmd = Get-Item $candidate }
}

Write-Host "=== 3. VERIFIKASI JARSIGNER ===" -ForegroundColor Cyan
if ($jarsignerCmd) {
    $jsExe = if ($jarsignerCmd.Source) { $jarsignerCmd.Source } else { $jarsignerCmd.FullName }
    & $jsExe -verify -verbose -certs $resolvedAab
} else {
    Write-Host "[INFO] jarsigner.exe tidak ditemukan di PATH atau JAVA_HOME." -ForegroundColor Yellow
}
