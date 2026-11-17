import { Injectable } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';

import type { ProjectLintDiagnosticsQuery } from '@apiora/contracts';

import { getDb } from '@infrastructure/database/drizzle.client';
import {
  effectiveVersionSql,
  lockCatalogue,
} from '@infrastructure/database/ruleset-catalogue-lock';
import {
  lintJobsTable,
  projectLintStateTable,
  projectsTable,
} from '@infrastructure/database/schema';
import { PersistProjectLintEntityMapper } from '@modules/project/spi/mappers/persist-project-lint-entity.mapper';
import { ProjectLintDomainMapper } from '@modules/project/spi/mappers/project-lint-domain.mapper';

import {
  readLintDiagnostics,
  readLintSummary,
} from './project-lint-read.queries';

import type { PersistProjectLintModel } from '@modules/project/domain/models/persist-project-lint.model';
import type { ProjectLintModel } from '@modules/project/domain/models/project-lint.model';
import type { ProjectLintPort } from '@modules/project/domain/ports/project-lint.port';

@Injectable()
export class ProjectLintAdapter implements ProjectLintPort {
  readSummary(workspaceId: string, projectId: string, etag?: string) {
    return readLintSummary(getDb(), workspaceId, projectId, etag);
  }

  readDiagnostics(
    workspaceId: string,
    projectId: string,
    query: ProjectLintDiagnosticsQuery,
  ) {
    return readLintDiagnostics(getDb(), workspaceId, projectId, query);
  }

  async findByProjectId(projectId: string): Promise<ProjectLintModel | null> {
    const db = getDb();
    const [row] = await db
      .select({
        state: projectLintStateTable,
        versionId: effectiveVersionSql,
        specRevision: projectsTable.specRevision,
        status: lintJobsTable.status,
        quality: lintJobsTable.resultQuality,
      })
      .from(projectLintStateTable)
      .innerJoin(
        projectsTable,
        eq(projectsTable.id, projectLintStateTable.projectId),
      )
      .leftJoin(
        lintJobsTable,
        eq(lintJobsTable.id, projectLintStateTable.requestedJobId),
      )
      .where(eq(projectLintStateTable.projectId, projectId))
      .limit(1);

    if (!row) return null;

    const model = ProjectLintDomainMapper.toModel(row.state);
    model.status =
      row.status ?? (row.state.lintedAt.getTime() > 0 ? 'succeeded' : 'idle');
    model.quality = row.quality;

    if (row.versionId || row.state.publishedRulesetVersionId)
      model.stale =
        row.state.publishedRulesetVersionId !== row.versionId ||
        row.state.publishedSpecRevision !== row.specRevision ||
        row.state.publishedGeneration !== row.state.requestedGeneration;

    return model;
  }

  async markPending(projectId: string): Promise<ProjectLintModel> {
    return this.upsert(
      {
        projectId,
        lintedAt: new Date(0),
        hasErrors: false,
        diagnostics: [],
        rulesetId: null,
      },
      true,
    );
  }

  async upsert(
    state: PersistProjectLintModel,
    invalidate = false,
  ): Promise<ProjectLintModel> {
    const db = getDb();
    return db.transaction(async (tx) => {
      await lockCatalogue(tx);
      const [project] = await tx
        .select()
        .from(projectsTable)
        .where(eq(projectsTable.id, state.projectId))
        .for('update');
      const [effective] = project
        ? await tx
            .select({ id: effectiveVersionSql })
            .from(projectsTable)
            .where(eq(projectsTable.id, project.id))
        : [];

      if (project && (project.specRevision > 0n || effective?.id)) {
        await tx
          .insert(projectLintStateTable)
          .values({ projectId: project.id, lintedAt: new Date(0) })
          .onConflictDoNothing();

        if (invalidate && project.specRevision === 0n)
          await tx
            .update(projectLintStateTable)
            .set({
              requestedGeneration: sql`${projectLintStateTable.requestedGeneration} + 1`,
              requestedJobId: null,
            })
            .where(eq(projectLintStateTable.projectId, project.id));

        const [existing] = await tx
          .select()
          .from(projectLintStateTable)
          .where(eq(projectLintStateTable.projectId, state.projectId));
        return ProjectLintDomainMapper.toModel(existing);
      }

      const [row] = await tx
        .insert(projectLintStateTable)
        .values(PersistProjectLintEntityMapper.toEntity(state))
        .onConflictDoUpdate({
          target: projectLintStateTable.projectId,
          set: {
            lintedAt: state.lintedAt,
            hasErrors: state.hasErrors,
            diagnostics: state.diagnostics,
            rulesetId: state.rulesetId,
          },
        })
        .returning();

      return ProjectLintDomainMapper.toModel(row);
    });
  }
}
