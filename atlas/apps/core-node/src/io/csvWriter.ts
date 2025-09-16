import { createWriteStream, WriteStream } from 'node:fs';
import { mkdir, stat } from 'node:fs/promises';
import { dirname } from 'node:path';

export interface CSVWriterOptions {
  headers?: string[];
  delimiter?: string;
  quote?: string;
  escape?: string;
  newline?: string;
  append?: boolean;
}

export class CSVWriter {
  private stream?: WriteStream;
  private headers: string[];
  private delimiter: string;
  private quote: string;
  private escape: string;
  private newline: string;
  private headerWritten = false;
  private rowCount = 0;

  constructor(
    private readonly filePath: string,
    options: CSVWriterOptions = {}
  ) {
    this.headers = options.headers || [];
    this.delimiter = options.delimiter || ',';
    this.quote = options.quote || '"';
    this.escape = options.escape || '"';
    this.newline = options.newline || '\n';
  }

  /**
   * Initialize the writer
   */
  async init(): Promise<void> {
    // Ensure directory exists
    await mkdir(dirname(this.filePath), { recursive: true });
    
    // Check if file exists and has content
    let fileExists = false;
    try {
      const stats = await stat(this.filePath);
      fileExists = stats.size > 0;
    } catch {
      fileExists = false;
    }

    // Open write stream
    this.stream = createWriteStream(this.filePath, { flags: 'a' });
    
    // Write headers if needed
    if (this.headers.length > 0 && !fileExists) {
      await this.writeHeaders();
    } else {
      this.headerWritten = true;
    }
  }

  /**
   * Write headers
   */
  private async writeHeaders(): Promise<void> {
    if (!this.stream || this.headerWritten) return;

    const headerLine = this.headers
      .map(h => this.escapeField(h))
      .join(this.delimiter) + this.newline;

    return new Promise((resolve, reject) => {
      this.stream!.write(headerLine, (error) => {
        if (error) {
          reject(error);
        } else {
          this.headerWritten = true;
          resolve();
        }
      });
    });
  }

  /**
   * Escape a field value
   */
  private escapeField(value: unknown): string {
    const str = String(value ?? '');
    
    // Check if quoting is needed
    const needsQuoting = 
      str.includes(this.delimiter) ||
      str.includes(this.quote) ||
      str.includes('\n') ||
      str.includes('\r');

    if (!needsQuoting) {
      return str;
    }

    // Escape quotes by doubling them
    const escaped = str.replace(new RegExp(this.quote, 'g'), this.escape + this.quote);
    return this.quote + escaped + this.quote;
  }

  /**
   * Write a row from object (using headers as keys)
   */
  async writeRow(row: Record<string, unknown>): Promise<void> {
    if (!this.stream || !this.stream.writable) {
      throw new Error('CSVWriter not initialized or stream not writable');
    }

    if (this.headers.length === 0) {
      throw new Error('Headers must be set to write objects');
    }

    const values = this.headers.map(header => row[header]);
    await this.writeArray(values);
  }

  /**
   * Write a row from array
   */
  async writeArray(values: unknown[]): Promise<void> {
    if (!this.stream || !this.stream.writable) {
      throw new Error('CSVWriter not initialized or stream not writable');
    }

    const line = values
      .map(v => this.escapeField(v))
      .join(this.delimiter) + this.newline;

    return new Promise((resolve, reject) => {
      this.stream!.write(line, (error) => {
        if (error) {
          reject(error);
        } else {
          this.rowCount++;
          resolve();
        }
      });
    });
  }

  /**
   * Write multiple rows
   */
  async writeRows(rows: Record<string, unknown>[]): Promise<void> {
    for (const row of rows) {
      await this.writeRow(row);
    }
  }

  /**
   * Write multiple arrays
   */
  async writeArrays(arrays: unknown[][]): Promise<void> {
    for (const array of arrays) {
      await this.writeArray(array);
    }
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
      rowCount: this.rowCount,
      headers: this.headers,
      isOpen: !!this.stream && this.stream.writable,
    };
  }
}

/**
 * Helper to write a one-off CSV file
 */
export async function writeCSV(
  filePath: string,
  data: Record<string, unknown>[],
  options?: CSVWriterOptions
): Promise<void> {
  if (data.length === 0) return;

  // Auto-detect headers from first row
  const headers = options?.headers || Object.keys(data[0]!);
  
  const writer = new CSVWriter(filePath, { ...options, headers });
  await writer.init();
  
  try {
    await writer.writeRows(data);
  } finally {
    await writer.close();
  }
}
