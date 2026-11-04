import { Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';

import { getDb } from '@infrastructure/database/drizzle.client';
import {
  projectLintStateTable,
  projectsTable,
} from '@infrastructure/database/schema';
import { PersistProjectLintEntityMapper } from '@modules/project/spi/mappers/persist-project-lint-entity.mapper';
import { ProjectLintDomainMapper } from '@modules/project/spi/mappers/project-lint-domain.mapper';

import type { PersistProjectLintModel } from '@modules/project/domain/models/persist-project-lint.model';
import type { ProjectLintModel } from '@modules/project/domain/models/project-lint.model';
import type { ProjectLintPort } from '@modules/project/domain/ports/project-lint.port';

@Injectable()
export class ProjectLintAdapter implements ProjectLintPort {
  async findByProjectId(projectId: string): Promise<ProjectLintModel | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(projectLintStateTable)
      .where(eq(projectLintStateTable.projectId, projectId))
      .limit(1);

    return row ? ProjectLintDomainMapper.toModel(row) : null;
  }

  async markPending(projectId: string): Promise<ProjectLintModel> {
    return this.upsert({
      projectId,
      lintedAt: new Date(0),
      hasErrors: false,
      diagnostics: [],
      rulesetId: null,
    });
  }

  async upsert(state: PersistProjectLintModel): Promise<ProjectLintModel> {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [project] = await tx
        .select()
        .from(projectsTable)
        .where(eq(projectsTable.id, state.projectId))
        .for('update');
      if (project && project.specRevision > 0n) {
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
