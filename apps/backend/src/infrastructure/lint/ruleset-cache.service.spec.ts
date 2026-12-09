import { mock } from 'jest-mock-extended';

import type { StoragePort } from '@shared/ports/storage.port';
import type { StorageInitializationLockPort } from '@shared/ports/storage-initialization-lock.port';

import { RulesetCacheService } from './ruleset-cache.service';

import type { ConfigurationService } from '../config/configuration.service';

describe('S3 source bootstrap failures', () => {
  it.each(['Access denied', 'Connection timed out', 'S3 unavailable'])(
    'does not clone or publish after %s',
    async (message) => {
      const config = mock<ConfigurationService>({
        rulesetSource: {
          kind: 'repo',
          repoUrl: 'https://invalid.example/rules.git',
          ref: 'main',
        },
      });
      const storage = mock<StoragePort>();
      const lock = mock<StorageInitializationLockPort>();
      lock.withLock.mockImplementation((_key, work) => work());
      const error = new Error(message);
      storage.exists.mockRejectedValue(error);
      const service = new RulesetCacheService(config, storage, lock);
      await expect(service.ensureReady()).rejects.toBe(error);
      expect(storage.writeDirectory.mock.calls).toHaveLength(0);
      expect(storage.withDirectory.mock.calls).toHaveLength(0);
      expect(service.getOverlayPath()).toBeUndefined();
    },
  );
});
