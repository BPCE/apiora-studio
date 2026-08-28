import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { createEmptyProjectSpecSnapshots } from '@apiora/studio-spec';

import { hydrateSessionFromServer } from '../utils/project-spec-session.engine';
import { rememberProjectWorkspaceBundle } from '../utils/load-project-workspace.util';
import { ProjectClientStateService } from './project-client-state.service';
import { ProjectLintBadgeService } from './project-lint-badge.service';
import { ProjectSpecSessionService } from './project-spec-session.service';
import { ProjectWorkspaceStore } from './project-workspace.store';

describe('ProjectClientStateService', () => {
  it('clears session, workspace store, and lint badge', () => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
    });

    const session = TestBed.inject(ProjectSpecSessionService);
    const store = TestBed.inject(ProjectWorkspaceStore);
    const lintBadge = TestBed.inject(ProjectLintBadgeService);
    const clientState = TestBed.inject(ProjectClientStateService);

    hydrateSessionFromServer(session, 'p1', 'openapi: 3.0.3\ninfo:\n  title: Demo\n  version: 1.0.0\npaths: {}\n');
    rememberProjectWorkspaceBundle(
      'p1',
      {
        id: 'p1',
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
      },
      'openapi: 3.0.3\ninfo:\n  title: Demo\n  version: 1.0.0\npaths: {}\n',
      createEmptyProjectSpecSnapshots(),
      session,
      store,
    );
    lintBadge.setCount(4);

    expect(session.get('p1')).not.toBeNull();
    expect(store.get('p1')).not.toBeNull();
    expect(lintBadge.issueCount()).toBe(4);

    clientState.clear();

    expect(session.get('p1')).toBeNull();
    expect(store.get('p1')).toBeNull();
    expect(lintBadge.issueCount()).toBe(0);
  });
});
