import { getDb } from '@infrastructure/database/drizzle.client';
import { buildPersistWorkspaceModel } from '@modules/workspace/domain/models/__fixtures__/persist-workspace-model.fixture';
import { WorkspaceAdapter } from '@modules/workspace/spi/adapters/workspace.adapter';
import { buildWorkspaceEntity } from '@modules/workspace/spi/entities/__fixtures__/workspace-entity.fixture';
import { CreateWorkspaceEntityMapper } from '@modules/workspace/spi/mappers/create-workspace-entity.mapper';
import { WorkspaceDomainMapper } from '@modules/workspace/spi/mappers/workspace-domain.mapper';

jest.mock('@infrastructure/database/drizzle.client', () => ({
  getDb: jest.fn(),
}));

describe('[UNIT] WorkspaceAdapter - create workspace', () => {
  let adapter: WorkspaceAdapter;

  beforeEach(() => {
    jest.clearAllMocks();
    adapter = new WorkspaceAdapter();
  });

  it('creates and maps workspace entity to domain model', async () => {
    const model = buildPersistWorkspaceModel();
    const createdEntity = buildWorkspaceEntity({ slug: model.slug });

    const returning = jest.fn().mockResolvedValue([createdEntity]);
    const values = jest.fn().mockReturnValue({ returning });
    const insert = jest.fn().mockReturnValue({ values });
    (getDb as jest.Mock).mockReturnValue({ insert });

    const result = await adapter.create(model);

    expect(insert).toHaveBeenCalled();
    expect(values).toHaveBeenCalledWith(
      CreateWorkspaceEntityMapper.toEntity(model),
    );
    expect(returning).toHaveBeenCalled();
    expect(result).toEqual(WorkspaceDomainMapper.toModel(createdEntity));
  });

  it('finds workspace by slug and maps it to domain model', async () => {
    const slug = 'workspace-slug';
    const entity = buildWorkspaceEntity({ slug });

    const limit = jest.fn().mockResolvedValue([entity]);
    const where = jest.fn().mockReturnValue({ limit });
    const from = jest.fn().mockReturnValue({ where });
    const select = jest.fn().mockReturnValue({ from });
    (getDb as jest.Mock).mockReturnValue({ select });

    const result = await adapter.findBySlug(slug);

    expect(select).toHaveBeenCalled();
    expect(from).toHaveBeenCalled();
    expect(where).toHaveBeenCalled();
    expect(limit).toHaveBeenCalledWith(1);
    expect(result).toEqual(WorkspaceDomainMapper.toModel(entity));
  });

  it('finds workspace by name and maps it to domain model', async () => {
    const name = 'Workspace Name';
    const entity = buildWorkspaceEntity({ name });

    const limit = jest.fn().mockResolvedValue([entity]);
    const where = jest.fn().mockReturnValue({ limit });
    const from = jest.fn().mockReturnValue({ where });
    const select = jest.fn().mockReturnValue({ from });
    (getDb as jest.Mock).mockReturnValue({ select });

    const result = await adapter.findByName(name);

    expect(select).toHaveBeenCalled();
    expect(from).toHaveBeenCalled();
    expect(where).toHaveBeenCalled();
    expect(limit).toHaveBeenCalledWith(1);
    expect(result).toEqual(WorkspaceDomainMapper.toModel(entity));
  });

  it('returns null when workspace is not found by slug', async () => {
    const limit = jest.fn().mockResolvedValue([]);
    const where = jest.fn().mockReturnValue({ limit });
    const from = jest.fn().mockReturnValue({ where });
    const select = jest.fn().mockReturnValue({ from });
    (getDb as jest.Mock).mockReturnValue({ select });

    const result = await adapter.findBySlug('unknown-slug');

    expect(result).toBeNull();
  });

  it('lists workspaces with pagination and hasNext', async () => {
    const entities = [
      buildWorkspaceEntity(),
      buildWorkspaceEntity(),
      buildWorkspaceEntity(),
    ];
    const limit = 2;
    const page = 1;

    const offset = jest.fn().mockResolvedValue(entities);
    const limitFn = jest.fn().mockReturnValue({ offset });
    const orderBy = jest.fn().mockReturnValue({ limit: limitFn });
    const from = jest.fn().mockReturnValue({ orderBy });
    const select = jest.fn().mockReturnValue({ from });
    (getDb as jest.Mock).mockReturnValue({ select });

    const result = await adapter.list(page, limit);

    expect(select).toHaveBeenCalled();
    expect(from).toHaveBeenCalled();
    expect(orderBy).toHaveBeenCalledTimes(1);
    expect(limitFn).toHaveBeenCalledWith(limit + 1);
    expect(offset).toHaveBeenCalledWith(0);
    expect(result.items).toEqual(
      entities
        .slice(0, limit)
        .map((entity) => WorkspaceDomainMapper.toModel(entity)),
    );
    expect(result.hasNext).toBe(true);
  });
});
