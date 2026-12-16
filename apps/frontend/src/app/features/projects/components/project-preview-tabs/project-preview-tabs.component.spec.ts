import { randomUUID } from 'node:crypto';

import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ProjectLintResponse } from '@apiora/contracts';
import { expect, it, vi } from 'vitest';

import { ProjectLintBadgeService } from '../../services/project-lint-badge.service';
import { ProjectsService } from '../../services/projects.service';
import { ProjectPreviewTabsComponent } from './project-preview-tabs.component';

const PROJECT_ID = randomUUID();
const PUBLICATION_ID = randomUUID();
const JOB_ID = randomUUID();
it('shows pending, current, failed and obsolete metadata without starting network activity', async () => {
  const getLint = vi.fn();
  await TestBed.configureTestingModule({
    imports: [ProjectPreviewTabsComponent],
    providers: [
      provideZonelessChangeDetection(),
      { provide: ProjectsService, useValue: { getLint } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(ProjectPreviewTabsComponent);
  fixture.componentRef.setInput('projectId', PROJECT_ID);
  const badge = TestBed.inject(ProjectLintBadgeService);
  badge.invalidate(PROJECT_ID);
  const epoch = badge.getGeneration();
  const base: ProjectLintResponse = {
    status: 'queued',
    lintedAt: '2026-12-09T12:00:00.000Z',
    stale: true,
    publicationId: PUBLICATION_ID,
    requestedJobId: JOB_ID,
    requestedGeneration: '3',
    total: 99,
    hasErrors: false,
    summary: { error: 0, warn: 99, info: 0, hint: 0 },
    rulesetId: null,
  };
  const render = (response: ProjectLintResponse) => {
    badge.acceptResponse(PROJECT_ID, response, epoch);
    fixture.detectChanges();
  };
  render(base);
  expect(fixture.nativeElement.querySelector('apiora-spinner')).not.toBeNull();
  expect(fixture.nativeElement.textContent).not.toContain('99');
  render({ ...base, status: 'running' });
  expect(
    fixture.nativeElement.querySelector('apiora-spinner').getAttribute('aria-label'),
  ).toContain('progress');
  render({ ...base, status: 'succeeded', quality: 'complete', stale: false, total: 7 });
  expect(fixture.nativeElement.querySelector('apiora-spinner')).toBeNull();
  expect(fixture.nativeElement.textContent).toContain('(7)');
  render({ ...base, status: 'failed', quality: 'failed' });
  expect(fixture.nativeElement.querySelector('apiora-spinner')).toBeNull();
  expect(fixture.nativeElement.querySelector('[role="img"]').getAttribute('aria-label')).toContain(
    'failed',
  );
  render({ ...base, status: 'succeeded', stale: true });
  expect(fixture.nativeElement.textContent).not.toContain('99');
  const changed = vi.fn();
  fixture.componentInstance.activeChange.subscribe(changed);
  fixture.nativeElement.querySelectorAll('button')[1].click();
  expect(changed).toHaveBeenCalledWith('guidelines');
  expect(getLint).not.toHaveBeenCalled();
});
