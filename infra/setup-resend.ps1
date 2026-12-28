$ErrorActionPreference = "Stop"
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$env:Path = "$env:LOCALAPPDATA\Programs\DockerDesktop\resources\bin;" + $env:Path
$destination = Join-Path $env:LOCALAPPDATA "CodeCollab\resend.env"
$Host.UI.RawUI.WindowTitle = "CodeCollab - Resend setup"
Write-Host "CodeCollab - connect Resend" -ForegroundColor Cyan
Write-Host "The key stays in your Windows profile outside OneDrive."
Write-Host "This checks SMTP login and restarts the API. No email will be sent."
try {
    if (Test-Path -LiteralPath $destination) {
        Write-Host "A Resend file already exists. No changes made."
        return
    }
    $secure = Read-Host "Paste the Resend API key here and press Enter (hidden)" -AsSecureString
    $key = [System.Net.NetworkCredential]::new("", $secure).Password.Trim()
    if ($key -cnotmatch '^re_[a-zA-Z0-9_-]{12,}$') {
        Write-Host "That does not look like a Resend key. No changes made."
        return
    }
    Write-Host "Checking the connection..."
    $check = "const k=require('fs').readFileSync(0,'utf8').trim();require('nodemailer').createTransport({host:'smtp.resend.com',port:465,secure:true,auth:{user:'resend',pass:k},connectionTimeout:10000,socketTimeout:15000}).verify().then(()=>process.exit(0),()=>process.exit(1))"
    $key | docker compose --env-file .env.compose exec -T api node -e $check
    if ($LASTEXITCODE -ne 0) {
        Write-Host "Resend login failed. Mailpit is unchanged. Check the key and Docker."
        return
    }
    [void][IO.Directory]::CreateDirectory((Split-Path -Parent $destination))
    $settings = "SMTP_URL=smtps://resend:$key@smtp.resend.com:465`nMAIL_FROM=CodeCollab <onboarding@resend.dev>`n"
    $file = [IO.File]::Open($destination, "CreateNew", "Write", "None")
    try {
        $bytes = [Text.Encoding]::UTF8.GetBytes($settings)
        $file.Write($bytes,0,$bytes.Length)
    } finally { $file.Dispose() }
    docker compose --env-file .env.compose up -d --no-deps --wait api
    if ($LASTEXITCODE -ne 0) {
        Write-Host "Credentials saved. API restart needs attention."
        return
    }
    Write-Host "Resend connected. Use your Resend account email for testing." -ForegroundColor Green
} catch {
    Write-Host "Setup could not finish. Tell me which step stopped without sharing the key."
} finally {
    $key = $settings = $bytes = $null
    if ($secure) { $secure.Dispose() }
    [void](Read-Host "Press Enter to close")
}
