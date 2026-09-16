import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { describe, expect, it } from 'vitest';

import type { Project } from '@apiora/contracts';
import { createEmptyProjectSpecSnapshots } from '@apiora/studio-spec';

import { rememberProjectWorkspaceBundle } from '../utils/load-project-workspace.util';
import { hydrateSessionFromServer } from '../utils/project-spec-session.engine';
import {
  pickMostRecentlyUpdatedProject,
  ProjectClientStateService,
} from './project-client-state.service';
import { ProjectLintBadgeService } from './project-lint-badge.service';
import { ProjectSpecSessionService } from './project-spec-session.service';
import { ProjectWorkspaceStore } from './project-workspace.store';

const SAMPLE_YAML = `openapi: 3.0.3
info:
  title: Demo
  version: 1.0.0
paths: {}
`;

function sampleProject(overrides: Partial<Project> = {}): Project {
  return {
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
    ...overrides,
  };
}

describe('pickMostRecentlyUpdatedProject', () => {
  it('returns null for an empty list', () => {
    expect(pickMostRecentlyUpdatedProject([])).toBeNull();
  });

  it('picks the project with the latest updatedAt', () => {
    const older = sampleProject({ id: 'old', updatedAt: '2026-01-01T00:00:00.000Z' });
    const newer = sampleProject({ id: 'new', updatedAt: '2026-04-01T00:00:00.000Z' });
    expect(pickMostRecentlyUpdatedProject([older, newer])?.id).toBe('new');
  });
});

describe('ProjectClientStateService', () => {
  it('clears session, workspace store, lint badge, and resume pointer', () => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
    });

    const session = TestBed.inject(ProjectSpecSessionService);
    const store = TestBed.inject(ProjectWorkspaceStore);
    const lintBadge = TestBed.inject(ProjectLintBadgeService);
    const clientState = TestBed.inject(ProjectClientStateService);
    const project = sampleProject();

    hydrateSessionFromServer(session, 'p1', SAMPLE_YAML);
    rememberProjectWorkspaceBundle(
      'p1',
      project,
      SAMPLE_YAML,
      createEmptyProjectSpecSnapshots(),
      session,
      store,
    );
    lintBadge.setCount(4);
    clientState.rememberResume(project);

    expect(session.get('p1')).not.toBeNull();
    expect(store.get('p1')).not.toBeNull();
    expect(lintBadge.issueCount()).toBe(4);
    expect(clientState.resumeProject()?.id).toBe('p1');

    clientState.clear();

    expect(session.get('p1')).toBeNull();
    expect(store.get('p1')).toBeNull();
    expect(lintBadge.issueCount()).toBe(0);
    expect(clientState.resumeProject()).toBeNull();
  });

  it('clears resume only when the deleted project is the current one', () => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
    });

    const session = TestBed.inject(ProjectSpecSessionService);
    const store = TestBed.inject(ProjectWorkspaceStore);
    const clientState = TestBed.inject(ProjectClientStateService);
    const current = sampleProject({ id: 'keep' });
    const deleted = sampleProject({ id: 'gone' });

    hydrateSessionFromServer(session, 'gone', SAMPLE_YAML);
    rememberProjectWorkspaceBundle(
      'gone',
      deleted,
      SAMPLE_YAML,
      createEmptyProjectSpecSnapshots(),
      session,
      store,
    );
    clientState.rememberResume(current);

    clientState.clear('gone');

    expect(session.get('gone')).toBeNull();
    expect(store.get('gone')).toBeNull();
    expect(clientState.resumeProject()?.id).toBe('keep');
  });

  it('ignores a stale list response after the current project is deleted', () => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
    });

    const clientState = TestBed.inject(ProjectClientStateService);
    const delayed = new Subject<{ items: Project[] }>();
    clientState.refreshResumeFromList(delayed);
    clientState.clear('p1');

    delayed.next({ items: [sampleProject()] });
    delayed.complete();

    expect(clientState.resumeProject()).toBeNull();
  });

  it('syncs resume to the remaining most recently updated project', () => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
    });

    const clientState = TestBed.inject(ProjectClientStateService);
    clientState.rememberResume(sampleProject({ id: 'gone' }));
    clientState.syncResumeFromProjects([
      sampleProject({ id: 'older', updatedAt: '2026-01-01T00:00:00.000Z' }),
      sampleProject({ id: 'newer', updatedAt: '2026-05-01T00:00:00.000Z' }),
    ]);

    expect(clientState.resumeProject()?.id).toBe('newer');
  });

  it('clears resume when the remaining list is empty', () => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
    });

    const clientState = TestBed.inject(ProjectClientStateService);
    clientState.rememberResume(sampleProject());
    clientState.syncResumeFromProjects([]);

    expect(clientState.resumeProject()).toBeNull();
  });
});
