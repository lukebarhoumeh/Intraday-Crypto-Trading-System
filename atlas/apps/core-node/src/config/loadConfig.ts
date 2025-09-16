import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parse } from 'yaml';
import { Config, ConfigSchema } from '@/core/types.js';
import { logger } from '@/core/logger.js';

export interface LoadConfigOptions {
  configPath: string;
  validate?: boolean;
}

export async function loadConfig(options: LoadConfigOptions): Promise<Config> {
  const { configPath, validate = true } = options;

  try {
    const absolutePath = resolve(configPath);
    logger.debug('Loading config', { path: absolutePath });

    const content = await readFile(absolutePath, 'utf-8');
    const rawConfig = parse(content);

    if (validate) {
      const result = ConfigSchema.safeParse(rawConfig);
      if (!result.success) {
        logger.error('Invalid configuration', {
          errors: result.error.errors,
          path: absolutePath,
        });
        throw new Error(
          `Configuration validation failed: ${result.error.errors.map((e) => e.message).join(', ')}`,
        );
      }

      logger.info('Configuration loaded and validated', {
        mode: result.data.mode,
        exchange: result.data.exchange,
        symbols: result.data.symbols,
      });

      return result.data;
    }

    logger.warn('Configuration loaded without validation');
    return rawConfig as Config;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new Error(`Configuration file not found: ${configPath}`);
    }
    throw error;
  }
}

export function mergeConfig(base: Config, overrides: Partial<Config>): Config {
  return {
    ...base,
    ...overrides,
    bars: {
      ...base.bars,
      ...(overrides.bars || {}),
    },
    risk: {
      ...base.risk,
      ...(overrides.risk || {}),
    },
    signals: {
      breakout: {
        ...base.signals.breakout,
        ...(overrides.signals?.breakout || {}),
      },
      vwapMr: {
        ...base.signals.vwapMr,
        ...(overrides.signals?.vwapMr || {}),
      },
    },
    meta: {
      ...base.meta,
      ...(overrides.meta || {}),
    },
    execution: {
      ...base.execution,
      ...(overrides.execution || {}),
      twap: {
        ...base.execution.twap,
        ...(overrides.execution?.twap || {}),
      },
    },
    killswitch: {
      ...base.killswitch,
      ...(overrides.killswitch || {}),
    },
    limits: {
      ...base.limits,
      ...(overrides.limits || {}),
    },
    logging: {
      ...base.logging,
      ...(overrides.logging || {}),
    },
  };
}

export function getDefaultConfig(mode: 'paper' | 'live'): Config {
  const baseRisk = {
    perTradeRiskBp: 50,
    maxHeatBp: 300,
    dailyStopR: -2,
  };

  const common: Config = {
    mode,
    exchange: mode === 'paper' ? 'coinbase-advanced-sandbox' : 'coinbase-advanced',
    symbols: ['BTC-USD', 'ETH-USD'],
    bars: {
      tfPrimary: '5m',
    },
    risk: { ...baseRisk },
    signals: {
      breakout: {
        enabled: true,
        adxMin: 18,
        donchianN: 20,
        atrPctileMin: 0.6,
      },
      vwapMr: {
        enabled: true,
        zAbsMin: 1.2,
        adxMax: 14,
      },
    },
    meta: {
      enabled: false,
      threshold: 0.62,
      modelPath: './var/models/metalabel_latest.onnx',
    },
    execution: {
      preferPostOnly: true,
      partialTpR: 1,
      trailAtrMult: 1,
      twap: {
        sliceSecs: 10,
        maxDurationSecs: 180,
      },
    },
    killswitch: {
      spreadPctileMax: 0.98,
      atrBurstMult: 3,
    },
    limits: {
      minOrderUsd: 25,
      perSymbolUsdCap: 250,
    },
    logging: {
      level: mode === 'paper' ? 'debug' : 'info',
      maxFileSize: 10 * 1024 * 1024,
      maxFiles: 10,
    },
  };

  return common;
}
