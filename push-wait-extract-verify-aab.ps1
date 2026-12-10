param(
    [string]$CommitMessage = "feat(android): build and upload signed release AAB",
    [string]$ArtifactZipPath = "",
    [string]$OutputAabPath = "D:\RIFFILES\kalorisnap-app\app-release.aab",
    [string]$Repo = "sultanfixrs-stack/kalorisnap-app",
    [int]$PollSeconds = 15,
    [int]$MaxWaitMinutes = 20
)

$ErrorActionPreference = "Stop"

Write-Host "=== 1. COMMIT & PUSH KE origin/main ===" -ForegroundColor Cyan
git add .github\workflows\android-build.yml android\app\build.gradle .gitignore
$staged = git diff --cached --name-only
if ($staged) {
    git commit -m $CommitMessage
} else {
    Write-Host "[INFO] Tidak ada perubahan staged baru untuk di-commit." -ForegroundColor Yellow
}
git push origin main
Write-Host "[OK] Push ke origin/main selesai." -ForegroundColor Green

$ghCmd = Get-Command gh -ErrorAction SilentlyContinue
if ($ghCmd) {
    Write-Host "`n=== 2. PANTAU WORKFLOW GITHUB ACTIONS ===" -ForegroundColor Cyan
    Start-Sleep -Seconds 5
    $runJson = gh run list --repo $Repo --branch main --limit 1 --json databaseId,status,conclusion,workflowName,headSha
    $runObj = ($runJson | ConvertFrom-Json)[0]
    $runId = $runObj.databaseId
    Write-Host "Memantau Run ID: $runId ($($runObj.workflowName) - $($runObj.headSha.Substring(0,7)))" -ForegroundColor Cyan

    $deadline = (Get-Date).AddMinutes($MaxWaitMinutes)
    while ((Get-Date) -lt $deadline) {
        $info = (gh run view $runId --repo $Repo --json status,conclusion | ConvertFrom-Json)
        Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Status: $($info.status) | Conclusion: $($info.conclusion)"
        if ($info.status -eq "completed") {
            if ($info.conclusion -ne "success") {
                gh run view $runId --repo $Repo --log-failed
                throw "Workflow gagal dengan conclusion: $($info.conclusion)"
            }
            break
        }
        Start-Sleep -Seconds $PollSeconds
    }

    if (-not $ArtifactZipPath) {
        $dlDir = Join-Path $env:TEMP "kalorisnap-artifact-$runId"
        New-Item -ItemType Directory -Path $dlDir -Force | Out-Null
        Write-Host "`n=== 3. UNDUH ARTIFACT DARI RUN $runId ===" -ForegroundColor Cyan
        gh run download $runId --repo $Repo --dir $dlDir
        $foundAab = Get-ChildItem -Path $dlDir -Filter "*.aab" -Recurse | Select-Object -First 1
        if (-not $foundAab) {
            $foundZip = Get-ChildItem -Path $dlDir -Filter "*.zip" -Recurse | Select-Object -First 1
            if ($foundZip) { $ArtifactZipPath = $foundZip.FullName }
        } else {
            Copy-Item -LiteralPath $foundAab.FullName -Destination $OutputAabPath -Force
            Write-Host "[OK] Menyalin AAB ke $OutputAabPath" -ForegroundColor Green
        }
    }
} else {
    Write-Host "`n[INFO] GitHub CLI (gh) belum terpasang." -ForegroundColor Yellow
    Write-Host "1. Buka tab Actions di https://github.com/$Repo/actions dan tunggu run terbaru selesai (centang hijau)."
    Write-Host "2. Unduh artifact .aab/.zip dari run tersebut ke folder Downloads."
    Write-Host "3. Jalankan ulang skrip ini dengan -ArtifactZipPath 'C:\path\ke\artifact.zip'."
}

if ($ArtifactZipPath) {
    Write-Host "`n=== 3. EKSTRAK ARTIFACT .AAB ===" -ForegroundColor Cyan
    if (-not (Test-Path -LiteralPath $ArtifactZipPath)) {
        throw "File artifact tidak ditemukan: $ArtifactZipPath"
    }
    $extractDir = Join-Path $env:TEMP ("kalorisnap-extract-" + [guid]::NewGuid().ToString("N"))
    New-Item -ItemType Directory -Path $extractDir -Force | Out-Null
    try {
        Expand-Archive -LiteralPath $ArtifactZipPath -DestinationPath $extractDir -Force
        $aabFile = Get-ChildItem -Path $extractDir -Filter "*.aab" -Recurse | Select-Object -First 1
        if (-not $aabFile) {
            throw "Tidak ditemukan file .aab di dalam arsip: $ArtifactZipPath"
        }
        Copy-Item -LiteralPath $aabFile.FullName -Destination $OutputAabPath -Force
        Write-Host "[OK] Mengekstrak $($aabFile.Name) ke $OutputAabPath" -ForegroundColor Green
    } finally {
        Remove-Item -LiteralPath $extractDir -Recurse -Force -ErrorAction SilentlyContinue
    }
}

if (Test-Path -LiteralPath $OutputAabPath) {
    Write-Host "`n=== 4. VERIFIKASI TANDA TANGAN .AAB ===" -ForegroundColor Cyan
    if (Test-Path ".\fix-and-verify-aab.ps1") {
        .\fix-and-verify-aab.ps1 -AabPath $OutputAabPath
    } else {
        Write-Host "[WARN] fix-and-verify-aab.ps1 tidak ditemukan di direktori saat ini." -ForegroundColor Yellow
    }
}
