import { ProjectSlugAlreadyExistsError } from '../errors/project.error';

import type { ProjectPort } from '../ports/project.port';

export async function ensureProjectIdentityAvailable(
  projectPort: ProjectPort,
  input: {
    workspaceId: string;
    slug: string;
    specVersion: string;
    documentVersion: string;
    excludeProjectId?: string;
  },
): Promise<void> {
  const existing = await projectPort.findByIdentity(
    input.workspaceId,
    input.slug,
    input.specVersion,
    input.documentVersion,
  );
  if (existing && existing.id !== input.excludeProjectId) {
    throw new ProjectSlugAlreadyExistsError();
  }
}
