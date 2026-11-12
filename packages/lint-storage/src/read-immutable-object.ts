import { GetObjectCommand, S3ServiceException } from '@aws-sdk/client-s3';

import type { S3Client } from '@aws-sdk/client-s3';

import {
  SnapshotIntegrityError,
  SnapshotNotFoundError,
} from './immutable-object';
import { objectHash } from './object-hash';

import type { ImmutableObjectReference } from './immutable-object';

export async function readImmutableObject(
  client: S3Client,
  bucket: string,
  reference: ImmutableObjectReference,
  options: { maxBytes?: number; signal?: AbortSignal } = {},
) {
  if (
    !Number.isSafeInteger(reference.byteLength) ||
    reference.byteLength < 0 ||
    reference.byteLength > (options.maxBytes ?? Infinity) ||
    !/^[a-f0-9]{64}$/.test(reference.contentHash)
  )
    throw new SnapshotIntegrityError(
      'Invalid immutable object size or SHA-256',
    );

  if (reference.bucket !== bucket)
    throw new Error('Unexpected snapshot bucket');

  try {
    const result = await client.send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: reference.key,
        VersionId: reference.versionId ?? undefined,
      }),
      { abortSignal: options.signal },
    );

    if (!result.Body)
      throw new SnapshotIntegrityError('Snapshot body is missing');

    const chunks: Buffer[] = [];
    let length = 0;

    try {
      for await (const chunk of result.Body as AsyncIterable<Uint8Array>) {
        options.signal?.throwIfAborted();
        length += chunk.length;

        if (
          length > reference.byteLength ||
          length > (options.maxBytes ?? Infinity)
        )
          throw new SnapshotIntegrityError(
            'Immutable object exceeds expected size',
          );

        chunks.push(Buffer.from(chunk));
      }
    } finally {
      if ('destroy' in result.Body && typeof result.Body.destroy === 'function')
        result.Body.destroy();
    }

    const bytes = Buffer.concat(chunks);

    if (
      bytes.length !== reference.byteLength ||
      objectHash(bytes) !== reference.contentHash
    )
      throw new SnapshotIntegrityError(
        'Snapshot SHA-256 or byte length mismatch',
      );

    return { bytes, versionId: result.VersionId ?? null };
  } catch (error) {
    if (
      error instanceof S3ServiceException &&
      ['NoSuchKey', 'NoSuchVersion'].includes(error.name)
    )
      throw new SnapshotNotFoundError('Snapshot does not exist', {
        cause: error,
      });

    throw error;
  }
}
