# Atlas Sprint Plan

## Sprint 0 — Repo Bootstrap & Environment

**Objective:** Create the monorepo, base tooling, and directories so the app can run locally with config & secrets.

**Deliverables**

* Monorepo `atlas/` with `apps/core-node`, `apps/research-py`, optional `apps/ui-svelte`
* `.editorconfig`, `.gitignore`, `README.md`
* `var/{logs,bars,state,models}` directories
* `config/{paper.local.yaml,live.local.yaml}`
* Node 20 TypeScript project with strict compiler and path aliases
* Package scripts to run paper/live
* `.env.local.example`

**Copy-Paste Cursor Tasks**

```
Create a monorepo "atlas" with:
  apps/core-node
  apps/research-py
  apps/ui-svelte (empty for now)
  var/logs var/bars var/state var/models
  config/paper.local.yaml config/live.local.yaml
  .editorconfig .gitignore README.md

In apps/core-node:
  - Initialize TypeScript project with strict mode and path aliases:
      tsconfig.json (strict, ES2022 modules, baseUrl src, paths @/*)
  - Add dependencies:
      prod: dotenv yargs axios ws zod date-fns fast-glob onnxruntime-node yaml
      dev: typescript ts-node tsx rimraf @types/node @types/ws
  - Create base file structure:
      src/core/{env.ts,types.ts,clock.ts,logger.ts}
      src/io/{jsonlWriter.ts,csvWriter.ts,snapshot.ts,logRotate.ts}
      src/cli/index.ts
      src/config/loadConfig.ts
  - Add package.json scripts:
      "dev": "tsx src/cli/index.ts -- --config ../../config/paper.local.yaml",
      "start:paper": "node --enable-source-maps dist/cli/index.js -- --config ../../config/paper.local.yaml",
      "start:live": "node --enable-source-maps dist/cli/index.js -- --config ../../config/live.local.yaml",
      "build": "rimraf dist && tsc -p tsconfig.json",
      "lint": "echo 'add ruff/eslint later'"
  - Create .env.local.example with placeholders for Coinbase keys.
  - Implement env.ts to load .env.local and expose typed env values.
  - Implement logger.ts (console + file append wrapper).
  - Implement logRotate.ts (size-based rotation for JSONL under var/logs).
  - Implement config loader reading YAML from /config.
  - Implement clock.ts with UTC now(), and monotonic elapsed helpers.
```

**Acceptance Criteria (DoD)**

* `pnpm dev` runs the CLI (help text appears).
* `pnpm build` completes without errors.
* `var/*` folders are created and writable.
* Configs load from `config/*.yaml` and env from `.env.local`.

**Manual Test Plan**

* Rename `.env.local.example` → `.env.local`; run `pnpm dev -- --config ../../config/paper.local.yaml` and print parsed config/env.

**Rollback**

* If build fails, revert `tsconfig.json` and `package.json` changes; re-install deps.

---

## Sprint 1 — Coinbase WS Feed & Bar Aggregator

**Objective:** Connect to Coinbase WS, stream ticks/top-of-book, aggregate to 1m/5m/15m bars, write CSVs.

**Deliverables**

* `src/data/coinbase.ts` (WS + basic REST helper)
* `src/data/barAggregator.ts` (1m/5m/15m rolling)
* `src/data/spreadCalc.ts` (top-of-book spread)
* JSONL logs: `var/logs/market.jsonl` (optional)
* CSV bars: `var/bars/SYMBOL_5m.csv`

**Copy-Paste Cursor Tasks**

```
Implement src/data/coinbase.ts:
  - connectMarketWS(symbols: string[])
  - handle reconnect with backoff + jitter
  - parse incoming messages into typed events: Trade, L2Update, Ticker
  - emit unified MarketEvent stream (Node EventEmitter)

Implement src/data/barAggregator.ts:
  - maintain rolling bar state per symbol for 1m/5m/15m (OHLCV)
  - accept trades/ticker and produce bars on boundary close (UTC)
  - write/append CSV: var/bars/${symbol}_${tf}.csv with headers

Implement src/data/spreadCalc.ts:
  - maintain top-of-book bid/ask per symbol
  - compute instantaneous spread and rolling median spread (for kill-switch)
  - expose getCurrentSpreadPct(symbol)

Wire into CLI:
  - cli/index.ts: "paper" command -> starts WS for [BTC-USD, ETH-USD]
  - pipe events through aggregator and spread calculator
  - write bar CSVs and optionally market JSONL logs
```

**Acceptance Criteria (DoD)**

* Running `pnpm dev` produces rolling `BTC-USD_1m.csv` and `ETH-USD_5m.csv`.
* Spread calculator returns finite values and updates within a minute.
* Automatic reconnect after deliberate WS disconnect.

**Manual Test Plan**

* Unplug/replug internet or kill WS connection; verify reconnection.
* Validate CSV headers and last row advances each minute.

**Rollback**

* Disable spreadCalc in CLI if unstable; keep bar CSV generation.

---

## Sprint 2 — Feature Engine (ATR, ADX, Donchian, VWAP, Spread %, OBI, Delta)

**Objective:** Compute all required features in-memory and snapshot key values for signals.

**Deliverables**

* `src/feat/engine.ts` with rolling window state
* `src/feat/math.ts` with pure functions: ATR(14 on 5m), ADX(14), Donchian(20), session VWAP + z, OBI, delta flow, spread percentile
* `src/feat/types.ts` defining `Features`
* JSONL feature log (optional) `var/logs/features.jsonl`

**Copy-Paste Cursor Tasks**

```
Implement src/feat/math.ts:
  - ATR_Wilder(high[],low[],close[], period=14)
  - ADX(high[],low[],close[], period=14)
  - Donchian(high[], low[], period=20) -> {hi,lo}
  - sessionVWAP(barsToday) -> num; vwapZ(currentPrice, mean, std)
  - orderBookImbalance(bidSz, askSz) -> (bid-ask)/(bid+ask)
  - deltaFlow(recentMarketBuys, recentMarketSells, window)
  - spreadPercentile(currentSpread, rollingSpreads[]) -> 0..1

Implement src/feat/engine.ts:
  - maintain per-symbol rolling arrays for 5m bars + intraday session
  - compute Features each new 5m close:
      { atr, adx, donchian_hi, donchian_lo, vwap, vwap_z, spread_pctile, obi, delta, close }
  - expose latest(symbol): Features | null
  - periodically snapshot to var/logs/features.jsonl (config flag)

Unit tests (deterministic):
  - feed known arrays; validate ATR/ADX/Donchian outputs
  - vwap_z zero when price == vwap within tolerance
```

**Acceptance Criteria (DoD)**

* `latest(symbol)` returns populated Features after 20 bars.
* Unit tests pass on ATR/ADX/Donchian fixed vectors.
* Feature JSONL grows only on new 5m bars, not every tick.

**Manual Test Plan**

* Print features for BTC after ~1 hour and verify reasonable ranges (ADX ~10–40, ATR > 0, z in ±3 typically).

**Rollback**

* If ADX is unstable, gate signals by ATR & Donchian and add ADX later.

---

## Sprint 3 — Signals (Breakout + VWAP MR) & Risk Skeleton

**Objective:** Implement MVP signals and minimal risk engine: position sizing, stops, time stops, daily stop, heat.

**Deliverables**

* `src/signals/base.ts` + `breakout.ts`, `vwap_mr.ts`
* `src/risk/position_sizer.ts`
* `src/risk/risk_manager.ts` (per-trade risk, time stop, daily stop, heat, correlation clamp)
* `src/core/orders.ts` base types (`OrderReq`, `OrderAck`, `Position`, `Trade`)

**Copy-Paste Cursor Tasks**

```
Create src/signals/base.ts:
  export interface Signal { name: string; compute(now: Date, f: Features): SignalOut | null }

Implement src/signals/breakout.ts (Donchian + ADX + ATR percentile gate)
Implement src/signals/vwap_mr.ts (VWAP z-entry when ADX low)

Create src/risk/position_sizer.ts:
  export function sizeUnits(equityUsd:number, price:number, stop:number, riskBp:number): number

Create src/risk/risk_manager.ts:
  - track open risk %, portfolio heat, realized P&L today (R units)
  - approveEntry({symbol, side, price, stop, riskBp}) -> qty | 0
  - enforce time stop per strategy
  - enforce daily stop (halt new entries when breached)
  - correlation clamp for BTC/ETH aligned trades (reduce qty 30-50%)

Create src/core/orders.ts:
  - define OrderSide, OrderType, OrderReq, OrderAck, Fill, Position, Trade
  - basic PnL calc helpers (R multiple based on initial risk)
```

**Acceptance Criteria (DoD)**

* Signals return `SignalOut` on synthetic features.
* Risk manager returns a positive qty for valid trades and 0 when daily stop/heat/clamp rules kick in.

**Manual Test Plan**

* Feed synthetic Features to trigger both signals and confirm sizes/stops.

**Rollback**

* Disable correlation clamp to isolate sizing bugs; re-enable after fix.

---

## Sprint 4 — Paper Broker & Execution Router (TWAP, IOC, Post-Only) + SlipGuard

**Objective:** Simulate execution locally; route orders into child orders with SlipGuard protection.

**Deliverables**

* `src/exec/router.ts` (post-only limit, IOC, TWAP slicer)
* `src/exec/slipguard.ts`
* `src/exec/paperBroker.ts` (fill simulator: spread, partial fills, slippage)
* Trade/Order JSONLs: `var/logs/orders.jsonl`, `var/logs/trades.jsonl`
* `src/core/pnl.ts` (realized/unrealized PnL with R multiples)

**Copy-Paste Cursor Tasks**

```
Implement src/exec/slipguard.ts:
  export const shouldAbortEntry = (midBefore:number, midNow:number, atr:number) =>
    Math.abs(midNow - midBefore) > 0.5 * atr;

Implement src/exec/paperBroker.ts:
  - submit(order: OrderReq): Promise<OrderAck>
  - simulate fills using current mid, spread, and random slippage scaled by ATR
  - support partial fills for post-only and TWAP children
  - emit Fill events -> update positions
  - write orders.jsonl and trades.jsonl

Implement src/exec/router.ts:
  - route(OrderReq, execCfg):
      - post-only for non-urgent
      - IOC for micro scalps
      - TWAP(parent, durationSec, sliceSec) with SlipGuard on each slice
  - cancel outstanding children on abort

Wire signals + risk → router in CLI "paper" mode:
  - on each new 5m feature, ask signals for opportunities
  - pass through risk_manager.approveEntry -> router.route
  - track open positions + time stops; close with stop/TP/timeout
```

**Acceptance Criteria (DoD)**

* Paper trades appear in `trades.jsonl` with fills and R multiples.
* SlipGuard cancels remaining slices during adverse mid moves.
* Time stops close positions.

**Manual Test Plan**

* Force high ATR (synthetic) and verify SlipGuard activation.
* Verify partial take-profit at +1R works (50% exit) and ATR trailing stop.

**Rollback**

* Switch router to “simple limit only” if TWAP unstable; re-introduce after fix.

---

## Sprint 5 — **Live Trading Integration** (Coinbase REST + User WS)

**Objective:** Place/cancel real orders with safety rails; track order states via user stream where available.

**Deliverables**

* `src/data/coinbaseRest.ts` (auth, sign, place/cancel/get)
* `src/data/userStream.ts` (if supported; otherwise poll)
* Idempotency keys; backoff/retry; error classification (4xx vs 5xx)
* Config: min order sizes, per-symbol caps

**Copy-Paste Cursor Tasks**

```
Implement src/data/coinbaseRest.ts:
  - HMAC auth helpers; typed endpoints for placeOrder, cancelOrder, getOrder, getFills
  - Handle 429/5xx with exponential backoff and jitter
  - Idempotency key per parent order (UUIDv4)

Implement src/data/userStream.ts:
  - subscribe to user order updates (if available)
  - fallback: REST polling for order status at low cadence

Wire "live" mode in CLI:
  - dry-run flag (size=0 sanity calls), then real small size
  - guard: minOrderUsd, perSymbolMaxUsd; disable market orders by default
  - ensure daily stop/kill-switch prevent new entries

Secrets:
  - read keys from .env.local; never log secrets; redact IDs in logs
```

**Acceptance Criteria (DoD)**

* Can place and cancel a tiny live order (e.g., $5 test) and see it in logs.
* Daily stop halts new entries after manual adjustment of P&L to negative threshold (simulate).

**Manual Test Plan**

* Place a single post-only limit; verify maker fill or auto-cancel.
* Trigger kill-switch by setting spread pctile threshold low; verify block.

**Rollback**

* Immediately switch CLI back to paper mode if any live error spikes.

---

## Sprint 6 — **Backtester (Python)**

**Objective:** Build an event-driven simulator matching runtime logic for OOS research and reports.

**Deliverables**

* `apps/research-py/backtest_engine.py`
* Reads: bar CSVs + synthetic order book/spread from Node logs
* Cost model: maker/taker, spread, stochastic slippage, partial-fill probability
* Outputs: `backtest_trades.csv`, `equity_curve.csv`, `report.md`

**Copy-Paste Cursor Tasks**

```
Create apps/research-py:
  - pyproject.toml with deps: numpy pandas pyarrow polars scikit-learn xgboost lightgbm pyyaml
  - backtest_engine.py:
      - load bars from var/bars/*_5m.csv
      - reproduce Features (same params as Node)
      - run signals -> risk -> execution sim with costs & queue position
      - write backtest_trades.csv and equity_curve.csv
  - utils/metrics.py: Sharpe, max DD, expectancy, hit-rate, slippage bps

Add script run_backtest.sh or Makefile target "bt"
```

**Acceptance Criteria (DoD)**

* Backtest runs over a specified date range; outputs CSVs and metrics.
* Report includes OOS Sharpe, max DD, hit rate, and expectancy.

**Manual Test Plan**

* Compare paper results on one day vs backtest on same day (tolerances).

**Rollback**

* If simulator diverges, reduce cost model complexity to spread+fixed fee first.

---

## Sprint 7 — **Meta-Label Training → ONNX Export**

**Objective:** Train a classifier that predicts +1R before −1R; export to ONNX.

**Deliverables**

* `apps/research-py/train_metalabel.py`
* `var/models/metalabel_latest.onnx`
* Calibration plot & metrics (`calibration.png`, `metrics.json`)

**Copy-Paste Cursor Tasks**

```
Implement train_metalabel.py:
  - Label per opportunity: +1R before -1R within T bars (use backtest sim)
  - Features: ATR pctile, ADX, vwap_z, spread pctile, OBI, delta flow, TOD, short-lag returns
  - Model: LightGBM (or XGBoost); calibrate (Platt/isotonic)
  - Purged, embargoed K-fold CV; walk-forward: train 60d -> test next 7d
  - Export best model to ONNX (skl2onnx/onnxmltools)
  - Save metrics.json (AUC, precision@θ, recall@θ, Brier), plots
```

**Acceptance Criteria (DoD)**

* AUC ≥ 0.65 OOS **and** precision@θ ≥ baseline by +5–10% at θ≈0.62.
* ONNX file loads successfully in a minimal Python or Node smoke test.

**Manual Test Plan**

* Verify calibration curve roughly aligns with diagonal.

**Rollback**

* Use logistic regression ONNX if GBDT export fails; keep same interface.

---

## Sprint 8 — **ONNX Integration in Node (Meta Filter Gate)**

**Objective:** Load ONNX model in Node and gate entries.

**Deliverables**

* `src/ml/metalabel.ts` (onnxruntime-node session + allow(prob≥θ))
* Feature vectorizer consistent with Python ordering
* Config flag `meta.enabled`, `meta.threshold`, `meta.model_path`

**Copy-Paste Cursor Tasks**

```
Implement src/ml/metalabel.ts:
  - class MetaFilter { static async load(path, threshold); allow(Float32Array) -> [bool, prob] }

Add src/ml/vectorize.ts:
  - map Features (+ derived) into Float32Array in the exact order used in training
  - document feature order in a constant array

Wire into strategy loop:
  - before risk sizing, call meta.allow() if enabled
  - store prob on trade record; block if below threshold
```

**Acceptance Criteria (DoD)**

* Paper mode shows fewer trades but higher expectancy vs Sprint 4 baseline.
* `trades.jsonl` includes `meta_prob` field.

**Manual Test Plan**

* Toggle `meta.enabled` off/on and measure change in trade count & expectancy for the same day.

**Rollback**

* Fallback to raw signals if ONNX fails to load; log error and continue.

---

## Sprint 9 — **Order-Book Imbalance (OBI) Scalper**

**Objective:** Add the microstructure signal once feed is stable.

**Deliverables**

* `src/signals/obi_scalper.ts`
* Add 1–2 second cadence checks using latest top-of-book + delta flow
* Tight time stops (5–15m), small IOC entries, quick partial-TP

**Copy-Paste Cursor Tasks**

```
Implement src/signals/obi_scalper.ts:
  - Entry when OBI >= threshold and delta flow spike aligned; spread <= median
  - Exit on imbalance flip or liquidity refill; time stop <= 15m
  - Use IOC for entry; small target (0.7–1.0R), fast partials
Wire into loop with dedicated cadence ticker (setInterval)
```

**Acceptance Criteria (DoD)**

* Paper results show short hold times and small but frequent wins in liquid periods.
* Kill-switch blocks entries when spread widens.

**Manual Test Plan**

* During calm periods, ensure OBI scalper stands down (no false positives).

**Rollback**

* Gate OBI entries with meta-filter until stability is confirmed.

---

## Sprint 10 — **CLI TUI & Daily Markdown Report**

**Objective:** Operate the bot comfortably without a web UI.

**Deliverables**

* TUI: prints open risk, spread pctile, meta status, daily R, heat, # trades
* `scripts/daily_report.ts` generating `var/logs/report_YYYY-MM-DD.md` with stats & last 24h trades

**Copy-Paste Cursor Tasks**

```
Implement src/cli/tui.ts:
  - render a simple dashboard refreshed every N seconds
  - sections: Status, Risk, Market, Today P&L (R), Recent Trades
Add CLI commands:
  - "status" -> one-shot snapshot
  - "report --from YYYY-MM-DD --to YYYY-MM-DD" -> Markdown report
```

**Acceptance Criteria (DoD)**

* `pnpm run status` prints all metrics without throwing.
* Report file contains KPIs: Sharpe (est), DD (last N days), trade list with meta_prob.

**Manual Test Plan**

* Run a session and review the report for accuracy.

**Rollback**

* If TUI flickers, fall back to one-shot status + periodic report only.

---

## Sprint 11 (Optional) — **SvelteKit Local Dashboard**

**Objective:** Lightweight UI reading local snapshots (no server DB).

**Deliverables**

* `apps/ui-svelte` reading `/var/state/*.json` and `/var/logs/*.jsonl`
* Charts for equity curve, R per trade, slippage, spread pctile

**Copy-Paste Cursor Tasks**

```
Bootstrap SvelteKit app:
  - Pages: / (dashboard), /trades, /positions
  - Read local files via Node fs (SSR) or small Express adapter in core-node
  - Render charts (no external DB), auto-refresh every 10s
```

**Acceptance Criteria (DoD)**

* UI loads locally, shows fresh metrics without reload.

**Manual Test Plan**

* Open dashboard during paper/live and watch positions update.

**Rollback**

* Disable auto-refresh if CPU spikes; add manual refresh.

---

## Sprint 12 — **Performance & Stability (Soak Test)**

**Objective:** Ensure the bot runs for hours without leaks or drift.

**Deliverables**

* Memory profiling; GC tuning flags documented
* Backoff caps; WS heartbeat & ping/pong
* Rate-limit safe-guards (budget buckets)

**Copy-Paste Cursor Tasks**

```
Add a soak-test script:
  - run for 6h in paper mode; track RSS memory every minute
  - log reconnect counts, error rates
Optimize:
  - ensure arrays are bounded; reuse buffers where possible
  - throttle feature logging; batch JSONL writes
```

**Acceptance Criteria (DoD)**

* 6h paper run: memory stable (±10%), no unbounded log growth, reconnects recover cleanly.

**Manual Test Plan**

* Simulate intermittent network drops; verify recovery.

**Rollback**

* Reduce logging verbosity; increase write batching.

---

## Sprint 13 — **Security, Secrets, and Safety Rails**

**Objective:** Lock down keys and ensure safety rails cannot be bypassed accidentally.

**Deliverables**

* `.env.local` handling; secrets never logged
* Redaction helper for logs (mask order IDs, API errors)
* Config lock: cannot start live without `--live-ok` flag + confirmation

**Copy-Paste Cursor Tasks**

```
Implement src/core/safety.ts:
  - require explicit --live-ok flag and env "CONFIRM_LIVE=YES" to enter live mode
  - redact(obj) -> deep copy with masked fields ["apiKey","passphrase","signature","orderId"]
  - safe logger wrapper that calls redact() on structured payloads
```

**Acceptance Criteria (DoD)**

* Live mode refuses to start without explicit confirmation.
* Secrets never appear in logs (spot check).

**Manual Test Plan**

* Intentionally start live without flags and confirm it refuses.

**Rollback**

* None; safety rails are permanent.

---

## Sprint 14 — **Packaging & Runbooks**

**Objective:** Make it easy to run, update, and revert.

**Deliverables**

* `README.md` with quickstart
* `scripts/` with `start_paper.sh`, `start_live.sh`, `train_meta.sh`, `backtest.sh`
* Changelog template

**Copy-Paste Cursor Tasks**

```
Update README:
  - prerequisites, setup, .env.local
  - how to run paper/live
  - how to backtest and train meta
  - risk settings and safety rails
Add scripts for common flows
Add CHANGELOG.md with Keep a Changelog format
```

**Acceptance Criteria (DoD)**

* A fresh clone can run paper in <5 minutes following README.

**Manual Test Plan**

* Dry-run the README instructions on a clean machine/user.

**Rollback**

* None.

---

## Global Gatekeeping (Only proceed if these pass)

* **After Sprint 4 (paper exec):** positive expectancy over a week in paper? If not, tune thresholds and execution first.
* **After Sprint 5 (live wiring):** live micro order smoke test passes; daily stop observed.
* **After Sprint 8 (meta ONNX):** expectancy improves vs Sprint 4 baseline on OOS days.
* **Before larger sizing:** 14-day stable run, max DD ≤ 10%, heat ≤ 3%, kill-switch engages on spread/ATR bursts.

---

## Config & Templates (Paste once; reuse)

**`config/paper.local.yaml` (starter):**

```yaml
mode: paper
exchange: coinbase-advanced
symbols: [BTC-USD, ETH-USD]
bars: { tf_primary: 5m }
risk:
  per_trade_risk_bp: 70
  max_heat_bp: 300
  daily_stop_R: -2.0
signals:
  breakout: { enabled: true, adx_min: 18, donchian_n: 20, atr_pctile_min: 0.6 }
  vwap_mr:  { enabled: true, z_abs_min: 1.2, adx_max: 14 }
meta:
  enabled: false
  threshold: 0.62
  model_path: ./var/models/metalabel_latest.onnx
execution:
  prefer_post_only: true
  partial_tp_R: 1.0
  trail_atr_mult: 1.0
  twap: { slice_secs: 10, max_duration_secs: 180 }
killswitch:
  spread_pctile_max: 0.98
  atr_burst_mult: 3.0
limits:
  min_order_usd: 25
  per_symbol_usd_cap: 250
```

**`.env.local.example`:**

```
COINBASE_API_KEY=
COINBASE_API_SECRET=
COINBASE_API_PASSPHRASE=
CONFIRM_LIVE=NO
```

---

## How to use **Cursor + Codex** in each sprint 🧠

* Open the monorepo in **Cursor**.
* For each Sprint section above, **highlight the “Copy-Paste Cursor Tasks” block** and run it with **Codex (GPT-5-Codex)**.
* Let Codex generate/modify files; then run the **Acceptance Criteria** locally.
* If something breaks, instruct Codex: “**Diagnose and fix failing acceptance criterion X; show diffs only.**”

---

## Final Trading Guardrails (do not change) 🛡️

* **No averaging down.**
* Respect **daily stop (−2R)** and **kill-switch** at all times.
* **Portfolio heat ≤ 3%**; correlation clamp on BTC & ETH.
* **Partial TP at +1R**; runner with ATR trailing; **time stops** enforced.
* **Post-only** unless IOC scalps explicitly configured.
