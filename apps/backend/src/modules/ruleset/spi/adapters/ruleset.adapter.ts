import { Injectable } from '@nestjs/common';
import { desc, eq } from 'drizzle-orm';

import { getDb } from '@infrastructure/database/drizzle.client';
import { projectsTable, rulesetsTable } from '@infrastructure/database/schema';
import { RulesetDomainMapper } from '@modules/ruleset/spi/mappers/ruleset-domain.mapper';

import type { RulesetModel } from '@modules/ruleset/domain/models/ruleset.model';
import type {
  InsertRulesetInput,
  RulesetPort,
  UpdateRulesetRecordInput,
} from '@modules/ruleset/domain/ports/ruleset.port';

const gitValues = (git: InsertRulesetInput['git']) => {
  if (!git) {
    return {
      repoUrl: null,
      ref: null,
      entryPath: null,
      commitSha: null,
      syncedAt: null,
    };
  }

  return {
    repoUrl: git.repoUrl,
    ref: git.ref,
    entryPath: git.entryPath,
    commitSha: git.commitSha,
    syncedAt: git.syncedAt,
  };
};

@Injectable()
export class RulesetAdapter implements RulesetPort {
  async list(): Promise<RulesetModel[]> {
    const db = getDb();
    const rows = await db
      .select()
      .from(rulesetsTable)
      .orderBy(
        desc(rulesetsTable.isPlatformDefault),
        desc(rulesetsTable.updatedAt),
      );

    return rows.map((row) => RulesetDomainMapper.toModel(row));
  }

  async findById(id: string): Promise<RulesetModel | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(rulesetsTable)
      .where(eq(rulesetsTable.id, id))
      .limit(1);

    return row ? RulesetDomainMapper.toModel(row) : null;
  }

  async findPlatformDefault(): Promise<RulesetModel | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(rulesetsTable)
      .where(eq(rulesetsTable.isPlatformDefault, true))
      .limit(1);

    return row ? RulesetDomainMapper.toModel(row) : null;
  }

  async findBySlug(slug: string): Promise<RulesetModel | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(rulesetsTable)
      .where(eq(rulesetsTable.slug, slug))
      .limit(1);

    return row ? RulesetDomainMapper.toModel(row) : null;
  }

  async insert(input: InsertRulesetInput): Promise<RulesetModel> {
    const db = getDb();
    const [created] = await db
      .insert(rulesetsTable)
      .values({
        id: input.id,
        name: input.name,
        slug: input.slug,
        description: input.description,
        source: input.source,
        isPlatformDefault: input.isPlatformDefault,
        storageKey: input.storageKey,
        ...gitValues(input.git),
      })
      .returning();

    return RulesetDomainMapper.toModel(created);
  }

  async update(
    id: string,
    input: UpdateRulesetRecordInput,
  ): Promise<RulesetModel | null> {
    const db = getDb();
    const [updated] = await db
      .update(rulesetsTable)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.slug !== undefined ? { slug: input.slug } : {}),
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
        ...(input.storageKey !== undefined
          ? { storageKey: input.storageKey }
          : {}),
        ...(input.git !== undefined ? gitValues(input.git) : {}),
        updatedAt: new Date(),
      })
      .where(eq(rulesetsTable.id, id))
      .returning();

    return updated ? RulesetDomainMapper.toModel(updated) : null;
  }

  async deleteById(id: string): Promise<boolean> {
    const db = getDb();
    const deleted = await db
      .delete(rulesetsTable)
      .where(eq(rulesetsTable.id, id))
      .returning({ id: rulesetsTable.id });

    return deleted.length > 0;
  }

  async listProjectsUsing(
    rulesetId: string,
  ): Promise<Array<{ id: string; title: string }>> {
    const db = getDb();
    return db
      .select({
        id: projectsTable.id,
        title: projectsTable.title,
      })
      .from(projectsTable)
      .where(eq(projectsTable.activeRulesetId, rulesetId))
      .orderBy(projectsTable.title);
  }
}
