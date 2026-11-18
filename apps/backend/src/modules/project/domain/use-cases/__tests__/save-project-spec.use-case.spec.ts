/* eslint-disable @typescript-eslint/unbound-method -- Assertions inspect jest-mock-extended spies, without invoking detached methods. */
import { mock, mockReset } from 'jest-mock-extended';

import type { StoragePort } from '@shared/ports/storage.port';

import {
  ProjectNotFoundError,
  ProjectValidationError,
} from '@modules/project/domain/errors/project.error';
import { buildProjectModel } from '@modules/project/domain/models/__fixtures__/project-model.fixture';
import { SaveProjectSpecUseCase } from '@modules/project/domain/use-cases/save-project-spec.use-case';

import type { ProjectPort } from '@modules/project/domain/ports/project.port';
import type { ProjectLintPort } from '@modules/project/domain/ports/project-lint.port';
import type { ProjectSpecRevisionService } from '@modules/project/domain/services/project-spec-revision.service';

const yaml = 'openapi: 3.0.3\ninfo: {title: Test, version: 1.0.0}\npaths: {}\n';

describe('SaveProjectSpecUseCase — immutable producer only', () => {
  const projects = mock<ProjectPort>(),
    storage = mock<StoragePort>(),
    lint = mock<ProjectLintPort>(),
    revisions = mock<ProjectSpecRevisionService>();
  const useCase = new SaveProjectSpecUseCase(projects, revisions);

  beforeEach(() => {
    for (const port of [projects, storage, lint, revisions]) mockReset(port);
  });

  it('delegates the exact revision/idempotent request without filesystem writes or clearing diagnostics', async () => {
    const p = buildProjectModel();
    projects.findById.mockResolvedValue(p);
    const input = {
      workspaceId: p.workspaceId,
      projectId: p.id,
      content: yaml,
      expectedRevision: 1n,
      saveRequestId: 'request',
    };
    const saved = {
      format: 'yaml' as const,
      content: yaml,
      specRevision: '2',
      etag: 'etag',
      lintGeneration: '2',
    };
    revisions.save.mockResolvedValue(saved);
    expect(await useCase.execute(input)).toEqual(saved);
    expect(revisions.save).toHaveBeenCalledWith(input, {
      title: 'Test',
      version: '1.0.0',
      description: '',
      specVersion: '3.0.3',
    });
    expect(storage.writeText).not.toHaveBeenCalled();
    expect(lint.markPending).not.toHaveBeenCalled();
  });

  it('rejects an unknown project before storing a snapshot', async () => {
    projects.findById.mockResolvedValue(null);
    await expect(
      useCase.execute({ workspaceId: 'w', projectId: 'p', content: yaml }),
    ).rejects.toBeInstanceOf(ProjectNotFoundError);
    expect(revisions.save).not.toHaveBeenCalled();
  });

  it('rejects an invalid contract before enqueueing', async () => {
    projects.findById.mockResolvedValue(buildProjectModel());
    await expect(
      useCase.execute({
        workspaceId: 'w',
        projectId: 'p',
        content: 'not: [valid',
      }),
    ).rejects.toBeInstanceOf(ProjectValidationError);
    expect(revisions.save).not.toHaveBeenCalled();
  });

  it('propagates revision/storage errors instead of falling back to the filesystem', async () => {
    projects.findById.mockResolvedValue(buildProjectModel());
    const error = new Error('revision conflict');
    revisions.save.mockRejectedValue(error);
    await expect(
      useCase.execute({ workspaceId: 'w', projectId: 'p', content: yaml }),
    ).rejects.toBe(error);
    expect(storage.writeText).not.toHaveBeenCalled();
  });
});
