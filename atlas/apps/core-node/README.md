# Core Node – Atlas Trading Engine

TypeScript-based trading engine for the Atlas crypto trading system.

## Setup

1. Install dependencies from the monorepo root:
   ```bash
   pnpm install
   ```

2. Copy the example environment file and add Coinbase credentials:
   ```bash
   cp ../../.env.local.example ../../.env.local
   # or create atlas/apps/core-node/.env.local if you prefer a scoped file
   ```

3. Run in development mode (paper config by default):
   ```bash
   pnpm dev
   ```

## Scripts

- `pnpm dev` – Run the CLI in paper mode using tsx
- `pnpm build` – Type-check and emit JS into `dist/`
- `pnpm start:paper` – Launch the CLI against `config/paper.local.yaml`
- `pnpm start:live` – Launch the CLI against `config/live.local.yaml`
- `pnpm lint` – Placeholder for future linting

## Configuration

YAML configuration lives under `atlas/config/`:
- `paper.local.yaml` – Paper trading defaults
- `live.local.yaml` – Live trading defaults

Override via CLI flags:
- `--mode paper|live` – Force execution mode
- `--log-level debug|info|warn|error` – Adjust logging verbosity
- `--dry-run` – Validate config and credentials, then exit

## Environment Variables

Required depending on mode:
- `COINBASE_SANDBOX_API_KEY`, `COINBASE_SANDBOX_API_SECRET`, `COINBASE_SANDBOX_API_PASSPHRASE`
- `COINBASE_API_KEY`, `COINBASE_API_SECRET`, `COINBASE_API_PASSPHRASE`

Additional controls:
- `CONFIRM_LIVE` (default `NO`) – Set to `YES` once live safeguards are built
- `LOG_LEVEL` – Overrides config logging level
- `DATA_DIR` – Override data directory (defaults to `atlas/var`)
