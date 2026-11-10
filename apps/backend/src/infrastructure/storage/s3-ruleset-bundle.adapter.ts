import { loadRulesetBundle } from '@apiora/oas-spectral';

import type { S3Client } from '@aws-sdk/client-s3';

import { putImmutableObject, readImmutableObject } from './s3-immutable-object';

import type {
  RulesetBundlePort,
  RulesetVersion,
} from '@modules/ruleset/domain/ports/ruleset-version.port';

export class S3RulesetBundleAdapter implements RulesetBundlePort {
  constructor(
    private readonly client: S3Client,
    private readonly bucket: string,
  ) {}

  async put(bytes: Uint8Array, bundleHash: string) {
    await loadRulesetBundle(bytes, bundleHash);
    return putImmutableObject(
      this.client,
      this.bucket,
      `rulesets/bundles/${bundleHash}.json`,
      bytes,
      'application/json',
    );
  }

  async read(version: Pick<RulesetVersion, 'bundleHash' | 'reference'>) {
    const { bytes } = await readImmutableObject(
      this.client,
      this.bucket,
      version.reference,
    );
    await loadRulesetBundle(bytes, version.bundleHash);
    return bytes;
  }
}
