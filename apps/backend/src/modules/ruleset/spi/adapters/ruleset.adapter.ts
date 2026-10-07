import { Injectable } from '@nestjs/common';
import { desc, eq } from 'drizzle-orm';

import { getDb } from '@infrastructure/database/drizzle.client';
import { rulesetsTable } from '@infrastructure/database/schema';
import { InsertRulesetEntityMapper } from '@modules/ruleset/spi/mappers/insert-ruleset-entity.mapper';
import { RulesetDomainMapper } from '@modules/ruleset/spi/mappers/ruleset-domain.mapper';
import { UpdateRulesetEntityMapper } from '@modules/ruleset/spi/mappers/update-ruleset-entity.mapper';

import type { PersistRulesetModel } from '@modules/ruleset/domain/models/persist-ruleset.model';
import type { PersistRulesetUpdateModel } from '@modules/ruleset/domain/models/persist-ruleset-update.model';
import type { RulesetModel } from '@modules/ruleset/domain/models/ruleset.model';
import type { RulesetPort } from '@modules/ruleset/domain/ports/ruleset.port';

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

  async insert(model: PersistRulesetModel): Promise<RulesetModel> {
    const db = getDb();
    const [created] = await db
      .insert(rulesetsTable)
      .values(InsertRulesetEntityMapper.toEntity(model))
      .returning();

    return RulesetDomainMapper.toModel(created);
  }

  async update(
    id: string,
    model: PersistRulesetUpdateModel,
  ): Promise<RulesetModel | null> {
    const db = getDb();
    const [updated] = await db
      .update(rulesetsTable)
      .set(UpdateRulesetEntityMapper.toEntity(model))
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
}
