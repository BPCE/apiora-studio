import { compareLintAnalyses } from '@apiora/oas-diagnostics';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import type { LintAnalysisEvidence } from '@apiora/oas-diagnostics';

import { SHADOW_ENGINE_ID_PATTERN } from './contracts';
import { jobs, versions } from './lint-job-db';
import * as schema from './schema';

import type { LintDatabase } from './lint-job-db';

/** Read only: compare linked executions, never the latest project display. */
export async function compareShadowLints(
  db: LintDatabase,
  engineId: string,
  projectIds: readonly string[],
  limit = 25,
) {
  if (!SHADOW_ENGINE_ID_PATTERN.test(engineId))
    throw new Error('Invalid shadow engine identity');

  if (
    !projectIds.length ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100
  )
    throw new Error('Explicit projects and a limit of 1..100 are required');

  const legacy = alias(jobs, 'legacy'),
    legacyRevision = alias(schema.projectSpecRevisionsTable, 'legacy_revision'),
    shadowRevision = alias(schema.projectSpecRevisionsTable, 'shadow_revision'),
    legacyVersion = alias(versions, 'legacy_version'),
    shadowVersion = alias(versions, 'shadow_version');
  const rows = await db
    .select({
      shadow: jobs,
      legacy,
      legacyRevision,
      shadowRevision,
      legacyVersion,
      shadowVersion,
    })
    .from(jobs)
    .innerJoin(legacy, eq(legacy.id, jobs.shadowOfJobId))
    .leftJoin(
      legacyRevision,
      and(
        eq(legacyRevision.projectId, legacy.projectId),
        eq(legacyRevision.revision, legacy.specRevision),
      ),
    )
    .leftJoin(
      shadowRevision,
      and(
        eq(shadowRevision.projectId, jobs.projectId),
        eq(shadowRevision.revision, jobs.specRevision),
      ),
    )
    .leftJoin(legacyVersion, eq(legacyVersion.id, legacy.rulesetVersionId))
    .leftJoin(shadowVersion, eq(shadowVersion.id, jobs.rulesetVersionId))
    .where(
      and(
        eq(jobs.publicationMode, 'shadow'),
        eq(legacy.publicationMode, 'primary'),
        eq(jobs.engineId, engineId),
        inArray(jobs.projectId, [...projectIds]),
      ),
    )
    .orderBy(asc(jobs.createdAt), asc(jobs.id))
    .limit(limit);
  const evidence = (
    job: typeof jobs.$inferSelect,
    snapshotHash: string | null,
    bundleHash: string | null,
  ): LintAnalysisEvidence => ({
    jobId: job.id,
    projectId: job.projectId ?? '',
    revision: job.specRevision?.toString() ?? '',
    generation: job.generation?.toString() ?? '',
    snapshotHash,
    rulesetVersionId: job.rulesetVersionId,
    bundleHash,
    policyId: job.policyId,
    protocolVersion: job.protocolVersion,
    engineId: job.engineId,
    status: job.status,
    quality: job.resultQuality,
    raw: job.resultRawDiagnostics,
    studio: job.resultDiagnostics,
  });
  const comparisons = rows.map((row) =>
    compareLintAnalyses(
      evidence(
        row.legacy,
        row.legacyRevision?.contentHash ?? null,
        row.legacyVersion?.bundleHash ?? null,
      ),
      evidence(
        row.shadow,
        row.shadowRevision?.contentHash ?? null,
        row.shadowVersion?.bundleHash ?? null,
      ),
    ),
  );
  return {
    limit,
    counts: {
      identical: comparisons.filter((r) => r.status === 'identical').length,
      different: comparisons.filter((r) => r.status === 'different').length,
      notComparable: comparisons.filter((r) => r.status === 'not-comparable')
        .length,
      unhealthy: comparisons.filter((r) => r.status === 'unhealthy').length,
    },
    comparisons,
  };
}
