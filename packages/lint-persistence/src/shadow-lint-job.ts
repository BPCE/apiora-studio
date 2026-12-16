import { randomUUID } from 'node:crypto';

import { and, asc, eq, inArray, isNotNull, sql } from 'drizzle-orm';

import { lockCatalogue } from './catalogue-lock';
import {
  LINT_PROTOCOL_VERSION,
  SHADOW_ENGINE_ID_PATTERN,
  STUDIO_POLICY_ID,
} from './contracts';
import {
  isCurrent,
  jobs,
  positiveInteger,
  projects,
  states,
  versions,
} from './lint-job-db';
import * as schema from './schema';

import type { LintDatabase } from './lint-job-db';

export async function requestShadowLint(
  db: LintDatabase,
  primaryJobId: string,
  engineId: string,
  policyId = STUDIO_POLICY_ID,
  protocolVersion = LINT_PROTOCOL_VERSION,
) {
  if (!SHADOW_ENGINE_ID_PATTERN.test(engineId))
    throw new Error('Invalid shadow engine identity');

  positiveInteger(protocolVersion);
  return db.transaction(async (tx) => {
    await lockCatalogue(tx);
    const [source] = await tx
      .select()
      .from(jobs)
      .where(eq(jobs.id, primaryJobId));

    if (
      !source ||
      source.publicationMode !== 'primary' ||
      source.projectId === null ||
      source.specRevision === null ||
      source.generation === null
    )
      return null;

    await tx
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.id, source.projectId))
      .for('update');
    const [current] = await tx
      .select()
      .from(jobs)
      .where(and(eq(jobs.id, primaryJobId), isCurrent));

    if (!current) return null;

    const [created] = await tx
      .insert(jobs)
      .values({
        projectId: source.projectId,
        requestId: randomUUID(),
        generation: source.generation,
        specRevision: source.specRevision,
        rulesetVersionId: source.rulesetVersionId,
        engineId,
        policyId,
        protocolVersion,
        publicationMode: 'shadow',
        shadowOfJobId: source.id,
        maxAttempts: source.maxAttempts,
      })
      .onConflictDoNothing()
      .returning();

    if (created) return created;

    const [existing] = await tx
      .select()
      .from(jobs)
      .where(
        and(
          eq(jobs.shadowOfJobId, primaryJobId),
          eq(jobs.engineId, engineId),
          eq(jobs.policyId, policyId),
          eq(jobs.protocolVersion, protocolVersion),
        ),
      );
    return existing ?? null;
  });
}

export async function enqueueShadowLints(
  db: LintDatabase,
  engineId: string,
  limit = 25,
  projectIds?: readonly string[],
) {
  if (projectIds && !projectIds.length) return 0;

  positiveInteger(limit);
  const sources = await db
    .select({ id: jobs.id })
    .from(jobs)
    .innerJoin(states, eq(states.requestedJobId, jobs.id))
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
        eq(jobs.publicationMode, 'primary'),
        projectIds ? inArray(jobs.projectId, [...projectIds]) : undefined,
        isCurrent,
        isNotNull(versions.bundleKey),
        isNotNull(schema.projectSpecRevisionsTable.snapshotKey),
        sql`NOT EXISTS (SELECT 1 FROM lint_jobs shadow WHERE shadow.shadow_of_job_id = ${jobs.id} AND shadow.engine_id = ${engineId} AND shadow.policy_id = ${STUDIO_POLICY_ID} AND shadow.protocol_version = ${LINT_PROTOCOL_VERSION})`,
      ),
    )
    .orderBy(asc(jobs.createdAt), asc(jobs.id))
    .limit(limit);
  let count = 0;

  for (const source of sources)
    if (await requestShadowLint(db, source.id, engineId)) count++;

  return count;
}
