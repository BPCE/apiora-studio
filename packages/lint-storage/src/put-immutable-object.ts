import { PutObjectCommand, S3ServiceException } from '@aws-sdk/client-s3';

import type { S3Client } from '@aws-sdk/client-s3';

import { objectHash } from './object-hash';
import { readImmutableObject } from './read-immutable-object';

import type { ImmutableObjectReference } from './immutable-object';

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
