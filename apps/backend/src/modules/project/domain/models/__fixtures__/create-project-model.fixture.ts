import type { CreateProjectModel } from '../create-project.model';

export const buildCreateProjectModel = (
  override: Partial<CreateProjectModel> = {},
): CreateProjectModel => ({
  workspaceId: '10bd316d-3ca8-46df-a42b-277216c9a777',
  title: 'Customer Management API',
  projectType: 'rest',
  specVersion: '3.0.3',
  ...override,
});
