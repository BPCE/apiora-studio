import { randomUUID } from 'node:crypto';

import {
  objectHash,
  putImmutableObject,
  SnapshotIntegrityError,
} from '@apiora/lint-storage';
import { DeleteObjectCommand, S3Client } from '@aws-sdk/client-s3';
import {
  ConflictException,
  GoneException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';

import type { CheckOasRequest, CheckOasTicket } from '@apiora/contracts';

import { ConfigurationService } from '@infrastructure/config/configuration.service';
import { getDb } from '@infrastructure/database/drizzle.client';
import {
  lintJobsTable as jobs,
  rulesetActiveVersionsTable as active,
  rulesetsTable as rulesets,
  rulesetVersionsTable as versions,
} from '@infrastructure/database/schema';
import { summarizeOasDiagnostics } from '@modules/oas-check/domain/helpers/summarize-oas-diagnostics';

import type { CheckJobPort } from '@modules/oas-check/domain/ports/check-job.port';

/** Standalone checks use the same queue, with no synthetic business project. */
@Injectable()
export class CheckJobAdapter implements CheckJobPort {
  private readonly logger = new Logger(CheckJobAdapter.name);
  private timer?: NodeJS.Timeout;
  private cleaning?: Promise<void>;

  constructor(
    private readonly client: S3Client,
    private readonly config: ConfigurationService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      if (!this.cleaning)
        this.cleaning = this.cleanup()
          .catch(() => this.logger.warn('Temporary check cleanup deferred'))
          .finally(() => {
            this.cleaning = undefined;
          });
    }, 60000);
    this.timer.unref();
  }

  async onModuleDestroy() {
    clearInterval(this.timer);
    await this.cleaning;
  }

  async create(
    workspaceId: string,
    input: CheckOasRequest,
  ): Promise<CheckOasTicket> {
    const db = getDb();
    const requestId = input.requestId ?? randomUUID();
    const bytes = Buffer.from(input.content, 'utf8');
    const [existing] = await db
      .select({ job: jobs, rulesetId: versions.rulesetId })
      .from(jobs)
      .innerJoin(versions, eq(versions.id, jobs.rulesetVersionId))
      .where(
        and(
          isNull(jobs.projectId),
          eq(jobs.workspaceId, workspaceId),
          eq(jobs.requestId, requestId),
        ),
      );

    if (existing) {
      if (
        existing.job.checkSnapshot?.contentHash !== objectHash(bytes) ||
        (input.rulesetId && existing.rulesetId !== input.rulesetId)
      )
        throw new ConflictException(
          'Check request identity reused with different input',
        );

      return this.get(workspaceId, existing.job.id);
    }

    const [version] = await db
      .select({ id: versions.id })
      .from(rulesets)
      .innerJoin(active, eq(active.rulesetId, rulesets.id))
      .innerJoin(versions, eq(versions.id, active.versionId))
      .where(
        input.rulesetId
          ? eq(rulesets.id, input.rulesetId)
          : eq(rulesets.isPlatformDefault, true),
      );

    if (!version)
      throw new ConflictException(
        'Promote an immutable ruleset before submitting a check',
      );

    let reference;

    try {
      reference = await putImmutableObject(
        this.client,
        this.config.s3.bucket,
        `checks/${workspaceId}/${requestId}.yaml`,
        bytes,
        'application/yaml',
      );
    } catch (error) {
      if (error instanceof SnapshotIntegrityError)
        throw new ConflictException(
          'Check request identity reused with different input',
        );

      throw error;
    }

    const [created] = await db
      .insert(jobs)
      .values({
        workspaceId,
        requestId,
        rulesetVersionId: version.id,
        engineId: this.config.linterEngineId,
        policyId: 'studio-v1',
        checkSnapshot: reference,
        expiresAt: sql`clock_timestamp() + interval '24 hours'`,
      })
      .onConflictDoNothing()
      .returning({ id: jobs.id });

    if (!created) return this.create(workspaceId, { ...input, requestId });

    return this.get(workspaceId, created.id);
  }

  async get(workspaceId: string, jobId: string): Promise<CheckOasTicket> {
    const [row] = await getDb()
      .select({
        job: jobs,
        rulesetId: versions.rulesetId,
        expired: sql<boolean>`${jobs.expiresAt} <= clock_timestamp()`,
      })
      .from(jobs)
      .innerJoin(versions, eq(versions.id, jobs.rulesetVersionId))
      .where(
        and(
          eq(jobs.id, jobId),
          isNull(jobs.projectId),
          eq(jobs.workspaceId, workspaceId),
        ),
      );

    if (!row) throw new NotFoundException('Check not found');

    if (row.expired || !row.job.expiresAt)
      throw new GoneException('Check expired');

    const j = row.job;
    return {
      jobId: j.id,
      status: j.status,
      quality: j.resultQuality,
      expiresAt: row.job.expiresAt.toISOString(),
      result:
        (j.status === 'succeeded' || j.status === 'degraded') &&
        j.resultDiagnostics
          ? summarizeOasDiagnostics(j.resultDiagnostics, row.rulesetId)
          : null,
    };
  }

  /** Bounded cleanup of tracked temporary objects; deletion is retried if S3 is unavailable. */
  async cleanup() {
    const db = getDb();
    const expired = await db
      .select()
      .from(jobs)
      .where(
        and(
          isNull(jobs.projectId),
          sql`${jobs.expiresAt} <= clock_timestamp()`,
          sql`(${jobs.status} <> 'running' OR ${jobs.leaseExpiresAt} <= clock_timestamp())`,
        ),
      )
      .orderBy(asc(jobs.expiresAt))
      .limit(25);

    for (const job of expired) {
      const ref = job.checkSnapshot;

      if (
        !ref ||
        ref.bucket !== this.config.s3.bucket ||
        !ref.key.startsWith('checks/')
      )
        continue;

      await this.client.send(
        new DeleteObjectCommand({
          Bucket: ref.bucket,
          Key: ref.key,
          VersionId: ref.versionId ?? undefined,
        }),
      );
      await db
        .delete(jobs)
        .where(
          and(
            eq(jobs.id, job.id),
            sql`${jobs.expiresAt} <= clock_timestamp()`,
            sql`(${jobs.status} <> 'running' OR ${jobs.leaseExpiresAt} <= clock_timestamp())`,
          ),
        );
    }
  }
}
