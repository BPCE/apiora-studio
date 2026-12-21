/* eslint-disable @typescript-eslint/unbound-method -- Assertions inspect jest-mock-extended spies, without invoking detached methods. */
import {
  OPENAPI_STUDIO_CONTENT_MAX_LINES,
  OPENAPI_STUDIO_CONTENT_TOO_LARGE_MESSAGE,
} from '@apiora/contracts';
import { mock, mockReset } from 'jest-mock-extended';

import type { StoragePort } from '@shared/ports/storage.port';
import type { MockProxy } from 'jest-mock-extended';

import { slugify } from '@common/utils/slugify.util';
import {
  ProjectNotFoundError,
  ProjectSlugAlreadyExistsError,
  ProjectValidationError,
} from '@modules/project/domain/errors/project.error';
import { buildProjectModel } from '@modules/project/domain/models/__fixtures__/project-model.fixture';
import { ImportProjectUseCase } from '@modules/project/domain/use-cases/import-project.use-case';

import type { ImportProjectModel } from '@modules/project/domain/models/import-project.model';
import type { ProjectPort } from '@modules/project/domain/ports/project.port';
import type { ProjectLintPort } from '@modules/project/domain/ports/project-lint.port';
import type { ProjectSpecRevisionService } from '@modules/project/domain/services/project-spec-revision.service';
import type { SaveProjectSpecUseCase } from '@modules/project/domain/use-cases/save-project-spec.use-case';

const VALID_YAML = `openapi: 3.0.3
info:
  title: Payments API
  version: 1.0.0
paths: {}
`;

const VALID_JSON = JSON.stringify({
  openapi: '3.0.3',
  info: { title: 'JSON Payments', version: '1.0.0' },
  paths: {},
});

function buildImportModel(
  overrides: Partial<ImportProjectModel> = {},
): ImportProjectModel {
  return {
    workspaceId: 'c757faef-c973-4fc0-9ff2-f7f13fed3324',
    content: VALID_YAML,
    projectType: 'rest',
    ...overrides,
  };
}

describe('[UNIT] ImportProjectUseCase - import OpenAPI', () => {
  let useCase: ImportProjectUseCase;
  const projectPort: MockProxy<ProjectPort> = mock<ProjectPort>();
  const storagePort: MockProxy<StoragePort> = mock<StoragePort>();
  const projectLintPort: MockProxy<ProjectLintPort> = mock<ProjectLintPort>();
  const revisions: MockProxy<ProjectSpecRevisionService> =
    mock<ProjectSpecRevisionService>();

  const saveSpec = mock<SaveProjectSpecUseCase>();

  beforeEach(() => {
    mockReset(saveSpec);
    mockReset(projectPort);
    mockReset(storagePort);
    mockReset(projectLintPort);
    mockReset(revisions);
    useCase = new ImportProjectUseCase(projectPort, revisions, saveSpec);
  });

  it('creates a project from YAML and writes the imported spec', async () => {
    const model = buildImportModel();
    const slug = slugify('Payments API');
    const created = buildProjectModel({
      workspaceId: model.workspaceId,
      title: 'Payments API',
      slug,
    });

    projectPort.findByIdentity.mockResolvedValue(null);
    revisions.createWithSnapshot.mockResolvedValue(created);
    storagePort.writeText.mockResolvedValue(undefined);

    const result = await useCase.execute(model);

    expect(result.created).toBe(true);
    expect(result.project).toEqual(created);
    expect(storagePort.writeText).not.toHaveBeenCalled();
    const yamlContent = revisions.createWithSnapshot.mock.calls[0][1];
    expect(yamlContent).toContain('title: Payments API');
    expect(revisions.createWithSnapshot.mock.calls).toEqual([
      [
        expect.objectContaining({ workspaceId: created.workspaceId, slug }),
        expect.stringContaining('title: Payments API'),
      ],
    ]);
  });

  it('rejects documents above the studio OpenAPI size ceiling', async () => {
    const model = buildImportModel({
      content: `${'x\n'.repeat(OPENAPI_STUDIO_CONTENT_MAX_LINES + 1)}`,
    });

    await expect(useCase.execute(model)).rejects.toMatchObject({
      name: ProjectValidationError.name,
      message: OPENAPI_STUDIO_CONTENT_TOO_LARGE_MESSAGE,
    });
    expect(revisions.createWithSnapshot.mock.calls).toEqual([]);
    expect(storagePort.writeText.mock.calls).toEqual([]);
  });

  it('normalizes JSON content to YAML on create', async () => {
    const model = buildImportModel({ content: VALID_JSON });
    const slug = slugify('JSON Payments');
    const created = buildProjectModel({
      workspaceId: model.workspaceId,
      title: 'JSON Payments',
      slug,
    });

    projectPort.findByIdentity.mockResolvedValue(null);
    revisions.createWithSnapshot.mockResolvedValue(created);
    storagePort.writeText.mockResolvedValue(undefined);

    const result = await useCase.execute(model);

    expect(result.created).toBe(true);
    const yamlContent = revisions.createWithSnapshot.mock.calls[0][1];
    expect(yamlContent).toContain('openapi: 3.0.3');
    expect(yamlContent).toContain('title: JSON Payments');
    expect(yamlContent.trimStart().startsWith('{')).toBe(false);
  });

  it('uses an explicit title over info.title', async () => {
    const model = buildImportModel({ title: 'Custom Title' });
    const slug = slugify('Custom Title');
    const created = buildProjectModel({
      workspaceId: model.workspaceId,
      title: 'Custom Title',
      slug,
    });

    projectPort.findByIdentity.mockResolvedValue(null);
    revisions.createWithSnapshot.mockResolvedValue(created);
    storagePort.writeText.mockResolvedValue(undefined);

    await useCase.execute(model);

    expect(revisions.createWithSnapshot.mock.calls[0][0].title).toBe(
      'Custom Title',
    );
  });

  it('replaces an existing project through the immutable save protocol', async () => {
    const existing = buildProjectModel();
    const model = buildImportModel({
      projectId: existing.id,
      content: VALID_YAML,
      expectedRevision: 0n,
      saveRequestId: 'a'.repeat(36),
    });
    projectPort.findById.mockResolvedValue(existing);
    const result = await useCase.execute(model);
    expect(result.created).toBe(false);
    expect(saveSpec.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: existing.id,
        expectedRevision: 0n,
        saveRequestId: model.saveRequestId,
        content: expect.stringContaining('title: Payments API'),
      }),
    );
    expect(storagePort.writeText).not.toHaveBeenCalled();
    expect(projectLintPort.markPending).not.toHaveBeenCalled();
  });

  it('throws when replace targets a missing project', async () => {
    const model = buildImportModel({
      projectId: '488870b5-0f9f-4aca-9c65-eb5d96b235cf',
    });
    projectPort.findById.mockResolvedValue(null);

    await expect(useCase.execute(model)).rejects.toBeInstanceOf(
      ProjectNotFoundError,
    );
    expect(storagePort.writeText.mock.calls).toHaveLength(0);
  });

  it('throws when the same name, spec version, and document version already exist on create', async () => {
    const model = buildImportModel();
    const slug = slugify('Payments API');
    projectPort.findByIdentity.mockResolvedValue(buildProjectModel({ slug }));

    await expect(useCase.execute(model)).rejects.toBeInstanceOf(
      ProjectSlugAlreadyExistsError,
    );
    expect(revisions.createWithSnapshot.mock.calls).toHaveLength(0);
  });

  it('creates a second project with the same name when the document version differs', async () => {
    const model = buildImportModel({
      content: `openapi: 3.0.3
info:
  title: Payments API
  version: 2.0.0
paths: {}
`,
    });
    const slug = slugify('Payments API');
    const created = buildProjectModel({
      workspaceId: model.workspaceId,
      title: 'Payments API',
      slug,
      documentVersion: '2.0.0',
    });

    projectPort.findByIdentity.mockResolvedValue(null);
    revisions.createWithSnapshot.mockResolvedValue(created);
    storagePort.writeText.mockResolvedValue(undefined);

    const result = await useCase.execute(model);

    expect(result.created).toBe(true);
    expect(projectPort.findByIdentity.mock.calls[0]).toEqual([
      model.workspaceId,
      slug,
      '3.0.3',
      '2.0.0',
    ]);
    expect(revisions.createWithSnapshot.mock.calls[0][0].documentVersion).toBe(
      '2.0.0',
    );
  });

  it('stores Swagger 2 as spec version 2.0', async () => {
    const model = buildImportModel({
      content: `swagger: "2.0"
info:
  title: Orders with lists
  version: 1.0.0
paths: {}
`,
    });
    const created = buildProjectModel({
      workspaceId: model.workspaceId,
      title: 'Orders with lists',
      slug: slugify('Orders with lists'),
      specVersion: '2.0',
    });
    projectPort.findByIdentity.mockResolvedValue(null);
    revisions.createWithSnapshot.mockResolvedValue(created);
    storagePort.writeText.mockResolvedValue(undefined);

    await useCase.execute(model);

    expect(revisions.createWithSnapshot.mock.calls[0][0].specVersion).toBe(
      '2.0',
    );
  });

  it('stores OpenAPI 3.1 as spec version 3.1.0', async () => {
    const model = buildImportModel({
      content: `openapi: 3.1.0
info:
  title: Catalog 3.1
  version: 1.0.0
paths: {}
`,
    });
    const created = buildProjectModel({
      workspaceId: model.workspaceId,
      title: 'Catalog 3.1',
      slug: slugify('Catalog 3.1'),
      specVersion: '3.1.0',
    });
    projectPort.findByIdentity.mockResolvedValue(null);
    revisions.createWithSnapshot.mockResolvedValue(created);
    storagePort.writeText.mockResolvedValue(undefined);

    await useCase.execute(model);

    expect(revisions.createWithSnapshot.mock.calls[0][0].specVersion).toBe(
      '3.1.0',
    );
  });

  it('stores OpenAPI 3.0.1 as spec version 3.0.1', async () => {
    const model = buildImportModel({
      content: `openapi: 3.0.1
info:
  title: Catalog 3.0.1
  version: 1.0.0
paths: {}
`,
    });
    const created = buildProjectModel({
      workspaceId: model.workspaceId,
      title: 'Catalog 3.0.1',
      slug: slugify('Catalog 3.0.1'),
      specVersion: '3.0.1',
    });
    projectPort.findByIdentity.mockResolvedValue(null);
    revisions.createWithSnapshot.mockResolvedValue(created);
    storagePort.writeText.mockResolvedValue(undefined);

    await useCase.execute(model);

    expect(revisions.createWithSnapshot.mock.calls[0][0].specVersion).toBe(
      '3.0.1',
    );
  });

  it('rejects invalid OpenAPI content', async () => {
    const model = buildImportModel({ content: 'not: valid: openapi: [[' });

    await expect(useCase.execute(model)).rejects.toBeInstanceOf(
      ProjectValidationError,
    );
    expect(revisions.createWithSnapshot.mock.calls).toHaveLength(0);
  });
});
