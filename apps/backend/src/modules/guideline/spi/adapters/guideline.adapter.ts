import { Injectable } from '@nestjs/common';
import { asc, eq, sql } from 'drizzle-orm';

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
      .orderBy(asc(guidelinesTable.position), asc(guidelinesTable.createdAt));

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
    const [maxRow] = await db
      .select({
        maxPosition: sql<
          number | string | null
        >`max(${guidelinesTable.position})`,
      })
      .from(guidelinesTable);
    const rawMax = maxRow?.maxPosition;
    // Empty table → Postgres max() is null → start at 0.
    // Avoid Number(null) === 0, which would wrongly yield next = 1.
    let nextPosition = 0;
    if (rawMax != null) {
      const maxPosition = Number(rawMax);
      if (Number.isFinite(maxPosition)) {
        nextPosition = maxPosition + 1;
      }
    }

    const [created] = await db
      .insert(guidelinesTable)
      .values({
        title: model.title,
        content: model.content,
        position: nextPosition,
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

  async reorder(ids: string[]): Promise<GuidelineModel[]> {
    if (ids.length === 0) {
      return this.list();
    }

    const db = getDb();
    const values = sql.join(
      ids.map((id, index) => sql`(${id}::uuid, ${index}::integer)`),
      sql`, `,
    );

    // One statement: atomic, no N round-trips, safe on a single pg connection.
    await db.execute(sql`
      UPDATE ${guidelinesTable} AS g
      SET position = v.position
      FROM (VALUES ${values}) AS v(id, position)
      WHERE g.id = v.id
    `);

    return this.list();
  }
}
