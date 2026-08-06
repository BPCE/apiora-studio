import { getDb } from '@infrastructure/database/drizzle.client';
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
    (getDb as jest.Mock).mockReturnValue({ insert });

    const result = await adapter.create(project);

    expect(insert).toHaveBeenCalledTimes(1);
    expect(projectValues).toHaveBeenCalledWith(
      CreateProjectEntityMapper.toEntity(project),
    );
    expect(result).toEqual(ProjectDomainMapper.toModel(createdProject));
  });

  it('finds a project by slug in a workspace', async () => {
    const entity = buildProjectEntity({ slug: 'customer-management-api' });
    const limit = jest.fn().mockResolvedValue([entity]);
    const where = jest.fn().mockReturnValue({ limit });
    const from = jest.fn().mockReturnValue({ where });
    const select = jest.fn().mockReturnValue({ from });
    (getDb as jest.Mock).mockReturnValue({ select });

    const result = await adapter.findBySlug(
      entity.workspaceId,
      'customer-management-api',
    );

    expect(result).toEqual(ProjectDomainMapper.toModel(entity));
  });
});
