import { mkdir, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';

import { Injectable } from '@nestjs/common';

import { ConfigurationService } from '@infrastructure/config/configuration.service';

import type { StoragePort } from './storage.port';

@Injectable()
export class LocalFsStorageAdapter implements StoragePort {
  private readonly root: string;

  constructor(configurationService: ConfigurationService) {
    this.root = resolve(configurationService.storageRoot);
  }

  async writeText(key: string, content: string): Promise<void> {
    const filePath = this.resolvePath(key);
    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(filePath, content, 'utf8');
  }

  async readText(key: string): Promise<string> {
    return readFile(this.resolvePath(key), 'utf8');
  }

  async delete(key: string): Promise<void> {
    const filePath = this.resolvePath(key);
    await rm(filePath, { force: true });
  }

  async deletePrefix(prefix: string): Promise<void> {
    const normalized = prefix.replace(/\/+$/, '');
    if (!normalized) {
      throw new Error('Invalid storage key');
    }
    const dirPath = this.resolvePath(normalized);
    await rm(dirPath, { recursive: true, force: true });
    await this.pruneEmptyParents(dirname(dirPath));
  }

  async exists(key: string): Promise<boolean> {
    try {
      await readFile(this.resolvePath(key));
      return true;
    } catch {
      return false;
    }
  }

  private async pruneEmptyParents(dirPath: string): Promise<void> {
    let current = dirPath;
    while (current !== this.root) {
      const relativePath = relative(this.root, current);
      if (!relativePath || relativePath.startsWith('..')) {
        break;
      }
      try {
        await rmdir(current);
      } catch {
        break;
      }
      current = dirname(current);
    }
  }

  private resolvePath(key: string): string {
    if (!key || key.includes('..')) {
      throw new Error('Invalid storage key');
    }
    const fullPath = resolve(this.root, key);
    const relativePath = relative(this.root, fullPath);
    if (!relativePath || relativePath.startsWith('..')) {
      throw new Error('Invalid storage key');
    }
    return fullPath;
  }
}
