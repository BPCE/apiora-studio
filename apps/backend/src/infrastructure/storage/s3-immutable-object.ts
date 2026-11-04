import { createHash } from 'node:crypto';

import {
  GetObjectCommand,
  PutObjectCommand,
  S3ServiceException,
} from '@aws-sdk/client-s3';

import type { S3Client } from '@aws-sdk/client-s3';
import type { ImmutableObjectReference } from '@shared/ports/immutable-object-reference';

import {
  SnapshotIntegrityError,
  SnapshotNotFoundError,
} from '@modules/project/domain/ports/spec-snapshot.port';

export const objectHash = (bytes: Uint8Array) =>
  createHash('sha256').update(bytes).digest('hex');
export async function readImmutableObject(
  client: S3Client,
  bucket: string,
  reference: ImmutableObjectReference,
) {
  if (reference.bucket !== bucket)
    throw new Error('Unexpected snapshot bucket');
  try {
    const result = await client.send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: reference.key,
        VersionId: reference.versionId ?? undefined,
      }),
    );
    if (!result.Body)
      throw new SnapshotIntegrityError('Snapshot body is missing');
    const bytes = Buffer.from(await result.Body.transformToByteArray());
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
export async function putImmutableObject(
  client: S3Client,
  bucket: string,
  key: string,
  bytes: Uint8Array,
  contentType: string,
) {
  const reference: ImmutableObjectReference = {
    bucket,
    key,
    versionId: null,
    contentHash: objectHash(bytes),
    byteLength: bytes.length,
  };
  try {
    const result = await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: bytes,
        ContentType: contentType,
        IfNoneMatch: '*',
      }),
    );
    reference.versionId = result.VersionId ?? null;
  } catch (error) {
    if (
      !(error instanceof S3ServiceException) ||
      error.$metadata.httpStatusCode !== 412
    )
      throw error;
  }
  reference.versionId = (
    await readImmutableObject(client, bucket, reference)
  ).versionId;
  return reference;
}
