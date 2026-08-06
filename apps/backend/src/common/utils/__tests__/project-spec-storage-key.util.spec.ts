import {
  buildProjectSpecStorageKey,
  buildProjectStoragePrefix,
  buildWorkspaceStoragePrefix,
} from '../project-spec-storage-key.util';

describe('project-spec-storage-key.util', () => {
  it('builds nested workspace and project storage paths', () => {
    expect(buildWorkspaceStoragePrefix('ws-1')).toBe('w/ws-1');
    expect(buildProjectStoragePrefix('ws-1', 'proj-1')).toBe(
      'w/ws-1/projects/proj-1',
    );
    expect(buildProjectSpecStorageKey('ws-1', 'proj-1')).toBe(
      'w/ws-1/projects/proj-1/spec.yaml',
    );
  });
});
