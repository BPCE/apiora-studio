import { Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';

import type {
  ActiveRulesetProjectRef,
  ActiveRulesetUsagePort,
} from '@shared/ports/active-ruleset-usage.port';

import { getDb } from '@infrastructure/database/drizzle.client';
import { projectsTable } from '@infrastructure/database/schema';

@Injectable()
export class ActiveRulesetUsageAdapter implements ActiveRulesetUsagePort {
  async listProjectsUsing(
    rulesetId: string,
  ): Promise<ActiveRulesetProjectRef[]> {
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
