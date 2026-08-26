import { Injectable } from '@nestjs/common';
import { desc, eq } from 'drizzle-orm';

import { getDb } from '@infrastructure/database/drizzle.client';
import { guidelinesTable } from '@infrastructure/database/schema';
import { GuidelineDomainMapper } from '@modules/guideline/spi/mappers/guideline-domain.mapper';

import type { CreateGuidelineModel } from '@modules/guideline/domain/models/create-guideline.model';
import type { GuidelineModel } from '@modules/guideline/domain/models/guideline.model';
import type { UpdateGuidelineModel } from '@modules/guideline/domain/models/update-guideline.model';
import type { GuidelinePort } from '@modules/guideline/domain/ports/guideline.port';

@Injectable()
export class GuidelineAdapter implements GuidelinePort {
  async list(): Promise<GuidelineModel[]> {
    const db = getDb();
    const rows = await db
      .select()
      .from(guidelinesTable)
      .orderBy(desc(guidelinesTable.updatedAt));

    return rows.map((row) => GuidelineDomainMapper.toModel(row));
  }

  async findById(id: string): Promise<GuidelineModel | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(guidelinesTable)
      .where(eq(guidelinesTable.id, id))
      .limit(1);

    return row ? GuidelineDomainMapper.toModel(row) : null;
  }

  async create(model: CreateGuidelineModel): Promise<GuidelineModel> {
    const db = getDb();
    const [created] = await db
      .insert(guidelinesTable)
      .values({
        title: model.title,
        content: model.content,
      })
      .returning();

    return GuidelineDomainMapper.toModel(created);
  }

  async update(
    id: string,
    model: UpdateGuidelineModel,
  ): Promise<GuidelineModel | null> {
    const db = getDb();
    const [updated] = await db
      .update(guidelinesTable)
      .set({
        title: model.title,
        content: model.content,
        updatedAt: new Date(),
      })
      .where(eq(guidelinesTable.id, id))
      .returning();

    return updated ? GuidelineDomainMapper.toModel(updated) : null;
  }

  async deleteById(id: string): Promise<boolean> {
    const db = getDb();
    const deleted = await db
      .delete(guidelinesTable)
      .where(eq(guidelinesTable.id, id))
      .returning({ id: guidelinesTable.id });

    return deleted.length > 0;
  }
}
