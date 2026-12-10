$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if (-not $env:SHOP_ADMIN_KEY) {
    $env:SHOP_ADMIN_KEY = (node -e "console.log(require('node:crypto').randomBytes(24).toString('hex'))").Trim()
}
if (-not $env:PORT) { $env:PORT = '4170' }
Write-Host "관리자 키 (이 실행에서만 사용): $env:SHOP_ADMIN_KEY"
Write-Host "쇼핑몰 주소: http://127.0.0.1:$env:PORT"
node "$PSScriptRoot/shop-server.mjs"
