export const buildWorkspaceStoragePrefix = (workspaceId: string): string =>
  `w/${workspaceId}`;

export const buildProjectStoragePrefix = (
  workspaceId: string,
  projectId: string,
): string =>
  `${buildWorkspaceStoragePrefix(workspaceId)}/projects/${projectId}`;

export const buildProjectSpecStorageKey = (
  workspaceId: string,
  projectId: string,
): string => `${buildProjectStoragePrefix(workspaceId, projectId)}/spec.yaml`;
