import { createWriteStream, WriteStream } from 'node:fs';
import { resolve } from 'node:path';
import { env, getDataPath } from '@/core/env.js';
import { clock } from '@/core/clock.js';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  data?: unknown;
  error?: {
    name: string;
    message: string;
    stack?: string;
  };
}

class Logger {
  private static instance: Logger;
  private fileStream?: WriteStream;
  private logFile?: string;
  private readonly levels: Record<LogLevel, number> = {
    debug: 0,
    info: 1,
    warn: 2,
    error: 3,
  };
  private currentLevel: number;

  private constructor() {
    this.currentLevel = this.levels[env.LOG_LEVEL];
  }

  static getInstance(): Logger {
    if (!Logger.instance) {
      Logger.instance = new Logger();
    }
    return Logger.instance;
  }

  /**
   * Initialize file logging
   */
  async init(logFile?: string): Promise<void> {
    if (this.fileStream) {
      await this.close();
    }

    this.logFile = logFile || resolve(getDataPath('logs'), `atlas-${clock.nowISO().split('T')[0]}.jsonl`);
    
    // Ensure log directory exists
    const { mkdir } = await import('node:fs/promises');
    await mkdir(resolve(getDataPath('logs')), { recursive: true });

    this.fileStream = createWriteStream(this.logFile, { flags: 'a' });
  }

  /**
   * Close file stream
   */
  async close(): Promise<void> {
    return new Promise((resolve) => {
      if (this.fileStream) {
        this.fileStream.end(() => {
          this.fileStream = undefined;
          resolve();
        });
      } else {
        resolve();
      }
    });
  }

  /**
   * Set log level dynamically
   */
  setLevel(level: LogLevel): void {
    this.currentLevel = this.levels[level];
  }

  /**
   * Core logging method
   */
  private log(level: LogLevel, message: string, data?: unknown): void {
    if (this.levels[level] < this.currentLevel) {
      return;
    }

    const entry: LogEntry = {
      timestamp: clock.nowISO(),
      level,
      message,
    };

    // Handle errors specially
    if (data instanceof Error) {
      entry.error = {
        name: data.name,
        message: data.message,
        stack: data.stack,
      };
    } else if (data !== undefined) {
      entry.data = data;
    }

    // Console output with color
    const colors = {
      debug: '\x1b[36m', // cyan
      info: '\x1b[32m',  // green
      warn: '\x1b[33m',  // yellow
      error: '\x1b[31m', // red
    };
    const reset = '\x1b[0m';
    const timestamp = clock.formatLog();
    const prefix = `[${timestamp}] ${colors[level]}${level.toUpperCase().padEnd(5)}${reset}`;
    
    console.log(`${prefix} ${message}`);
    if (entry.data) {
      console.log(JSON.stringify(entry.data, null, 2));
    }
    if (entry.error) {
      console.error(entry.error.stack || entry.error.message);
    }

    // File output as JSONL
    if (this.fileStream && this.fileStream.writable) {
      this.fileStream.write(JSON.stringify(entry) + '\n');
    }
  }

  debug(message: string, data?: unknown): void {
    this.log('debug', message, data);
  }

  info(message: string, data?: unknown): void {
    this.log('info', message, data);
  }

  warn(message: string, data?: unknown): void {
    this.log('warn', message, data);
  }

  error(message: string, error?: unknown): void {
    this.log('error', message, error);
  }

  /**
   * Log with timing
   */
  time(label: string): () => void {
    const timer = clock.timer();
    this.debug(`[TIMER] ${label} started`);
    
    return () => {
      const elapsed = timer.elapsed();
      this.debug(`[TIMER] ${label} completed`, { elapsed: `${elapsed.toFixed(2)}ms` });
    };
  }
}

// Export singleton instance
export const logger = Logger.getInstance();
