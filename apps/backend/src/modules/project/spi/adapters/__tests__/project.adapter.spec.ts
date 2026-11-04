import { getDb } from '@infrastructure/database/drizzle.client';
import { ProjectSlugAlreadyExistsError } from '@modules/project/domain/errors/project.error';
import { ProjectAdapter } from '@modules/project/spi/adapters/project.adapter';
import { buildProjectEntity } from '@modules/project/spi/entities/__fixtures__/project-entity.fixture';
import { CreateProjectEntityMapper } from '@modules/project/spi/mappers/create-project-entity.mapper';
import { ProjectDomainMapper } from '@modules/project/spi/mappers/project-domain.mapper';

jest.mock('@infrastructure/database/drizzle.client', () => ({
  getDb: jest.fn(),
}));

describe('[UNIT] ProjectAdapter - project persistence', () => {
  let adapter: ProjectAdapter;

  beforeEach(() => {
    jest.clearAllMocks();
    adapter = new ProjectAdapter();
  });

  it('creates a project row', async () => {
    const project = {
      workspaceId: '10bd316d-3ca8-46df-a42b-277216c9a777',
      title: 'Customer Management API',
      slug: 'customer-management-api',
      description: '',
      projectType: 'rest' as const,
      specFamily: 'openapi' as const,
      specVersion: '3.0.3',
      documentVersion: '1.0.0',
      currentStep: 'info' as const,
    };
    const createdProject = buildProjectEntity({ slug: project.slug });
    const projectReturning = jest.fn().mockResolvedValue([createdProject]);
    const projectValues = jest.fn().mockReturnValue({
      returning: projectReturning,
    });
    const insert = jest.fn().mockReturnValue({ values: projectValues });
    const tx = {
      insert,
      execute: jest.fn().mockResolvedValue(undefined),
      select: jest.fn().mockReturnValue({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockResolvedValue([{ id: null }]),
        }),
      }),
    };
    (getDb as jest.Mock).mockReturnValue({
      transaction: (callback: (transaction: unknown) => Promise<unknown>) =>
        callback(tx),
    });

    const result = await adapter.create(project);

    expect(insert).toHaveBeenCalledTimes(1);
    expect(projectValues).toHaveBeenCalledWith(
      CreateProjectEntityMapper.toEntity(project),
    );
    expect(result).toEqual(ProjectDomainMapper.toModel(createdProject));
  });

  it('maps identity unique violations to a conflict error', async () => {
    const project = {
      workspaceId: '10bd316d-3ca8-46df-a42b-277216c9a777',
      title: 'Customer Management API',
      slug: 'customer-management-api',
      description: '',
      projectType: 'rest' as const,
      specFamily: 'openapi' as const,
      specVersion: '3.0.3',
      documentVersion: '1.0.0',
      currentStep: 'info' as const,
    };
    const projectReturning = jest.fn().mockRejectedValue({
      cause: {
        code: '23505',
        constraint: 'projects_workspace_identity_unique',
      },
    });
    const projectValues = jest.fn().mockReturnValue({
      returning: projectReturning,
    });
    const insert = jest.fn().mockReturnValue({ values: projectValues });
    const tx = {
      insert,
      execute: jest.fn().mockResolvedValue(undefined),
      select: jest.fn().mockReturnValue({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockResolvedValue([{ id: null }]),
        }),
      }),
    };
    (getDb as jest.Mock).mockReturnValue({
      transaction: (callback: (transaction: unknown) => Promise<unknown>) =>
        callback(tx),
    });

    await expect(adapter.create(project)).rejects.toBeInstanceOf(
      ProjectSlugAlreadyExistsError,
    );
  });

  it('finds a project by workspace identity', async () => {
    const entity = buildProjectEntity({ slug: 'customer-management-api' });
    const limit = jest.fn().mockResolvedValue([entity]);
    const where = jest.fn().mockReturnValue({ limit });
    const from = jest.fn().mockReturnValue({ where });
    const select = jest.fn().mockReturnValue({ from });
    (getDb as jest.Mock).mockReturnValue({ select });

    const result = await adapter.findByIdentity(
      entity.workspaceId,
      'customer-management-api',
      '3.0.3',
      '1.0.0',
    );

    expect(result).toEqual(ProjectDomainMapper.toModel(entity));
  });
});
