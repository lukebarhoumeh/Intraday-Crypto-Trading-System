# Atlas - Intraday Crypto Trading System

A high-performance crypto trading system with ML-powered signals built for Coinbase Advanced Trade.

## Stack

- Runtime: Node.js 20 + TypeScript (local, no external DB)
- Research & ML: Python 3.11 (backtests, meta-label training, ONNX export)
- Persistence: Flat files under `./var` (JSONL/CSV/ONNX)
- Exchange: Coinbase Advanced Trade (WebSocket + REST)
- Optional UI: SvelteKit (local-only)
- Risk: Per-trade risk 0.5-0.8%, heat <= 3%, daily stop -2R, kill-switch

## Repository Structure

```
atlas/
├─ apps/
│  ├─ core-node/      # Main trading engine (TypeScript)
│  ├─ research-py/    # Backtesting & ML training (Python)
│  └─ ui-svelte/      # Optional local dashboard (SvelteKit)
├─ config/
│  ├─ paper.local.yaml
│  └─ live.local.yaml
└─ var/
   ├─ logs/
   ├─ bars/
   ├─ state/
   └─ models/
```

## Quick Start

```bash
# Install dependencies (from repo root)
pnpm install

# Set up environment
# Windows:
./setup-env.ps1
# Linux/Mac:
./setup-env.sh

# Edit .env.local and add your Coinbase API credentials

# Run in development mode
cd atlas/apps/core-node
pnpm dev
```

### Paper Trading

```bash
pnpm build
pnpm start:paper
```

### Live Trading

```bash
pnpm build
pnpm start:live
```

## Configuration

1. Copy `.env.local.example` to `.env.local` and fill Coinbase credentials.
2. Edit `atlas/config/paper.local.yaml` or `atlas/config/live.local.yaml` as needed.

## Risk Management Guardrails

- Per-trade risk: 0.5-0.8% of capital.
- Maximum concurrent heat: 3%.
- Daily stop loss: -2R.
- Kill-switch engages on extreme spread or volatility.
