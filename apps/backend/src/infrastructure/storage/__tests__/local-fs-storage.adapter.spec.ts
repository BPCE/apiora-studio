import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { LocalFsStorageAdapter } from '../local-fs-storage.adapter';

import type { ConfigurationService } from '@infrastructure/config/configuration.service';

describe('LocalFsStorageAdapter.exists', () => {
  let root: string;
  let adapter: LocalFsStorageAdapter;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'apiora-storage-'));
    adapter = new LocalFsStorageAdapter({
      storageRoot: root,
    } as unknown as ConfigurationService);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('returns true after writeText and false for a missing file', async () => {
    await expect(adapter.exists('w/ws/spec.yaml')).resolves.toBe(false);

    await adapter.writeText('w/ws/spec.yaml', 'openapi: 3.0.3\n');

    await expect(adapter.exists('w/ws/spec.yaml')).resolves.toBe(true);
  });

  it('does not treat a sibling file as the requested key', async () => {
    await writeFile(join(root, 'other.yaml'), 'x: 1\n', 'utf8');

    await expect(adapter.exists('spec.yaml')).resolves.toBe(false);
  });

  it('returns false when the key is a directory', async () => {
    await mkdir(join(root, 'w'), { recursive: true });

    await expect(adapter.exists('w')).resolves.toBe(false);
  });
});
