import { Injectable } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';

import { getDb } from '@infrastructure/database/drizzle.client';
import { infoExtensionsTable } from '@infrastructure/database/schema';
import { CreateInfoExtensionEntityMapper } from '@modules/info-extension/spi/mappers/create-info-extension-entity.mapper';
import { InfoExtensionDomainMapper } from '@modules/info-extension/spi/mappers/info-extension-domain.mapper';
import { UpdateInfoExtensionEntityMapper } from '@modules/info-extension/spi/mappers/update-info-extension-entity.mapper';

import type { CreateInfoExtensionModel } from '@modules/info-extension/domain/models/create-info-extension.model';
import type { InfoExtensionModel } from '@modules/info-extension/domain/models/info-extension.model';
import type { UpdateInfoExtensionModel } from '@modules/info-extension/domain/models/update-info-extension.model';
import type { InfoExtensionPort } from '@modules/info-extension/domain/ports/info-extension.port';

@Injectable()
export class InfoExtensionAdapter implements InfoExtensionPort {
  async list(): Promise<InfoExtensionModel[]> {
    const db = getDb();
    const rows = await db
      .select()
      .from(infoExtensionsTable)
      .orderBy(asc(infoExtensionsTable.key));

    return rows.map((row) => InfoExtensionDomainMapper.toModel(row));
  }

  async findById(id: string): Promise<InfoExtensionModel | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(infoExtensionsTable)
      .where(eq(infoExtensionsTable.id, id))
      .limit(1);

    return row ? InfoExtensionDomainMapper.toModel(row) : null;
  }

  async findByKey(key: string): Promise<InfoExtensionModel | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(infoExtensionsTable)
      .where(eq(infoExtensionsTable.key, key))
      .limit(1);

    return row ? InfoExtensionDomainMapper.toModel(row) : null;
  }

  async create(model: CreateInfoExtensionModel): Promise<InfoExtensionModel> {
    const db = getDb();
    const [created] = await db
      .insert(infoExtensionsTable)
      .values(CreateInfoExtensionEntityMapper.toEntity(model))
      .returning();

    return InfoExtensionDomainMapper.toModel(created);
  }

  async update(
    id: string,
    model: UpdateInfoExtensionModel,
  ): Promise<InfoExtensionModel | null> {
    const db = getDb();
    const [updated] = await db
      .update(infoExtensionsTable)
      .set(UpdateInfoExtensionEntityMapper.toEntity(model))
      .where(eq(infoExtensionsTable.id, id))
      .returning();

    return updated ? InfoExtensionDomainMapper.toModel(updated) : null;
  }

  async deleteById(id: string): Promise<boolean> {
    const db = getDb();
    const deleted = await db
      .delete(infoExtensionsTable)
      .where(eq(infoExtensionsTable.id, id))
      .returning({ id: infoExtensionsTable.id });

    return deleted.length > 0;
  }
}
