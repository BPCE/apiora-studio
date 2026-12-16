import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { S3Client, S3ServiceException } from '@aws-sdk/client-s3';

import { S3StorageAdapter } from '../s3-storage.adapter';
import { encodeSourceDirectory } from '../source-directory';

const BUCKET = 'apiora-source-storage-tests';

describe('S3 source storage failures and cleanup', () => {
  const client = new S3Client({ region: 'us-east-1' });
  const storage = new S3StorageAdapter(client, BUCKET);
  afterEach(() => jest.restoreAllMocks());
  afterAll(() => client.destroy());

  it.each([
    ['NotFound', 404, false],
    ['NoSuchKey', 404, false],
    ['AccessDenied', 403, null],
    ['NotFound', 403, null],
    ['NoSuchBucket', 404, null],
    ['ServiceUnavailable', 503, null],
  ] as const)(
    'distinguishes %s from missing content',
    async (name, httpStatusCode, missing) => {
      const failure = new S3ServiceException({
        name,
        $fault: 'client',
        $metadata: { httpStatusCode },
      });
      jest
        .spyOn(client, 'send')
        .mockImplementationOnce(() => {
          throw failure;
        })
        .mockImplementation(() => ({}));
      if (missing === false)
        await expect(
          storage.exists('rulesets/sources/default/cache'),
        ).resolves.toBe(false);
      else
        await expect(
          storage.exists('rulesets/sources/default/cache'),
        ).rejects.toBe(failure);
    },
  );

  it('propagates transport errors instead of claiming absence', async () => {
    const failure = new Error('Connection timed out');
    jest.spyOn(client, 'send').mockImplementation(() => {
      throw failure;
    });
    await expect(storage.exists('rulesets/sources/default/cache')).rejects.toBe(
      failure,
    );
  });

  it('cleans materialized directories after both success and callback failure', async () => {
    const root = await mkdtemp(join(tmpdir(), 'apiora-source-fixture-'));
    try {
      await writeFile(join(root, 'main.yaml'), 'rules: {}');
      const archive = await encodeSourceDirectory(root);
      jest.spyOn(storage, 'readText').mockResolvedValue(archive);
      let materialized = '';
      await storage.withDirectory(
        'rulesets/sources/default/cache',
        async (directory) => {
          materialized = directory;
          expect(await readFile(join(directory, 'main.yaml'), 'utf8')).toBe(
            'rules: {}',
          );
        },
      );
      await expect(readFile(join(materialized, 'main.yaml'))).rejects.toThrow();
      await expect(
        storage.withDirectory('rulesets/sources/default/cache', (directory) => {
          materialized = directory;
          return Promise.reject(new Error('Invalid ruleset'));
        }),
      ).rejects.toThrow('Invalid ruleset');
      await expect(readFile(join(materialized, 'main.yaml'))).rejects.toThrow();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('never deletes a neighboring prefix or an immutable bundle', async () => {
    const send = jest.spyOn(client, 'send').mockImplementation(() => ({}));
    await storage.deletePrefix('catalog/rulesets-global/customer');
    expect(send.mock.calls[0][0].input).toEqual(
      expect.objectContaining({
        Prefix: 'storage/catalog/rulesets-global/customer/',
      }),
    );
  });
});
