import { randomUUID } from 'node:crypto';
import {
  cp,
  mkdir,
  readFile,
  rename,
  rm,
  rmdir,
  stat,
  writeFile,
} from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';

import { Injectable } from '@nestjs/common';

import type { StoragePort } from '@shared/ports/storage.port';

import { ConfigurationService } from '@infrastructure/config/configuration.service';

@Injectable()
export class LocalFsStorageAdapter implements StoragePort {
  private readonly root: string;

  constructor(configurationService: ConfigurationService) {
    this.root = resolve(configurationService.storageRoot);
  }

  async writeText(key: string, content: string): Promise<void> {
    const filePath = this.resolvePath(key);
    await mkdir(dirname(filePath), { recursive: true });
    const staging = `${filePath}.${randomUUID()}.tmp`;

    try {
      await writeFile(staging, content, { encoding: 'utf8', flag: 'wx' });
      await rename(staging, filePath);
    } finally {
      await rm(staging, { force: true });
    }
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
      const info = await stat(this.resolvePath(key));
      return info.isFile();
    } catch (error) {
      if (isMissingPathError(error)) {
        return false;
      }

      throw error;
    }
  }

  async writeDirectory(prefix: string, directory: string): Promise<void> {
    const destination = this.resolvePath(prefix);
    await cp(directory, destination, {
      recursive: true,
      errorOnExist: true,
      force: false,
    });
  }

  withDirectory<T>(
    prefix: string,
    use: (directory: string) => Promise<T>,
  ): Promise<T> {
    return use(this.resolvePath(prefix));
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

const isMissingPathError = (error: unknown): boolean => {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return false;
  }

  const code = error.code;
  return code === 'ENOENT' || code === 'ENOTDIR';
};
