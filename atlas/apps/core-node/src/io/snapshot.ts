import { writeFile, readFile, mkdir, readdir, stat } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { clock } from '@/core/clock.js';
import { SystemState } from '@/core/types.js';
import { logger } from '@/core/logger.js';

export interface SnapshotOptions {
  compress?: boolean;
  retentionDays?: number;
  pretty?: boolean;
}

export class SnapshotManager {
  constructor(
    private readonly basePath: string,
    private readonly options: SnapshotOptions = {}
  ) {}

  /**
   * Save a snapshot of the system state
   */
  async save(state: SystemState, label?: string): Promise<string> {
    const timestamp = clock.nowISO().replace(/[:.]/g, '-');
    const filename = label 
      ? `snapshot-${label}-${timestamp}.json`
      : `snapshot-${timestamp}.json`;
    const filePath = resolve(this.basePath, filename);

    // Ensure directory exists
    await mkdir(dirname(filePath), { recursive: true });

    // Serialize state
    const content = this.options.pretty
      ? JSON.stringify(state, null, 2)
      : JSON.stringify(state);

    // Write file
    if (this.options.compress) {
      const { gzip } = await import('node:zlib');
      const { promisify } = await import('node:util');
      const compress = promisify(gzip);
      
      const compressed = await compress(Buffer.from(content));
      await writeFile(`${filePath}.gz`, compressed);
      
      logger.debug('Saved compressed snapshot', { 
        path: `${filePath}.gz`,
        size: compressed.length 
      });
      
      return `${filePath}.gz`;
    } else {
      await writeFile(filePath, content);
      
      logger.debug('Saved snapshot', { 
        path: filePath,
        size: content.length 
      });
      
      return filePath;
    }
  }

  /**
   * Load a snapshot by filename
   */
  async load(filename: string): Promise<SystemState> {
    const filePath = resolve(this.basePath, filename);

    if (filename.endsWith('.gz')) {
      const { gunzip } = await import('node:zlib');
      const { promisify } = await import('node:util');
      const decompress = promisify(gunzip);
      
      const compressed = await readFile(filePath);
      const content = await decompress(compressed);
      
      return JSON.parse(content.toString());
    } else {
      const content = await readFile(filePath, 'utf-8');
      return JSON.parse(content);
    }
  }

  /**
   * Load the most recent snapshot
   */
  async loadLatest(label?: string): Promise<SystemState | null> {
    const snapshots = await this.list(label);
    
    if (snapshots.length === 0) {
      return null;
    }

    // Sort by timestamp (newest first)
    snapshots.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    
    const latest = snapshots[0];
    if (!latest) {
      return null;
    }
    
    return this.load(latest.filename);
  }

  /**
   * List all snapshots
   */
  async list(label?: string): Promise<Array<{
    filename: string;
    timestamp: string;
    size: number;
    compressed: boolean;
  }>> {
    try {
      const files = await readdir(this.basePath);
      const snapshots = [];

      for (const file of files) {
        if (!file.startsWith('snapshot-')) continue;
        if (label && !file.includes(`snapshot-${label}-`)) continue;

        const filePath = resolve(this.basePath, file);
        const stats = await stat(filePath);
        
        // Extract timestamp from filename
        const match = file.match(/(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z)/);
        if (!match) continue;

        snapshots.push({
          filename: file,
          timestamp: match[1]!.replace(/-/g, ':').replace('T', 'T').replace('Z', 'Z'),
          size: stats.size,
          compressed: file.endsWith('.gz'),
        });
      }

      return snapshots;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return [];
      }
      throw error;
    }
  }

  /**
   * Clean up old snapshots based on retention policy
   */
  async cleanup(): Promise<number> {
    if (!this.options.retentionDays) {
      return 0;
    }

    const snapshots = await this.list();
    const cutoffTime = clock.addDays(clock.now(), -this.options.retentionDays);
    let deletedCount = 0;

    for (const snapshot of snapshots) {
      const snapshotTime = new Date(snapshot.timestamp).getTime();
      if (snapshotTime < cutoffTime) {
        const filePath = resolve(this.basePath, snapshot.filename);
        const { unlink } = await import('node:fs/promises');
        
        try {
          await unlink(filePath);
          deletedCount++;
          logger.debug('Deleted old snapshot', { filename: snapshot.filename });
        } catch (error) {
          logger.error('Failed to delete snapshot', error);
        }
      }
    }

    if (deletedCount > 0) {
      logger.info(`Cleaned up ${deletedCount} old snapshots`);
    }

    return deletedCount;
  }

  /**
   * Create a checkpoint (named snapshot)
   */
  async checkpoint(state: SystemState, name: string): Promise<string> {
    return this.save(state, `checkpoint-${name}`);
  }

  /**
   * Restore from checkpoint
   */
  async restoreCheckpoint(name: string): Promise<SystemState | null> {
    return this.loadLatest(`checkpoint-${name}`);
  }
}
