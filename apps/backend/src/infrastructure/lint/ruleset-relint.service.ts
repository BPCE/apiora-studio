import { Inject, Injectable, Logger } from '@nestjs/common';
import { RULESET_VERSION_PORT, STORAGE_PORT } from '@shared/tokens/port.tokens';

import type { StoragePort } from '@shared/ports/storage.port';

import { buildProjectSpecStorageKey } from '@common/utils/project-spec-storage-key.util';
import { SpecRevisionConflictError } from '@modules/project/domain/ports/spec-revision.port';
import { ProjectSpecRevisionService } from '@modules/project/domain/services/project-spec-revision.service';
import { promotionRequestId } from '@modules/ruleset/domain/helpers/promotion-request-id';

import type {
  LegacyReadFailure,
  RulesetPromotion,
  RulesetVersionPort,
} from '@modules/ruleset/domain/ports/ruleset-version.port';

/** Durable promotion fanout and isolated project retries. Nest timer only; lease fencing stays in the port. */
@Injectable()
export class RulesetRelintService {
  private readonly logger = new Logger(RulesetRelintService.name);
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;

  constructor(
    @Inject(RULESET_VERSION_PORT) private readonly versions: RulesetVersionPort,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    private readonly revisions: ProjectSpecRevisionService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      if (this.running) return;

      this.running = this.processOnce()
        .catch((error) =>
          this.logger.error(
            'Ruleset relint batch failed; durable lease will allow retry',
            error,
          ),
        )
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

  async processOnce(leaseMs = 30000) {
    const event = await this.versions.claimPromotion(leaseMs);

    if (event) await this.processPromotion(event, leaseMs);
  }

  private async processPromotion(event: RulesetPromotion, leaseMs: number) {
    let lost = false;
    let renewing: Promise<void> | undefined;
    const timer = setInterval(
      () => {
        if (renewing || lost) return;

        renewing = this.versions
          .renewPromotion(event, leaseMs)
          .then((ok) => {
            lost = !ok;
          })
          .catch(() => {
            lost = true;
          })
          .finally(() => {
            renewing = undefined;
          });
      },
      Math.max(1, Math.floor(leaseMs / 3)),
    );
    timer.unref();

    try {
      const page = await this.versions.projects(event, 25);
      const deferred: string[] = [];
      const readFailures = new Map<string, LegacyReadFailure>();

      for (const project of page) {
        if (lost) throw new Error('Promotion lease lost');

        try {
          if (
            project.specRevision !== 0n ||
            !(await this.versions.activeForProject(project.id))
          )
            continue;

          const key = buildProjectSpecStorageKey(
            project.workspaceId,
            project.id,
          );
          let content: string;
          try {
            content = await this.storage.readText(key);
          } catch (error) {
            // The S3 adapter verifies bucket access before reporting a missing key.
            const exists = await this.storage
              .exists(key)
              .catch(() => undefined);
            readFailures.set(
              project.id,
              exists === false ? 'missing' : 'unavailable',
            );
            this.logger.warn(
              `Legacy spec read failed for project ${project.id}`,
              error,
            );
            continue;
          }

          try {
            await this.revisions.save({
              workspaceId: project.workspaceId,
              projectId: project.id,
              content,
              expectedRevision: 0n,
              saveRequestId: promotionRequestId(event.id, project.id),
            });
          } catch (error) {
            if (!(error instanceof SpecRevisionConflictError)) throw error;
          }
        } catch (error) {
          deferred.push(project.id);
          this.logger.warn(`Relint deferred for project ${project.id}`, error);
        }
      }

      if (lost) throw new Error('Promotion lease lost');

      // Deferred targeted intents and cursor commit atomically. Final SQL still fences expiry/token.
      await this.versions.enqueueBatch(event, page, deferred, readFailures);
    } finally {
      clearInterval(timer);
      await renewing;
    }
  }
}
