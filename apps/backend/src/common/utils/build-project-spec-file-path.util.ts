import { resolve } from 'node:path';

import { buildProjectSpecStorageKey } from './project-spec-storage-key.util';

export const buildProjectSpecFilePath = (
  storageRoot: string,
  workspaceId: string,
  projectId: string,
): string => {
  const key = buildProjectSpecStorageKey(workspaceId, projectId);
  return resolve(storageRoot, key);
};
