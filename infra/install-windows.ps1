$ErrorActionPreference = 'Stop'
$dir = Join-Path $env:LOCALAPPDATA 'CodeCollab\infra'
New-Item -ItemType Directory -Path $dir -Force | Out-Null
npm.cmd install --prefix $dir '@embedded-postgres/windows-x64@17.12.0-beta.19' --ignore-scripts --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL download failed.' }
$zip = Join-Path $dir 'redis.zip'
$redis = Join-Path $dir 'redis'
if (!(Test-Path -LiteralPath "$redis\Redis-8.12.2-Windows-x64-msys2\redis-server.exe")) {
  Invoke-WebRequest -UseBasicParsing -Uri 'https://github.com/redis-windows/redis-windows/releases/download/8.12.2/Redis-8.12.2-Windows-x64-msys2.zip' -OutFile $zip
  if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne '885bbe7c561448d65b7330a74b173a215a9003ef6299eaf765d6e0f9f775c16a') { throw 'Redis release checksum mismatch.' }
  Expand-Archive -LiteralPath $zip -DestinationPath $redis
}
node infra/windows.mjs
if ($LASTEXITCODE -ne 0) { throw 'Local service setup failed.' }
