import { stat, readdir, unlink, rename } from 'node:fs/promises';
import { resolve, basename, dirname } from 'node:path';
import { createGzip } from 'node:zlib';
import { createReadStream, createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { logger } from '@/core/logger.js';
import { clock } from '@/core/clock.js';

export interface LogRotateOptions {
  maxSize: number;        // Max file size in bytes
  maxFiles: number;       // Max number of rotated files to keep
  compress: boolean;      // Whether to compress rotated files
  datePattern?: string;   // Date pattern for rotated files (default: YYYY-MM-DD)
}

export class LogRotator {
  constructor(
    private readonly logPath: string,
    private readonly options: LogRotateOptions
  ) {}

  /**
   * Check if rotation is needed and perform if necessary
   */
  async checkAndRotate(): Promise<boolean> {
    try {
      const stats = await stat(this.logPath);
      
      if (stats.size >= this.options.maxSize) {
        await this.rotate();
        return true;
      }
      
      return false;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        // File doesn't exist yet, no rotation needed
        return false;
      }
      throw error;
    }
  }

  /**
   * Perform log rotation
   */
  async rotate(): Promise<void> {
    const dir = dirname(this.logPath);
    const base = basename(this.logPath);
    const timestamp = clock.nowISO().replace(/[:.]/g, '-');
    
    // Generate rotated filename
    const rotatedName = base.replace(/\.(\w+)$/, `-${timestamp}.$1`);
    const rotatedPath = resolve(dir, rotatedName);

    // Rename current file
    await rename(this.logPath, rotatedPath);
    logger.info('Rotated log file', { from: this.logPath, to: rotatedPath });

    // Compress if requested
    if (this.options.compress) {
      await this.compressFile(rotatedPath);
    }

    // Clean up old files
    await this.cleanup();
  }

  /**
   * Compress a file using gzip
   */
  private async compressFile(filePath: string): Promise<void> {
    const gzipPath = `${filePath}.gz`;
    
    const source = createReadStream(filePath);
    const destination = createWriteStream(gzipPath);
    const gzip = createGzip({ level: 9 });

    await pipeline(source, gzip, destination);
    await unlink(filePath);
    
    logger.debug('Compressed rotated log', { 
      original: filePath, 
      compressed: gzipPath 
    });
  }

  /**
   * Clean up old rotated files
   */
  private async cleanup(): Promise<void> {
    const dir = dirname(this.logPath);
    const base = basename(this.logPath);
    const basePattern = base.replace(/\.(\w+)$/, '');
    
    // List all files in directory
    const files = await readdir(dir);
    
    // Find rotated files for this log
    const rotatedFiles = files
      .filter(f => f.startsWith(basePattern) && f !== base)
      .sort()
      .reverse(); // Newest first

    // Delete files beyond retention limit
    const filesToDelete = rotatedFiles.slice(this.options.maxFiles);
    
    for (const file of filesToDelete) {
      const filePath = resolve(dir, file);
      try {
        await unlink(filePath);
        logger.debug('Deleted old rotated log', { file });
      } catch (error) {
        logger.error('Failed to delete rotated log', { file, error });
      }
    }
  }

  /**
   * Get list of rotated files
   */
  async listRotatedFiles(): Promise<Array<{
    filename: string;
    size: number;
    timestamp: string;
    compressed: boolean;
  }>> {
    const dir = dirname(this.logPath);
    const base = basename(this.logPath);
    const basePattern = base.replace(/\.(\w+)$/, '');
    
    const files = await readdir(dir);
    const rotatedFiles = [];

    for (const file of files) {
      if (!file.startsWith(basePattern) || file === base) continue;

      const filePath = resolve(dir, file);
      const stats = await stat(filePath);
      
      // Extract timestamp from filename
      const match = file.match(/(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z)/);
      
      rotatedFiles.push({
        filename: file,
        size: stats.size,
        timestamp: match && match[1] ? match[1].replace(/-/g, ':').replace('T', 'T').replace('Z', 'Z') : 'unknown',
        compressed: file.endsWith('.gz'),
      });
    }

    return rotatedFiles.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }

  /**
   * Get total size of all log files (current + rotated)
   */
  async getTotalSize(): Promise<number> {
    let totalSize = 0;

    // Current file
    try {
      const stats = await stat(this.logPath);
      totalSize += stats.size;
    } catch {
      // File might not exist yet
    }

    // Rotated files
    const rotatedFiles = await this.listRotatedFiles();
    for (const file of rotatedFiles) {
      totalSize += file.size;
    }

    return totalSize;
  }
}

/**
 * Create a log rotator with sensible defaults
 */
export function createLogRotator(
  logPath: string,
  options?: Partial<LogRotateOptions>
): LogRotator {
  const defaults: LogRotateOptions = {
    maxSize: 10 * 1024 * 1024,  // 10MB
    maxFiles: 10,
    compress: true,
  };

  return new LogRotator(logPath, { ...defaults, ...options });
}
