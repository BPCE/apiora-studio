import { describe, expect, it } from 'vitest';

import type { Project } from '@apiora/contracts';
import { createEmptyProjectSpecSnapshots } from '@apiora/studio-spec';

import { ProjectSpecSessionService } from '../services/project-spec-session.service';
import { ProjectWorkspaceStore } from '../services/project-workspace.store';
import { hydrateSessionFromServer } from './project-spec-session.engine';
import {
  buildProjectSessionFingerprint,
  rememberProjectWorkspaceBundle,
  tryReadWarmProjectWorkspace,
} from './load-project-workspace.util';

const SAMPLE_YAML = `openapi: 3.0.3
info:
  title: Demo
  version: 1.0.0
paths: {}
`;

function sampleProject(id = 'p1'): Project {
  return {
    id,
    workspaceId: 'w1',
    title: 'Demo',
    slug: 'demo',
    description: '',
    projectType: 'rest',
    specFamily: 'openapi',
    specVersion: '3.0.3',
    documentVersion: '1.0.0',
    currentStep: 'info',
    activeRulesetId: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('tryReadWarmProjectWorkspace', () => {
  it('returns null when the workspace store is empty', () => {
    const session = new ProjectSpecSessionService();
    const store = new ProjectWorkspaceStore();
    expect(tryReadWarmProjectWorkspace('p1', session, store)).toBeNull();
  });

  it('returns cached snapshots when the session fingerprint matches', () => {
    const session = new ProjectSpecSessionService();
    const store = new ProjectWorkspaceStore();
    hydrateSessionFromServer(session, 'p1', SAMPLE_YAML);

    const snapshots = createEmptyProjectSpecSnapshots();
    rememberProjectWorkspaceBundle(
      'p1',
      sampleProject(),
      SAMPLE_YAML,
      snapshots,
      session,
      store,
    );

    expect(buildProjectSessionFingerprint(session, 'p1')).toBe(store.get('p1')?.sessionFingerprint);

    const warm = tryReadWarmProjectWorkspace('p1', session, store);
    expect(warm).not.toBeNull();
    expect(warm?.fromCache).toBe(true);
    expect(warm?.snapshots).toBe(snapshots);
  });

  it('returns null when the session revision no longer matches', () => {
    const session = new ProjectSpecSessionService();
    const store = new ProjectWorkspaceStore();
    hydrateSessionFromServer(session, 'p1', SAMPLE_YAML);

    rememberProjectWorkspaceBundle(
      'p1',
      sampleProject(),
      SAMPLE_YAML,
      createEmptyProjectSpecSnapshots(),
      session,
      store,
    );

    const current = session.get('p1');
    expect(current).not.toBeNull();
    session.set('p1', {
      ...current!,
      persistedYaml: `${SAMPLE_YAML}\n# edited\n`,
    });

    expect(tryReadWarmProjectWorkspace('p1', session, store)).toBeNull();
  });
});
