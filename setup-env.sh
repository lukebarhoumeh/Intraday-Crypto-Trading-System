#!/bin/bash
# Setup script for Atlas Trading System environment

echo "Setting up Atlas Trading System environment..."

# Check if .env.local already exists
if [ -f ".env.local" ]; then
    echo "⚠️  .env.local already exists. Backing up to .env.local.backup"
    cp .env.local .env.local.backup
fi

# Copy the example file
cp env.local.example .env.local

echo "✅ Created .env.local from env.local.example"
echo ""
echo "Next steps:"
echo "1. Edit .env.local and add your Coinbase API credentials"
echo "2. For paper trading, you can use sandbox credentials or your live credentials"
echo "3. For live trading, you MUST use production credentials"
echo ""
echo "Get your API credentials from: https://www.coinbase.com/settings/api"
echo ""
echo "Remember:"
echo "- Keep your .env.local file secure"
echo "- Never commit it to version control"
echo "- Set CONFIRM_LIVE=YES only when you're ready for live trading"
