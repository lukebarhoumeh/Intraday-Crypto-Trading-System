import { z } from 'zod';

export type UTCTimestamp = number;
export type ISOString = string;

export const ProductId = z.enum(['BTC-USD', 'ETH-USD', 'SOL-USD']);
export type ProductId = z.infer<typeof ProductId>;

export const OrderSide = z.enum(['buy', 'sell']);
export type OrderSide = z.infer<typeof OrderSide>;

export const OrderType = z.enum(['market', 'limit']);
export type OrderType = z.infer<typeof OrderType>;

export const OrderStatus = z.enum(['pending', 'filled', 'cancelled', 'failed']);
export type OrderStatus = z.infer<typeof OrderStatus>;

export const BarInterval = z.enum(['1m', '5m', '15m', '1h', '4h', '1d']);
export type BarInterval = z.infer<typeof BarInterval>;

export interface Bar {
  timestamp: UTCTimestamp;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  product: ProductId;
  interval: BarInterval;
}

export interface Signal {
  id: string;
  timestamp: UTCTimestamp;
  product: ProductId;
  side: OrderSide;
  confidence: number;
  entry: number;
  stopLoss: number;
  takeProfit: number;
  riskAmount: number;
  metadata?: Record<string, unknown>;
}

export interface Position {
  id: string;
  signalId: string;
  product: ProductId;
  side: OrderSide;
  entryPrice: number;
  entryTime: UTCTimestamp;
  size: number;
  stopLoss: number;
  takeProfit: number;
  currentPrice?: number;
  unrealizedPnl?: number;
  realizedPnl?: number;
  exitPrice?: number;
  exitTime?: UTCTimestamp;
  status: 'open' | 'closed';
}

export interface RiskMetrics {
  currentHeat: number;
  dailyPnl: number;
  dailyPnlPercent: number;
  openPositions: number;
  totalRiskAmount: number;
}

export interface SystemState {
  timestamp: UTCTimestamp;
  mode: 'paper' | 'live';
  status: 'running' | 'paused' | 'stopped';
  balance: number;
  positions: Position[];
  riskMetrics: RiskMetrics;
  lastSignalTime?: UTCTimestamp;
  killSwitchActive: boolean;
}

const RawConfigSchema = z
  .object({
    mode: z.enum(['paper', 'live']),
    exchange: z.string().min(1),
    symbols: z.array(ProductId).min(1),
    bars: z
      .object({
        tf_primary: BarInterval,
      })
      .strict(),
    risk: z
      .object({
        per_trade_risk_bp: z.number().int().min(1).max(1000),
        max_heat_bp: z.number().int().min(1).max(1000),
        daily_stop_R: z.number(),
      })
      .strict(),
    signals: z
      .object({
        breakout: z
          .object({
            enabled: z.boolean(),
            adx_min: z.number().min(0),
            donchian_n: z.number().int().min(1),
            atr_pctile_min: z.number().min(0).max(1),
          })
          .strict(),
        vwap_mr: z
          .object({
            enabled: z.boolean(),
            z_abs_min: z.number().min(0),
            adx_max: z.number().min(0),
          })
          .strict(),
      })
      .strict(),
    meta: z
      .object({
        enabled: z.boolean(),
        threshold: z.number().min(0).max(1),
        model_path: z.string().min(1),
      })
      .strict(),
    execution: z
      .object({
        prefer_post_only: z.boolean(),
        partial_tp_R: z.number(),
        trail_atr_mult: z.number(),
        twap: z
          .object({
            slice_secs: z.number().int().min(1),
            max_duration_secs: z.number().int().min(1),
          })
          .strict(),
      })
      .strict(),
    killswitch: z
      .object({
        spread_pctile_max: z.number().min(0).max(1),
        atr_burst_mult: z.number().min(1),
      })
      .strict(),
    limits: z
      .object({
        min_order_usd: z.number().min(1),
        per_symbol_usd_cap: z.number().min(1),
      })
      .strict(),
    logging: z
      .object({
        level: z.enum(['debug', 'info', 'warn', 'error']),
        max_file_size: z.number().min(1),
        max_files: z.number().int().min(1),
      })
      .strict(),
  })
  .strict();

export const ConfigSchema = RawConfigSchema.transform((raw) => ({
  mode: raw.mode,
  exchange: raw.exchange,
  symbols: raw.symbols,
  bars: {
    tfPrimary: raw.bars.tf_primary,
  },
  risk: {
    perTradeRiskBp: raw.risk.per_trade_risk_bp,
    maxHeatBp: raw.risk.max_heat_bp,
    dailyStopR: raw.risk.daily_stop_R,
  },
  signals: {
    breakout: {
      enabled: raw.signals.breakout.enabled,
      adxMin: raw.signals.breakout.adx_min,
      donchianN: raw.signals.breakout.donchian_n,
      atrPctileMin: raw.signals.breakout.atr_pctile_min,
    },
    vwapMr: {
      enabled: raw.signals.vwap_mr.enabled,
      zAbsMin: raw.signals.vwap_mr.z_abs_min,
      adxMax: raw.signals.vwap_mr.adx_max,
    },
  },
  meta: {
    enabled: raw.meta.enabled,
    threshold: raw.meta.threshold,
    modelPath: raw.meta.model_path,
  },
  execution: {
    preferPostOnly: raw.execution.prefer_post_only,
    partialTpR: raw.execution.partial_tp_R,
    trailAtrMult: raw.execution.trail_atr_mult,
    twap: {
      sliceSecs: raw.execution.twap.slice_secs,
      maxDurationSecs: raw.execution.twap.max_duration_secs,
    },
  },
  killswitch: {
    spreadPctileMax: raw.killswitch.spread_pctile_max,
    atrBurstMult: raw.killswitch.atr_burst_mult,
  },
  limits: {
    minOrderUsd: raw.limits.min_order_usd,
    perSymbolUsdCap: raw.limits.per_symbol_usd_cap,
  },
  logging: {
    level: raw.logging.level,
    maxFileSize: raw.logging.max_file_size,
    maxFiles: raw.logging.max_files,
  },
}));

export type Config = z.infer<typeof ConfigSchema>;
