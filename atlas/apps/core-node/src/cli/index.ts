import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';
import { resolve } from 'node:path';
import { logger } from '@/core/logger.js';
import { ensureDataDirs, getApiCredentials, getDataPath } from '@/core/env.js';
import { loadConfig } from '@/config/loadConfig.js';
import { clock } from '@/core/clock.js';
import { SnapshotManager } from '@/io/snapshot.js';
import { createLogRotator } from '@/io/logRotate.js';

interface CliArgs {
  config: string;
  mode?: 'paper' | 'live';
  'log-level'?: string;
  'dry-run'?: boolean;
}

const argv = await yargs(hideBin(process.argv))
  .scriptName('atlas')
  .usage('$0 [options]')
  .options({
    config: {
      alias: 'c',
      type: 'string',
      description: 'Path to configuration file',
      demandOption: true,
    },
    mode: {
      alias: 'm',
      type: 'string',
      choices: ['paper', 'live'] as const,
      description: 'Override config mode',
    },
    'log-level': {
      alias: 'l',
      type: 'string',
      choices: ['debug', 'info', 'warn', 'error'] as const,
      description: 'Override log level',
    },
    'dry-run': {
      alias: 'd',
      type: 'boolean',
      description: 'Load config and exit without starting',
      default: false,
    },
  })
  .help()
  .version('0.1.0')
  .parseAsync() as CliArgs;

async function main() {
  try {
    await ensureDataDirs();

    const logFile = resolve(getDataPath('logs'), `atlas-${clock.nowISO().split('T')[0]}.jsonl`);
    await logger.init(logFile);

    if (argv['log-level']) {
      logger.setLevel(argv['log-level'] as any);
    }

    logger.info('Atlas Trading System starting', {
      version: '0.1.0',
      pid: process.pid,
      node: process.version,
    });

    const config = await loadConfig({
      configPath: argv.config,
      validate: true,
    });

    if (!argv['log-level']) {
      logger.setLevel(config.logging.level);
    }

    if (argv.mode) {
      config.mode = argv.mode;
    }

    const logRotator = createLogRotator(logFile, {
      maxSize: config.logging.maxFileSize,
      maxFiles: config.logging.maxFiles,
      compress: true,
    });

    setInterval(async () => {
      await logRotator.checkAndRotate();
    }, 60_000);

    try {
      getApiCredentials(config.mode);
      logger.info('API credentials loaded', { mode: config.mode });
    } catch (error) {
      logger.error('Failed to load API credentials', error);
      process.exit(1);
    }

    const snapshotManager = new SnapshotManager(
      getDataPath('state'),
      {
        compress: true,
        retentionDays: 30,
        pretty: false,
      },
    );

    await snapshotManager.cleanup();

    logger.info('Configuration loaded', {
      mode: config.mode,
      exchange: config.exchange,
      symbols: config.symbols,
      risk: {
        perTradeRiskBp: config.risk.perTradeRiskBp,
        maxHeatBp: config.risk.maxHeatBp,
        dailyStopR: config.risk.dailyStopR,
      },
    });

    if (argv['dry-run']) {
      logger.info('Dry run complete, exiting');
      await logger.close();
      process.exit(0);
    }

    logger.info('Trading engine would start here...');

    const shutdown = async (signal: string) => {
      logger.info(`Received ${signal}, shutting down gracefully...`);
      await logger.close();
      process.exit(0);
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));

    logger.info('System initialized and running');
  } catch (error) {
    logger.error('Fatal error during startup', error);
    await logger.close();
    process.exit(1);
  }
}

main().catch((error) => {
  console.error('Unhandled error:', error);
  process.exit(1);
});

