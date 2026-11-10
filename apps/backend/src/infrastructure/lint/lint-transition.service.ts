import { randomUUID } from 'node:crypto';

import { Injectable, Logger } from '@nestjs/common';
import { and, asc, eq, sql } from 'drizzle-orm';

import { ConfigurationService } from '@infrastructure/config/configuration.service';
import { getDb } from '@infrastructure/database/drizzle.client';
import { requestLintInTransaction } from '@infrastructure/database/lint-job.adapter';
import {
  effectiveVersionSql,
  lockCatalogue,
} from '@infrastructure/database/ruleset-catalogue-lock';
import {
  lintJobsTable as jobs,
  projectLintStateTable as states,
  projectsTable as projects,
  rulesetPromotionsTable as promotions,
  rulesetVersionsTable as versions,
} from '@infrastructure/database/schema';

/** One-way, bounded durable transition. Never rewrites old executions or diagnostics. */
@Injectable()
export class LintTransitionService {
  private readonly logger = new Logger(LintTransitionService.name);
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;

  constructor(private readonly config: ConfigurationService) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      if (!this.running)
        this.running = this.processOnce()
          .catch(() => this.logger.error('Lint transition deferred'))
          .finally(() => {
            this.running = undefined;
          });
    }, 5000);
    this.timer.unref();
  }

  async onModuleDestroy() {
    clearInterval(this.timer);
    await this.running;
  }

  async processOnce() {
    const db = getDb();
    const pending = await db
      .select({ id: projects.id })
      .from(projects)
      .innerJoin(states, eq(states.projectId, projects.id))
      .innerJoin(jobs, eq(jobs.id, states.requestedJobId))
      .where(
        and(
          eq(jobs.publicationMode, 'primary'),
          eq(jobs.engineId, 'spectral-legacy-v1'),
        ),
      )
      .orderBy(asc(projects.id))
      .limit(25);

    for (const item of pending) {
      await db.transaction(async (tx) => {
        await lockCatalogue(tx);
        const [project] = await tx
          .select()
          .from(projects)
          .where(eq(projects.id, item.id))
          .for('update');
        const [state] = await tx
          .select()
          .from(states)
          .where(eq(states.projectId, item.id))
          .for('update');

        if (!project || !state?.requestedJobId) return;

        const [source] = await tx
          .select()
          .from(jobs)
          .where(eq(jobs.id, state.requestedJobId))
          .for('update');

        if (
          !source ||
          source.engineId !== 'spectral-legacy-v1' ||
          source.specRevision !== project.specRevision ||
          !source.specRevision
        )
          return;

        const [effective] = await tx
          .select({ id: effectiveVersionSql })
          .from(projects)
          .where(eq(projects.id, item.id));

        if (!effective?.id) return;

        await requestLintInTransaction(tx, {
          projectId: project.id,
          requestId: randomUUID(),
          specRevision: project.specRevision,
          rulesetVersionId: String(effective.id),
          engineId: this.config.linterEngineId,
          policyId: 'studio-v1',
        });
        // A legacy process may still be shutting down. Fence its unfinished attempt explicitly.
        await tx
          .update(jobs)
          .set({
            status: 'superseded',
            finishedAt: sql`clock_timestamp()`,
            leaseToken: null,
            leaseOwner: null,
            leaseExpiresAt: null,
          })
          .where(
            and(
              eq(jobs.id, source.id),
              sql`${jobs.status} IN ('queued','running')`,
            ),
          );
      });
    }

    // Legacy filesystem projects enter the existing durable promotion/fanout mechanism.
    const files = await db
      .select({ id: projects.id, versionId: effectiveVersionSql })
      .from(projects)
      .where(
        and(
          eq(projects.specRevision, 0n),
          sql`NOT EXISTS (SELECT 1 FROM ruleset_promotions p WHERE p.target_project_id = ${projects.id} AND p.completed_at IS NULL)`,
        ),
      )
      .orderBy(asc(projects.id))
      .limit(25);

    for (const file of files) {
      if (!file.versionId) continue;

      await db.transaction(async (tx) => {
        await lockCatalogue(tx, true);
        const [project] = await tx
          .select({ revision: projects.specRevision })
          .from(projects)
          .where(eq(projects.id, file.id));

        if (project?.revision !== 0n) return;

        const [pending] = await tx
          .select({ id: promotions.id })
          .from(promotions)
          .where(
            and(
              eq(promotions.targetProjectId, file.id),
              sql`${promotions.completedAt} IS NULL`,
            ),
          )
          .limit(1);

        if (pending) return;

        const [version] = await tx
          .select()
          .from(versions)
          .where(eq(versions.id, file.versionId!));

        if (version)
          await tx.insert(promotions).values({
            targetProjectId: file.id,
            rulesetId: version.rulesetId,
            versionId: version.id,
            includeImplicit: false,
            reason: 'engine-transition',
          });
      });
    }
  }
}
