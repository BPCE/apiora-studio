import { and, eq } from 'drizzle-orm';

import {
  isCurrent,
  jobs,
  liveLease,
  versions,
} from './lint-job-db';
import * as schema from './schema';

import type { ClaimedLintJob } from './contracts';
import type { LintDatabase } from './lint-job-db';

export async function loadLintInputs(db: LintDatabase, job: ClaimedLintJob) {
  if (job.projectId === null) {
    const [check] = await db
      .select({ snapshot: jobs.checkSnapshot, version: versions })
      .from(jobs)
      .innerJoin(versions, eq(versions.id, jobs.rulesetVersionId))
      .where(
        and(
          liveLease(job.id, job.leaseToken),
          eq(jobs.engineId, job.engineId),
          eq(jobs.protocolVersion, job.protocolVersion),
          eq(jobs.policyId, job.policyId),
          eq(jobs.publicationMode, 'primary'),
          isCurrent,
        ),
      );

    if (!check) return null;

    const v = check.version;

    if (
      !check.snapshot ||
      !v.bundleBucket ||
      !v.bundleKey ||
      !v.bundleContentHash ||
      v.bundleBytes === null
    )
      throw new Error('Immutable check inputs are incomplete');

    return {
      snapshot: check.snapshot,
      bundle: {
        bucket: v.bundleBucket,
        key: v.bundleKey,
        versionId: v.bundleVersionId,
        contentHash: v.bundleContentHash,
        byteLength: v.bundleBytes,
      },
      bundleHash: v.bundleHash,
    };
  }

  const [row] = await db
    .select({ revision: schema.projectSpecRevisionsTable, version: versions })
    .from(jobs)
    .innerJoin(
      schema.projectSpecRevisionsTable,
      and(
        eq(schema.projectSpecRevisionsTable.projectId, jobs.projectId),
        eq(schema.projectSpecRevisionsTable.revision, jobs.specRevision),
      ),
    )
    .innerJoin(versions, eq(versions.id, jobs.rulesetVersionId))
    .where(
      and(
        liveLease(job.id, job.leaseToken),
        eq(jobs.engineId, job.engineId),
        eq(jobs.protocolVersion, job.protocolVersion),
        eq(jobs.policyId, job.policyId),
        eq(jobs.publicationMode, job.publicationMode),
        isCurrent,
      ),
    );

  if (!row) return null;

  const { revision: r, version: v } = row;

  if (
    !r.snapshotBucket ||
    !r.snapshotKey ||
    r.snapshotBytes === null ||
    !v.bundleBucket ||
    !v.bundleKey ||
    !v.bundleContentHash ||
    v.bundleBytes === null
  )
    throw new Error('Immutable job inputs are incomplete');

  return {
    snapshot: {
      bucket: r.snapshotBucket,
      key: r.snapshotKey,
      versionId: r.snapshotVersionId,
      contentHash: r.contentHash,
      byteLength: r.snapshotBytes,
    },
    bundle: {
      bucket: v.bundleBucket,
      key: v.bundleKey,
      versionId: v.bundleVersionId,
      contentHash: v.bundleContentHash,
      byteLength: v.bundleBytes,
    },
    bundleHash: v.bundleHash,
  };
}
