import { eq } from 'drizzle-orm';

import { CreateProjectEntityMapper } from '@modules/project/spi/mappers/create-project-entity.mapper';

import { effectiveVersionSql } from './ruleset-catalogue-lock';
import {
  projectsTable,
  rulesetPromotionsTable,
  rulesetVersionsTable,
} from './schema';

import type { PersistProjectModel } from '@modules/project/domain/models/persist-project.model';
import type { CatalogueTransaction } from './ruleset-catalogue-lock';

// The caller holds the shared catalogue lock until project and promotion commit together.
export async function insertProject(
  tx: CatalogueTransaction,
  project: PersistProjectModel,
  id?: string,
) {
  const [createdProject] = await tx
    .insert(projectsTable)
    .values({ ...CreateProjectEntityMapper.toEntity(project), id })
    .returning();
  const [version] = await tx
    .select({ id: effectiveVersionSql })
    .from(projectsTable)
    .where(eq(projectsTable.id, createdProject.id));

  if (version.id) {
    const [row] = await tx
      .select()
      .from(rulesetVersionsTable)
      .where(eq(rulesetVersionsTable.id, String(version.id)));
    await tx.insert(rulesetPromotionsTable).values({
      rulesetId: row.rulesetId,
      versionId: row.id,
      includeImplicit: false,
      targetProjectId: createdProject.id,
      reason: 'creation',
    });
  }

  return createdProject;
}
