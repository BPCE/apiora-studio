import type { S3Client } from '@aws-sdk/client-s3';

import {
  objectHash,
  putImmutableObject,
  readImmutableObject,
} from './s3-immutable-object';

import type {
  SpecSnapshotPort,
  SpecSnapshotReference,
} from '@modules/project/domain/ports/spec-snapshot.port';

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
    return putImmutableObject(
      this.client,
      this.bucket,
      `projects/${projectId}/snapshots/${objectHash(bytes)}.yaml`,
      bytes,
      'application/yaml',
    );
  }

  async read(reference: SpecSnapshotReference): Promise<string> {
    return (
      await readImmutableObject(this.client, this.bucket, reference)
    ).bytes.toString('utf8');
  }
}
