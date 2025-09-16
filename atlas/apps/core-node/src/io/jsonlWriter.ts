import { createWriteStream, WriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { clock } from '@/core/clock.js';

export interface JSONLWriterOptions {
  maxSize?: number; // Max file size in bytes before rotation
  compress?: boolean; // Whether to compress rotated files
}

export class JSONLWriter<T = unknown> {
  private stream?: WriteStream;
  private currentSize = 0;
  private writeCount = 0;

  constructor(
    private readonly filePath: string,
    private readonly options: JSONLWriterOptions = {}
  ) {}

  /**
   * Initialize the writer
   */
  async init(): Promise<void> {
    // Ensure directory exists
    await mkdir(dirname(this.filePath), { recursive: true });
    
    // Open write stream in append mode
    this.stream = createWriteStream(this.filePath, { flags: 'a' });
    
    // Track current file size
    const { stat } = await import('node:fs/promises');
    try {
      const stats = await stat(this.filePath);
      this.currentSize = stats.size;
    } catch {
      this.currentSize = 0;
    }
  }

  /**
   * Write a single record
   */
  async write(record: T): Promise<void> {
    if (!this.stream || !this.stream.writable) {
      throw new Error('JSONLWriter not initialized or stream not writable');
    }

    const line = JSON.stringify(record) + '\n';
    const bytes = Buffer.byteLength(line);

    // Check if rotation is needed
    if (this.options.maxSize && this.currentSize + bytes > this.options.maxSize) {
      await this.rotate();
    }

    return new Promise((resolve, reject) => {
      this.stream!.write(line, (error) => {
        if (error) {
          reject(error);
        } else {
          this.currentSize += bytes;
          this.writeCount++;
          resolve();
        }
      });
    });
  }

  /**
   * Write multiple records
   */
  async writeMany(records: T[]): Promise<void> {
    for (const record of records) {
      await this.write(record);
    }
  }

  /**
   * Write with metadata
   */
  async writeWithMeta(record: T, meta?: Record<string, unknown>): Promise<void> {
    const wrapped = {
      timestamp: clock.nowISO(),
      data: record,
      ...(meta && { meta }),
    };
    await this.write(wrapped as T);
  }

  /**
   * Rotate the current file
   */
  private async rotate(): Promise<void> {
    if (!this.stream) return;

    // Close current stream
    await this.close();

    // Generate rotation filename
    const timestamp = clock.nowISO().replace(/[:.]/g, '-');
    const ext = this.filePath.endsWith('.jsonl') ? '.jsonl' : '';
    const base = this.filePath.replace(/\.jsonl$/, '');
    const rotatedPath = `${base}-${timestamp}${ext}`;

    // Rename current file
    const { rename } = await import('node:fs/promises');
    try {
      await rename(this.filePath, rotatedPath);
    } catch (error) {
      // File might not exist yet
    }

    // Compress if requested
    if (this.options.compress) {
      await this.compressFile(rotatedPath);
    }

    // Reinitialize with new file
    await this.init();
  }

  /**
   * Compress a file using gzip
   */
  private async compressFile(filePath: string): Promise<void> {
    const { createReadStream } = await import('node:fs');
    const { createGzip } = await import('node:zlib');
    const { pipeline } = await import('node:stream/promises');

    const source = createReadStream(filePath);
    const destination = createWriteStream(`${filePath}.gz`);
    const gzip = createGzip();

    await pipeline(source, gzip, destination);

    // Remove original file
    const { unlink } = await import('node:fs/promises');
    await unlink(filePath);
  }

  /**
   * Flush the stream
   */
  async flush(): Promise<void> {
    if (!this.stream) return;

    return new Promise((resolve) => {
      this.stream!.once('drain', resolve);
      const needsDrain = !this.stream!.write('');
      if (!needsDrain) {
        resolve();
      }
    });
  }

  /**
   * Close the writer
   */
  async close(): Promise<void> {
    if (!this.stream) return;

    return new Promise((resolve) => {
      this.stream!.end(() => {
        this.stream = undefined;
        resolve();
      });
    });
  }

  /**
   * Get write statistics
   */
  getStats() {
    return {
      filePath: this.filePath,
      currentSize: this.currentSize,
      writeCount: this.writeCount,
      isOpen: !!this.stream && this.stream.writable,
    };
  }
}
