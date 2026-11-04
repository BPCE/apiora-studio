import { createHash } from 'node:crypto';

import {
  GetObjectCommand,
  PutObjectCommand,
  S3ServiceException,
} from '@aws-sdk/client-s3';

import type { S3Client } from '@aws-sdk/client-s3';

import {
  SnapshotIntegrityError,
  SnapshotNotFoundError,
} from '@modules/project/domain/ports/spec-snapshot.port';

import type {
  SpecSnapshotPort,
  SpecSnapshotReference,
} from '@modules/project/domain/ports/spec-snapshot.port';

const hash = (bytes: Uint8Array) =>
  createHash('sha256').update(bytes).digest('hex');

/** The caller owns the S3 client (endpoint, credentials, timeouts and retries). */
export class S3SpecSnapshotAdapter implements SpecSnapshotPort {
  constructor(
    private readonly client: S3Client,
    private readonly bucket: string,
  ) {}

  async put(projectId: string, yaml: string): Promise<SpecSnapshotReference> {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        projectId,
      )
    )
      throw new Error('Invalid project ID');
    const bytes = Buffer.from(yaml, 'utf8');
    const contentHash = hash(bytes);
    const reference: SpecSnapshotReference = {
      bucket: this.bucket,
      key: `projects/${projectId}/snapshots/${contentHash}.yaml`,
      versionId: null,
      contentHash,
      byteLength: bytes.length,
    };
    try {
      const result = await this.client.send(
        new PutObjectCommand({
          Bucket: reference.bucket,
          Key: reference.key,
          Body: bytes,
          ContentType: 'application/yaml',
          IfNoneMatch: '*',
        }),
      );
      reference.versionId = result.VersionId ?? null;
    } catch (error) {
      // A retry after a lost response must reuse the existing object, never overwrite it.
      if (
        !(error instanceof S3ServiceException) ||
        error.$metadata.httpStatusCode !== 412
      )
        throw error;
    }
    // Verify actual bytes before allowing a database reference, including on deduplication.
    const stored = await this.get(reference);
    reference.versionId = stored.versionId;
    return reference;
  }

  async read(reference: SpecSnapshotReference): Promise<string> {
    return (await this.get(reference)).bytes.toString('utf8');
  }

  private async get(reference: SpecSnapshotReference) {
    if (reference.bucket !== this.bucket)
      throw new Error('Unexpected snapshot bucket');
    try {
      const result = await this.client.send(
        new GetObjectCommand({
          Bucket: reference.bucket,
          Key: reference.key,
          VersionId: reference.versionId ?? undefined,
        }),
      );
      if (!result.Body)
        throw new SnapshotIntegrityError('Snapshot body is missing');
      const bytes = Buffer.from(await result.Body.transformToByteArray());
      if (
        bytes.length !== reference.byteLength ||
        hash(bytes) !== reference.contentHash
      ) {
        throw new SnapshotIntegrityError(
          'Snapshot SHA-256 or byte length mismatch',
        );
      }
      return { bytes, versionId: result.VersionId ?? null };
    } catch (error) {
      if (
        error instanceof S3ServiceException &&
        (error.name === 'NoSuchKey' || error.name === 'NoSuchVersion')
      ) {
        throw new SnapshotNotFoundError('Snapshot does not exist', {
          cause: error,
        });
      }
      // Transport errors, 403 and 5xx remain distinguishable; never fall back to local storage.
      throw error;
    }
  }
}
