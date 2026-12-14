import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, stat, writeFile, unlink, rename } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import { dirname, join, normalize, resolve, isAbsolute } from 'node:path';

/**
 * Object storage abstraction.
 *
 * V1 ships a filesystem implementation. The interface mirrors the subset of
 * S3 semantics we need (put/get/delete by key, no listing required yet), so
 * migrating to S3/R2 later means writing one adapter — no call-site changes.
 */
export interface StorageProvider {
  readonly kind: 'filesystem' | 's3';
  put(key: string, data: Buffer, contentType: string): Promise<StorageObject>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
  /** Public URL for serving the object (filesystem: /media/... via the app). */
  publicUrl(key: string): string;
  /** Absolute local path when the provider is filesystem-backed, else null. */
  localPath(key: string): string | null;
}

export interface StorageObject {
  key: string;
  bytes: number;
  contentType: string;
  etag: string;
}

export class FilesystemStorage implements StorageProvider {
  readonly kind = 'filesystem' as const;

  private readonly root: string;

  constructor(
    root: string,
    private readonly urlPrefix = '/media',
  ) {
    // Recreate the root if it vanished (e.g. an overzealous cleanup removed
    // the volume dir): a bind-mounted container keeps the STALE unlinked
    // inode until restart, but every fresh process must at least be able to
    // create and use the root rather than fail every read/write.
    this.root = resolve(root);
    mkdirSync(this.root, { recursive: true });
  }

  localPath(key: string): string {
    return join(this.root, this.assertSafe(key));
  }

  async put(key: string, data: Buffer, contentType: string): Promise<StorageObject> {
    const safe = this.assertSafe(key);
    const path = join(this.root, safe);
    await mkdir(dirname(path), { recursive: true });
    const temporary = `${path}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, data, { flag: 'wx' });
      await rename(temporary, path);
    } finally {
      await unlink(temporary).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
      });
    }
    return {
      key: safe,
      bytes: data.byteLength,
      contentType,
      etag: createHash('md5').update(data).digest('hex'),
    };
  }

  async get(key: string): Promise<Buffer> {
    return readFile(join(this.root, this.assertSafe(key)));
  }

  async delete(key: string): Promise<void> {
    await unlink(join(this.root, this.assertSafe(key))).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
  }

  async exists(key: string): Promise<boolean> {
    try {
      await stat(join(this.root, this.assertSafe(key)));
      return true;
    } catch {
      return false;
    }
  }

  publicUrl(key: string): string {
    return `${this.urlPrefix}/${this.assertSafe(key)}`;
  }

  /** Reject path traversal and absolute keys. */
  private assertSafe(key: string): string {
    if (!key || key.includes('\0') || key === '.' || key.startsWith('/') || key.includes('\\'))
      throw new Error(`unsafe storage key: ${key}`);
    const normalized = normalize(key);
    if (normalized.startsWith('..') || normalized.includes('../')) {
      throw new Error(`unsafe storage key: ${key}`);
    }
    return normalized;
  }
}

let defaultStorage: StorageProvider | null = null;

/** Process-wide storage provider (filesystem rooted at STORAGE_DIR). */
export function getStorage(): StorageProvider {
  if (!defaultStorage) {
    const root = process.env['STORAGE_DIR'] ?? '';
    if (!isAbsolute(root))
      throw new Error('STORAGE_DIR must be absolute and shared by web and worker');
    defaultStorage = new FilesystemStorage(root);
  }
  return defaultStorage;
}

export function setStorage(provider: StorageProvider): void {
  defaultStorage = provider;
}
