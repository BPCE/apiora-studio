import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3ServiceException,
} from '@aws-sdk/client-s3';

import type { S3Client } from '@aws-sdk/client-s3';
import type { StoragePort } from '@shared/ports/storage.port';

import {
  decodeSourceDirectory,
  encodeSourceDirectory,
  MAX_SOURCE_ARCHIVE_BYTES,
} from './source-directory';

const SOURCE_FILE = '.apiora-source.json';

/** Mutable source/legacy storage; immutable snapshots and published bundles keep their adapters. */
export class S3StorageAdapter implements StoragePort {
  constructor(
    private readonly client: S3Client,
    private readonly bucket: string,
  ) {}

  private key(key: string): string {
    if (
      !key ||
      key.startsWith('/') ||
      key.includes('\\') ||
      key.includes('\0') ||
      key.split('/').some((part) => !part || part === '.' || part === '..')
    )
      throw new Error('Invalid storage key');
    return `storage/${key}`;
  }

  async writeText(key: string, content: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: this.key(key),
        Body: content,
        ContentType: 'text/plain; charset=utf-8',
      }),
    );
  }

  async readText(key: string): Promise<string> {
    const result = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: this.key(key) }),
    );
    if (!result.Body) throw new Error('Stored object body is missing');
    const chunks: Buffer[] = [];
    let size = 0;
    try {
      for await (const chunk of result.Body as AsyncIterable<Uint8Array>) {
        size += chunk.length;
        if (size > MAX_SOURCE_ARCHIVE_BYTES)
          throw new Error('Stored source exceeds size limit');
        chunks.push(Buffer.from(chunk));
      }
      return Buffer.concat(chunks).toString('utf8');
    } finally {
      if ('destroy' in result.Body && typeof result.Body.destroy === 'function')
        result.Body.destroy();
    }
  }

  async exists(key: string): Promise<boolean> {
    try {
      await this.client.send(
        new HeadObjectCommand({ Bucket: this.bucket, Key: this.key(key) }),
      );
      return true;
    } catch (error) {
      if (
        error instanceof S3ServiceException &&
        error.$metadata.httpStatusCode === 404 &&
        (error.name === 'NotFound' || error.name === 'NoSuchKey')
      ) {
        // HEAD can report the same 404 for a missing bucket and a missing key.
        await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
        return false;
      }
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: this.key(key) }),
    );
  }

  async deletePrefix(prefix: string): Promise<void> {
    const key = `${this.key(prefix.replace(/\/+$/, ''))}/`;
    // Always relist the first page after deletion; continuation tokens may refer to deleted keys.
    while (true) {
      const page = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: key,
          MaxKeys: 1000,
        }),
      );
      const objects = (page.Contents ?? []).flatMap((item) =>
        item.Key ? [{ Key: item.Key }] : [],
      );
      if (!objects.length) return;
      const result = await this.client.send(
        new DeleteObjectsCommand({
          Bucket: this.bucket,
          Delete: { Objects: objects, Quiet: true },
        }),
      );
      if (result.Errors?.length) throw new Error('S3 prefix deletion failed');
    }
  }

  async writeDirectory(prefix: string, directory: string): Promise<void> {
    const key = `${prefix}/${SOURCE_FILE}`;
    const content = await encodeSourceDirectory(directory);
    await this.writeText(key, content);
    if ((await this.readText(key)) !== content)
      throw new Error('Stored source archive verification failed');
  }

  async withDirectory<T>(
    prefix: string,
    use: (directory: string) => Promise<T>,
  ): Promise<T> {
    const content = await this.readText(`${prefix}/${SOURCE_FILE}`);
    const directory = await mkdtemp(join(tmpdir(), 'apiora-source-'));
    try {
      await decodeSourceDirectory(content, directory);
      return await use(directory);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
}
