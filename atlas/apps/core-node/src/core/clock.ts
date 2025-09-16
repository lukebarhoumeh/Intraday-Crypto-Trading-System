import { UTCTimestamp, ISOString } from '@/core/types.js';

/**
 * High-resolution timer for performance measurement
 */
export class Timer {
  private startTime: bigint;

  constructor() {
    this.startTime = process.hrtime.bigint();
  }

  /**
   * Get elapsed time in milliseconds
   */
  elapsed(): number {
    const elapsed = process.hrtime.bigint() - this.startTime;
    return Number(elapsed) / 1_000_000; // Convert nanoseconds to milliseconds
  }

  /**
   * Get elapsed time in microseconds
   */
  elapsedMicros(): number {
    const elapsed = process.hrtime.bigint() - this.startTime;
    return Number(elapsed) / 1_000; // Convert nanoseconds to microseconds
  }

  /**
   * Reset the timer
   */
  reset(): void {
    this.startTime = process.hrtime.bigint();
  }
}

/**
 * Clock utilities for consistent UTC time handling
 */
export const clock = {
  /**
   * Get current UTC timestamp in milliseconds
   */
  now(): UTCTimestamp {
    return Date.now();
  },

  /**
   * Get current UTC date
   */
  nowDate(): Date {
    return new Date();
  },

  /**
   * Get current UTC ISO string
   */
  nowISO(): ISOString {
    return new Date().toISOString();
  },

  /**
   * Convert timestamp to ISO string
   */
  toISO(timestamp: UTCTimestamp): ISOString {
    return new Date(timestamp).toISOString();
  },

  /**
   * Convert ISO string to timestamp
   */
  fromISO(iso: ISOString): UTCTimestamp {
    return new Date(iso).getTime();
  },

  /**
   * Get start of day (00:00:00 UTC) for given timestamp
   */
  startOfDay(timestamp: UTCTimestamp): UTCTimestamp {
    const date = new Date(timestamp);
    date.setUTCHours(0, 0, 0, 0);
    return date.getTime();
  },

  /**
   * Get end of day (23:59:59.999 UTC) for given timestamp
   */
  endOfDay(timestamp: UTCTimestamp): UTCTimestamp {
    const date = new Date(timestamp);
    date.setUTCHours(23, 59, 59, 999);
    return date.getTime();
  },

  /**
   * Add minutes to timestamp
   */
  addMinutes(timestamp: UTCTimestamp, minutes: number): UTCTimestamp {
    return timestamp + minutes * 60 * 1000;
  },

  /**
   * Add hours to timestamp
   */
  addHours(timestamp: UTCTimestamp, hours: number): UTCTimestamp {
    return timestamp + hours * 60 * 60 * 1000;
  },

  /**
   * Add days to timestamp
   */
  addDays(timestamp: UTCTimestamp, days: number): UTCTimestamp {
    return timestamp + days * 24 * 60 * 60 * 1000;
  },

  /**
   * Format timestamp for logging (local timezone)
   */
  formatLog(timestamp?: UTCTimestamp): string {
    const date = new Date(timestamp ?? Date.now());
    return date.toLocaleString('en-US', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      fractionalSecondDigits: 3,
      hour12: false,
    });
  },

  /**
   * Sleep for specified milliseconds
   */
  sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  },

  /**
   * Create a new timer instance
   */
  timer(): Timer {
    return new Timer();
  },
};
