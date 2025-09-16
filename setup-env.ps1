# Setup script for Atlas Trading System environment (Windows)

Write-Host "Setting up Atlas Trading System environment..." -ForegroundColor Green

# Check if .env.local already exists
if (Test-Path ".env.local") {
    Write-Host "⚠️  .env.local already exists. Backing up to .env.local.backup" -ForegroundColor Yellow
    Copy-Item .env.local .env.local.backup -Force
}

# Copy the example file
Copy-Item env.local.example .env.local -Force

Write-Host "✅ Created .env.local from env.local.example" -ForegroundColor Green
Write-Host ""
Write-Host "Next steps:" -ForegroundColor Cyan
Write-Host "1. Edit .env.local and add your Coinbase API credentials"
Write-Host "2. For paper trading, you can use sandbox credentials or your live credentials"
Write-Host "3. For live trading, you MUST use production credentials"
Write-Host ""
Write-Host "Get your API credentials from: https://www.coinbase.com/settings/api" -ForegroundColor Yellow
Write-Host ""
Write-Host "Remember:" -ForegroundColor Red
Write-Host "- Keep your .env.local file secure"
Write-Host "- Never commit it to version control"
Write-Host "- Set CONFIRM_LIVE=YES only when you're ready for live trading"
