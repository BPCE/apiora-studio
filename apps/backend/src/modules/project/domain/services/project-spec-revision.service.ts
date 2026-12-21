import { randomUUID } from 'node:crypto';

import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  APP_CONFIG_PORT,
  RULESET_BUNDLE_PORT,
  RULESET_VERSION_PORT,
  SPEC_REVISION_PORT,
  SPEC_SNAPSHOT_PORT,
  STORAGE_PORT,
} from '@shared/tokens/port.tokens';

import type { ShadowAnalysis } from '@apiora/lint-persistence';
import type { AppConfigPort } from '@shared/ports/app-config.port';
import type { StoragePort } from '@shared/ports/storage.port';

import { buildProjectSpecStorageKey } from '@common/utils/project-spec-storage-key.util';

import { specEtag } from '../helpers/spec-revision-etag';
import {
  SpecRevisionConflictError,
  SpecSavePreconditionRequiredError,
} from '../ports/spec-revision.port';

import type {
  PromotionLease,
  RulesetBundlePort,
  RulesetVersionPort,
} from '@modules/ruleset/domain/ports/ruleset-version.port';
import type { PersistProjectModel } from '../models/persist-project.model';
import type { PersistProjectLintModel } from '../models/persist-project-lint.model';
import type { ProjectModel } from '../models/project.model';
import type { ProjectSpecMetadata } from '../models/project-spec-metadata.model';
import type { SaveProjectSpecModel } from '../models/save-project-spec.model';
import type { SpecRevisionPort } from '../ports/spec-revision.port';
import type { SpecSnapshotPort } from '../ports/spec-snapshot.port';

@Injectable()
export class ProjectSpecRevisionService {
  constructor(
    @Inject(SPEC_REVISION_PORT) private readonly revisions: SpecRevisionPort,
    @Inject(SPEC_SNAPSHOT_PORT) private readonly snapshots: SpecSnapshotPort,
    @Inject(APP_CONFIG_PORT) private readonly config: AppConfigPort,
    @Optional()
    @Inject(RULESET_VERSION_PORT)
    private readonly versions?: RulesetVersionPort,
    @Optional()
    @Inject(RULESET_BUNDLE_PORT)
    private readonly bundles?: RulesetBundlePort,
    @Optional()
    @Inject(STORAGE_PORT)
    private readonly legacyStorage?: StoragePort,
  ) {}

  enabledFor(projectId: string): boolean {
    return this.config.s3ProjectIds?.includes(projectId) === true;
  }

  publishLegacy(
    state: PersistProjectLintModel,
    revision: bigint,
    generation: bigint,
    versionId?: string,
    promotionLease?: PromotionLease,
    analysis?: ShadowAnalysis & { snapshotHash: string; bundleHash: string },
  ) {
    return this.revisions.publishLegacy(
      state,
      revision,
      generation,
      versionId,
      promotionLease,
      analysis,
    );
  }

  async assertLegacyWriteCurrent(workspaceId: string, projectId: string) {
    if (await this.revisions.current(workspaceId, projectId))
      throw new SpecRevisionConflictError(
        'Specification storage changed the save protocol; reload before retrying',
      );
  }

  beginLegacyFile(projectId: string, versionId: string) {
    return this.revisions.beginLegacyFile(projectId, versionId);
  }

  async activeBundle(projectId: string) {
    const version = await this.versions?.activeForProject(projectId);
    return version && this.bundles
      ? {
          versionId: version.id,
          rulesetId: version.rulesetId,
          hash: version.bundleHash,
          bytes: await this.bundles.read(version),
        }
      : null;
  }

  async read(workspaceId: string, projectId: string) {
    const current = await this.revisions.current(workspaceId, projectId);

    if (!current) return null;

    return {
      ...current,
      content: await this.snapshots.read(current.reference),
    };
  }

  async createWithSnapshot(
    project: PersistProjectModel,
    content: string,
  ): Promise<ProjectModel> {
    const projectId = randomUUID();
    // Upload first. An ambiguous commit must never trigger deletion of the immutable object.
    const reference = await this.snapshots.put(projectId, content);
    return this.revisions.createWithSnapshot(
      project,
      {
        projectId,
        workspaceId: project.workspaceId,
        content,
        expectedRevision: 0n,
        saveRequestId: randomUUID(),
        rulesetVersionId: this.config.lintRulesetVersionId,
      },
      reference,
    );
  }

  async ensureSnapshot(
    workspaceId: string,
    projectId: string,
    content?: string,
  ) {
    if (await this.revisions.current(workspaceId, projectId)) return;

    const yaml =
      content ??
      (await this.legacyStorage?.readText(
        buildProjectSpecStorageKey(workspaceId, projectId),
      ));

    if (yaml === undefined)
      throw new Error('Legacy specification is unavailable for migration');

    return this.save({
      workspaceId,
      projectId,
      content: yaml,
      expectedRevision: 0n,
      saveRequestId: randomUUID(),
    });
  }

  async save(model: SaveProjectSpecModel, metadata?: ProjectSpecMetadata) {
    if (!model.saveRequestId || model.expectedRevision === undefined)
      throw new SpecSavePreconditionRequiredError(
        'If-Match and saveRequestId are required',
      );

    // A migrated project must never fall back to the filesystem if activation is disabled later.
    const version = this.config.lintRulesetVersionId;
    const input = {
      ...model,
      saveRequestId: model.saveRequestId,
      expectedRevision: model.expectedRevision,
      rulesetVersionId: version,
      metadata,
    };
    const existing = await this.revisions.replay(input);
    const ack =
      existing ??
      (await this.revisions.save(
        input,
        await this.snapshots.put(model.projectId, model.content),
      ));
    return {
      format: 'yaml' as const,
      content: model.content,
      specRevision: ack.revision.toString(),
      etag: specEtag(model.projectId, ack.revision),
      lintGeneration: ack.generation.toString(),
    };
  }
}
