import { existsSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const appRoot = resolve(__dirname, '..', '..');
const appsRoot = resolve(appRoot, '..');
const workspaceRoot = resolve(appsRoot, '..'); // atlas/
const repoRoot = resolve(workspaceRoot, '..'); // project root

const envCandidates = [
  resolve(repoRoot, '.env.local'),
  resolve(workspaceRoot, '.env.local'),
  resolve(appRoot, '.env.local'),
  resolve(repoRoot, '.env'),
];

for (const candidate of envCandidates) {
  if (existsSync(candidate)) {
    loadEnv({ path: candidate, override: true });
  }
}

const defaultDataDir = resolve(workspaceRoot, 'var');

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
    DATA_DIR: z.string(),
    COINBASE_API_KEY: z.string().min(1, 'Required when running live').optional(),
    COINBASE_API_SECRET: z.string().min(1, 'Required when running live').optional(),
    COINBASE_API_PASSPHRASE: z.string().min(1, 'Required when running live').optional(),
    COINBASE_SANDBOX_API_KEY: z.string().min(1, 'Required when running paper with dedicated sandbox keys').optional(),
    COINBASE_SANDBOX_API_SECRET: z.string().min(1, 'Required when running paper with dedicated sandbox keys').optional(),
    COINBASE_SANDBOX_API_PASSPHRASE: z.string().min(1, 'Required when running paper with dedicated sandbox keys').optional(),
    CONFIRM_LIVE: z.enum(['NO', 'YES']).default('NO'),
  })
  .transform((raw) => ({
    ...raw,
    DATA_DIR: isAbsolute(raw.DATA_DIR) ? raw.DATA_DIR : resolve(workspaceRoot, raw.DATA_DIR),
  }));

type Env = z.infer<typeof envSchema>;

function parseEnv(): Env {
  try {
    const hydrated = {
      DATA_DIR: process.env.DATA_DIR ?? defaultDataDir,
      ...process.env,
    };
    return envSchema.parse(hydrated);
  } catch (error) {
    if (error instanceof z.ZodError) {
      console.error('Invalid environment configuration:');
      for (const issue of error.errors) {
        const path = issue.path.join('.') || '(root)';
        console.error(`  - ${path}: ${issue.message}`);
      }
      process.exit(1);
    }
    throw error;
  }
}

export const env = Object.freeze(parseEnv());

export const paths = Object.freeze({
  appRoot,
  workspaceRoot,
  repoRoot,
});

export const getDataPath = (...segments: string[]): string => {
  return resolve(env.DATA_DIR, ...segments);
};

export interface ApiCredentials {
  apiKey: string;
  apiSecret: string;
  passphrase: string;
}

export const getApiCredentials = (mode: 'paper' | 'live'): ApiCredentials => {
  if (mode === 'paper') {
    const apiKey = env.COINBASE_SANDBOX_API_KEY ?? env.COINBASE_API_KEY;
    const apiSecret = env.COINBASE_SANDBOX_API_SECRET ?? env.COINBASE_API_SECRET;
    const passphrase = env.COINBASE_SANDBOX_API_PASSPHRASE ?? env.COINBASE_API_PASSPHRASE;
    if (!apiKey || !apiSecret || !passphrase) {
      throw new Error('Missing Coinbase sandbox API credentials. Provide *_SANDBOX_* or fall back to live keys in .env.local');
    }
    return { apiKey, apiSecret, passphrase };
  }

  if (!env.COINBASE_API_KEY || !env.COINBASE_API_SECRET || !env.COINBASE_API_PASSPHRASE) {
    throw new Error('Missing Coinbase live API credentials. Set COINBASE_API_KEY/SECRET/PASSPHRASE in .env.local');
  }

  return {
    apiKey: env.COINBASE_API_KEY,
    apiSecret: env.COINBASE_API_SECRET,
    passphrase: env.COINBASE_API_PASSPHRASE,
  };
};

export async function ensureDataDirs(): Promise<void> {
  const { mkdir } = await import('node:fs/promises');
  const required = ['logs', 'bars', 'state', 'models'];
  await Promise.all(required.map((segment) => mkdir(getDataPath(segment), { recursive: true })));
}
