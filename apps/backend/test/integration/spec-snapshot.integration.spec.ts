import { createHash, randomUUID } from 'node:crypto';
import { createServer, request } from 'node:http';

import {
  CreateBucketCommand,
  GetObjectCommand,
  ListObjectVersionsCommand,
  PutBucketVersioningCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { GenericContainer, Wait } from 'testcontainers';

import type { AddressInfo } from 'node:net';
import type { StartedTestContainer } from 'testcontainers';

import { S3SpecSnapshotAdapter } from '@infrastructure/storage/s3-spec-snapshot.adapter';
import {
  SnapshotIntegrityError,
  SnapshotNotFoundError,
} from '@modules/project/domain/ports/spec-snapshot.port';

const yaml =
  '\uFEFFopenapi: 3.0.3\r\n# Écriture exacte 🐝\r\ninfo: {title: "café", version: "1"}\r\npaths: {}\r\n';

describe.each([
  { name: 'LocalStack', image: 'localstack/localstack:4.4.0', port: 4566 },
  { name: 'SeaweedFS', image: 'chrislusf/seaweedfs:4.52', port: 8333 },
])('Immutable spec snapshots ($name, isolated container)', (provider) => {
  let container: StartedTestContainer | undefined;
  let client: S3Client;
  let adapter: S3SpecSnapshotAdapter;
  let endpoint: string;
  const bucket = 'spec-snapshots';
  const credentials = {
    accessKeyId: 'test-access',
    secretAccessKey: 'test-secret-key',
  };
  const makeClient = (url: string) =>
    new S3Client({
      endpoint: url,
      region: 'us-east-1',
      forcePathStyle: true,
      credentials,
      maxAttempts: 1,
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      requestHandler: { connectionTimeout: 1000, requestTimeout: 3000 },
    });

  beforeAll(async () => {
    const environment: Record<string, string> =
      provider.name === 'LocalStack'
        ? { SERVICES: 's3', AWS_DEFAULT_REGION: 'us-east-1' }
        : {
            AWS_ACCESS_KEY_ID: credentials.accessKeyId,
            AWS_SECRET_ACCESS_KEY: credentials.secretAccessKey,
          };
    const builder = new GenericContainer(provider.image)
      .withEnvironment(environment)
      .withExposedPorts(provider.port)
      .withWaitStrategy(
        provider.name === 'LocalStack'
          ? Wait.forLogMessage('Ready.')
          : Wait.forHttp('/healthz', provider.port),
      );
    if (provider.name === 'SeaweedFS')
      builder.withCommand(['mini', '-dir=/data']);
    container = await builder.start();
    endpoint = `http://${container.getHost()}:${container.getMappedPort(provider.port)}`;
    client = makeClient(endpoint);
    await client.send(new CreateBucketCommand({ Bucket: bucket }));
    adapter = new S3SpecSnapshotAdapter(client, bucket);
  });

  afterAll(async () => {
    client?.destroy();
    await container?.stop();
  });

  it('round-trips exact UTF-8 YAML bytes, including BOM, CRLF, accents and comments', async () => {
    const reference = await adapter.put(randomUUID(), yaml);
    expect(reference).toMatchObject({
      bucket,
      byteLength: Buffer.byteLength(yaml),
      contentHash: createHash('sha256').update(yaml).digest('hex'),
      versionId: null,
    });
    expect(await adapter.read(reference)).toBe(yaml);
    const object = await client.send(
      new GetObjectCommand({ Bucket: bucket, Key: reference.key }),
    );
    expect(Buffer.from(await object.Body!.transformToByteArray())).toEqual(
      Buffer.from(yaml),
    );
  });

  it('uses different keys for different content and deduplicates concurrent identical puts', async () => {
    const projectId = randomUUID();
    const references = await Promise.all([
      adapter.put(projectId, yaml),
      adapter.put(projectId, yaml),
    ]);
    expect(references[0]).toEqual(references[1]);
    const next = await adapter.put(projectId, `${yaml}# next\n`);
    expect(next.key).not.toBe(references[0].key);
    expect(await adapter.read(references[0])).toBe(yaml);
  });

  it('atomically accepts only one of concurrent conditional writes with different bytes', async () => {
    const key = `races/${randomUUID()}.yaml`;
    const bodies = Array.from(
      { length: 12 },
      (_, index) => `winner: ${index}\n`,
    );
    const results = await Promise.allSettled(
      bodies.map((Body) =>
        client.send(
          new PutObjectCommand({
            Bucket: bucket,
            Key: key,
            Body,
            IfNoneMatch: '*',
          }),
        ),
      ),
    );
    const winners = results.flatMap((result, index) =>
      result.status === 'fulfilled' ? [index] : [],
    );
    expect(winners).toHaveLength(1);
    for (const result of results) {
      if (result.status === 'rejected') {
        expect([409, 412]).toContain(
          (result.reason as { $metadata: { httpStatusCode: number } }).$metadata
            .httpStatusCode,
        );
      }
    }
    const stored = await client.send(
      new GetObjectCommand({ Bucket: bucket, Key: key }),
    );
    expect(await stored.Body!.transformToString()).toBe(bodies[winners[0]]);
  });

  it('rejects missing objects and never recreates them on read', async () => {
    const reference = await adapter.put(randomUUID(), yaml);
    await expect(
      adapter.read({ ...reference, key: 'missing.yaml' }),
    ).rejects.toBeInstanceOf(SnapshotNotFoundError);
  });

  it('detects corrupted bytes, wrong length and wrong hash; refuses to overwrite a corrupt existing object', async () => {
    const projectId = randomUUID();
    const reference = await adapter.put(projectId, yaml);
    await expect(
      adapter.read({ ...reference, byteLength: reference.byteLength + 1 }),
    ).rejects.toBeInstanceOf(SnapshotIntegrityError);
    await expect(
      adapter.read({ ...reference, contentHash: '0'.repeat(64) }),
    ).rejects.toBeInstanceOf(SnapshotIntegrityError);
    const corrupt = yaml.replace('café', 'thé!'); // Same byte length, different SHA-256.
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: reference.key,
        Body: corrupt,
      }),
    );
    await expect(adapter.read(reference)).rejects.toBeInstanceOf(
      SnapshotIntegrityError,
    );
    await expect(adapter.put(projectId, yaml)).rejects.toBeInstanceOf(
      SnapshotIntegrityError,
    );
    const object = await client.send(
      new GetObjectCommand({ Bucket: bucket, Key: reference.key }),
    );
    expect(await object.Body!.transformToString()).toBe(corrupt);
  });

  it('pins version IDs and does not create new versions for repeated writes', async () => {
    const versionedBucket = 'versioned-snapshots';
    await client.send(new CreateBucketCommand({ Bucket: versionedBucket }));
    await client.send(
      new PutBucketVersioningCommand({
        Bucket: versionedBucket,
        VersioningConfiguration: { Status: 'Enabled' },
      }),
    );
    const versioned = new S3SpecSnapshotAdapter(client, versionedBucket);
    const projectId = randomUUID();
    const reference = await versioned.put(projectId, yaml);
    expect(reference.versionId).toBeTruthy();
    await expect(
      versioned.read({ ...reference, versionId: 'missing-version' }),
    ).rejects.toBeInstanceOf(SnapshotNotFoundError);
    expect(await versioned.put(projectId, yaml)).toEqual(reference);
    const versions = await client.send(
      new ListObjectVersionsCommand({
        Bucket: versionedBucket,
        Prefix: reference.key,
      }),
    );
    expect(versions.Versions).toHaveLength(1);
    // A privileged external writer cannot change the bytes read through this exact reference.
    await client.send(
      new PutObjectCommand({
        Bucket: versionedBucket,
        Key: reference.key,
        Body: 'corrupted',
      }),
    );
    expect(await versioned.read(reference)).toBe(yaml);
  });

  it('propagates a temporary S3 outage and succeeds after recovery with the same identity', async () => {
    let unavailable = false;
    // Only fault injection: successful requests still go to the real S3 container.
    const proxy = createServer((incoming, response) => {
      if (unavailable) {
        response.writeHead(503, { 'Content-Type': 'application/xml' });
        response.end('<Error><Code>ServiceUnavailable</Code></Error>');
        return;
      }
      const upstream = request(
        `${endpoint}${incoming.url!}`,
        { method: incoming.method, headers: incoming.headers },
        (result) => {
          response.writeHead(result.statusCode!, result.headers);
          result.pipe(response);
        },
      );
      upstream.on('error', () => {
        response.writeHead(502);
        response.end();
      });
      incoming.pipe(upstream);
    });
    await new Promise<void>((resolve) => proxy.listen(0, '127.0.0.1', resolve));
    const faultClient = makeClient(
      `http://127.0.0.1:${(proxy.address() as AddressInfo).port}`,
    );
    const faultAdapter = new S3SpecSnapshotAdapter(faultClient, bucket);
    try {
      const projectId = randomUUID();
      const reference = await faultAdapter.put(projectId, yaml);
      unavailable = true;
      await expect(faultAdapter.put(projectId, yaml)).rejects.toMatchObject({
        $metadata: { httpStatusCode: 503 },
      });
      await expect(faultAdapter.read(reference)).rejects.toMatchObject({
        $metadata: { httpStatusCode: 503 },
      });
      unavailable = false;
      expect(await faultAdapter.put(projectId, yaml)).toEqual(reference);
      expect(await faultAdapter.read(reference)).toBe(yaml);
    } finally {
      faultClient.destroy();
      await new Promise<void>((resolve, reject) =>
        proxy.close((error) => (error ? reject(error) : resolve())),
      );
    }
  });
});
