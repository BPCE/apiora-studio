import { randomUUID } from 'node:crypto';

import { signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ToastService } from '@apiora/angular-ui';
import type {
  ProjectLintResponse,
  ProjectLintDiagnosticResponse,
  ProjectLintDiagnosticsResponse,
  Ruleset,
} from '@apiora/contracts';
import { of, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ProjectSpecSessionService } from '../../services/project-spec-session.service';
import { RulesetsApiService } from '../../../../core/rulesets/rulesets-api.service';
import { ProjectLintBadgeService } from '../../services/project-lint-badge.service';
import { ProjectLintNavigationService } from '../../services/project-lint-navigation.service';
import { ProjectsService } from '../../services/projects.service';
import { ProjectRulesetPickerComponent } from '../project-ruleset-picker/project-ruleset-picker.component';
import { ProjectLinterPanelComponent } from './project-linter-panel.component';

const BUSINESS_RULESET_ID = randomUUID();
const BUSINESS_VERSION_ID = randomUUID();
const UNIVERSAL_RULESET_ID = randomUUID();
const PUBLISHED_LINT_JOB_ID = randomUUID();

const business: Ruleset = {
  id: BUSINESS_RULESET_ID,
  name: 'Business API',
  slug: 'bpce-business-api',
  description: '',
  source: 'builtin',
  isPlatformDefault: true,
  git: null,
  createdAt: '2026-11-12T00:00:00Z',
  updatedAt: '2026-11-12T00:00:00Z',
  activeVersionId: BUSINESS_VERSION_ID,
};
const universal: Ruleset = {
  ...business,
  id: UNIVERSAL_RULESET_ID,
  name: 'Universal',
  slug: 'bpce-universal',
  isPlatformDefault: false,
};
const diagnostic = {
  code: 'test',
  path: '#/info',
  severity: 'error' as const,
  message: 'Previous diagnostic',
};
const complete: ProjectLintResponse = {
  status: 'succeeded',
  quality: 'complete',
  stale: false,
  lintedAt: '2026-11-12T00:00:00Z',
  hasErrors: true,
  summary: { error: 1, warn: 0, info: 0, hint: 0 },
  publicationId: PUBLISHED_LINT_JOB_ID,
  requestedJobId: null,
  requestedGeneration: '1',
  total: 1,
  rulesetId: business.id,
};

function setup(options: { refreshToken?: number } = {}) {
  const requests: Subject<ProjectLintResponse>[] = [];
  const getLint = vi.fn<ProjectsService['getLint']>(() => {
    const response = new Subject<ProjectLintResponse>();
    requests.push(response);
    return response;
  });
  const getLintDiagnostics = vi.fn<ProjectsService['getLintDiagnostics']>(() =>
    of({
      publicationId: complete.publicationId!,
      items: [{ ...diagnostic, ordinal: 1 }],
      nextCursor: null,
    }),
  );
  const update = vi.fn(() => new Subject<{ activeRulesetId: string | null }>());
  TestBed.configureTestingModule({
    imports: [ProjectLinterPanelComponent],
    providers: [
      ProjectLintBadgeService,
      { provide: ProjectsService, useValue: { getLint, getLintDiagnostics, update } },
      {
        provide: RulesetsApiService,
        useValue: { listWorkspace: () => of({ items: [business, universal] }) },
      },
      { provide: ToastService, useValue: { show: vi.fn() } },
      { provide: ProjectLintNavigationService, useValue: { highlightedDiagnostic: signal(null) } },
    ],
  });
  const fixture = TestBed.createComponent(ProjectLinterPanelComponent);
  fixture.componentRef.setInput('projectId', 'isolated-project');
  if (options.refreshToken != null) {
    fixture.componentRef.setInput('refreshToken', options.refreshToken);
  }
  fixture.detectChanges();
  fixture.componentInstance.activeRulesetIdChange.subscribe((id) => {
    fixture.componentRef.setInput('activeRulesetId', id);
    fixture.componentRef.setInput('refreshToken', fixture.componentInstance.refreshToken() + 1);
  });
  const badge = TestBed.inject(ProjectLintBadgeService);
  const element: HTMLElement = fixture.nativeElement;
  const picker = fixture.debugElement.query(By.directive(ProjectRulesetPickerComponent))
    .componentInstance as { selectRuleset(ruleset: Ruleset): void };
  const respond = (
    index: number,
    response: ProjectLintResponse & { diagnostics?: ProjectLintDiagnosticResponse[] },
  ) => {
    const { diagnostics, ...metadata } = response;
    if (diagnostics) {
      getLintDiagnostics.mockReturnValue(
        of({
          publicationId: metadata.publicationId!,
          items: diagnostics.map((diagnostic, index) => ({ ...diagnostic, ordinal: index + 1 })),
          nextCursor: null,
        }),
      );
      metadata.total = diagnostics.length;
    }
    requests[index].next(metadata);
    requests[index].complete();
    fixture.detectChanges();
  };
  const hidden = () => {
    expect(element.querySelector('apiora-problem-item')).toBeNull();
    expect(element.querySelector('.project-linter-panel__filters')).toBeNull();
    expect(badge.issueCount()).toBe(0);
    expect(element.querySelector('app-project-ruleset-picker')).not.toBeNull();
  };
  return {
    fixture,
    getLint,
    getLintDiagnostics,
    requests,
    update,
    element,
    picker,
    badge,
    respond,
    hidden,
  };
}

describe('ProjectLinterPanelComponent current results', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  it('does not attach a delayed publication to a more recent acknowledgement', () => {
    const s = setup();
    const session = TestBed.inject(ProjectSpecSessionService);
    const activation = vi.fn();
    s.fixture.componentInstance.diagnosticActivate.subscribe(activation);
    session.acknowledgeYaml(s.fixture.componentInstance.projectId(), 'info: { title: Later }');
    s.respond(0, complete);
    s.element.querySelector<HTMLButtonElement>('apiora-problem-item button')?.click();
    expect(activation).toHaveBeenCalledWith({
      diagnostic: expect.objectContaining(diagnostic),
      publishedSource: undefined,
    });
  });

  it('binds a remounted panel only to its own project and published revision', () => {
    const s = setup();
    const session = TestBed.inject(ProjectSpecSessionService);
    const id = s.fixture.componentInstance.projectId();
    const other = randomUUID();
    const original = 'info: { title: Original }';
    const newer = 'info: { title: Newer }';
    session.rememberServerSpec(id, { format: 'yaml', specRevision: '1', content: original });
    session.rememberServerSpec(other, { format: 'yaml', specRevision: '1', content: newer });
    session.acknowledgeYaml(id, newer);
    s.respond(0, { ...complete, specRevision: '1' });
    s.fixture.destroy();
    const panel = TestBed.createComponent(ProjectLinterPanelComponent);
    const activated = vi.fn();
    panel.componentInstance.diagnosticActivate.subscribe(activated);
    const click = () => {
      panel.detectChanges();
      panel.debugElement.query(By.css('apiora-problem-item button')).nativeElement.click();
    };
    panel.componentRef.setInput('projectId', id);
    panel.detectChanges();
    s.requests[1].next({ ...complete, specRevision: '1' });
    click();
    expect(activated.mock.lastCall?.[0].publishedSource).toBe(original);
    session.rememberServerSpec(id, { format: 'yaml', specRevision: '2', content: newer });
    click();
    expect(activated.mock.lastCall?.[0].publishedSource).toBeUndefined();
    panel.componentRef.setInput('projectId', other);
    panel.detectChanges();
    s.requests[1].next({ ...complete, specRevision: '2' });
    expect(panel.debugElement.query(By.css('apiora-problem-item'))).toBeNull();
    s.requests[2].next({ ...complete, specRevision: '1' });
    click();
    expect(activated.mock.lastCall?.[0].publishedSource).toBe(newer);
  });

  it('hides historical diagnostics and counts throughout queued → running → succeeded', async () => {
    const s = setup();
    s.respond(0, { ...complete, status: 'queued', stale: true });
    s.hidden();
    expect(s.element.textContent).toContain('Analysis queued · 0 s');
    expect(s.element.querySelector('[aria-busy="true"]')).not.toBeNull();
    await vi.advanceTimersByTimeAsync(0);
    s.respond(1, { ...complete, status: 'running', stale: true });
    s.hidden();
    expect(s.element.textContent).toContain('Analysis in progress · 0 s');
    await vi.advanceTimersByTimeAsync(3_000);
    s.fixture.detectChanges();
    expect(s.element.textContent).toContain('Analysis in progress · 3 s');
    await vi.advanceTimersByTimeAsync(150);
    s.respond(2, { ...complete, diagnostics: [{ ...diagnostic, message: 'Current diagnostic' }] });
    expect(s.element.textContent).toContain('Current diagnostic');
    expect(s.element.textContent).not.toContain('Previous diagnostic');
    expect(s.element.querySelector('[aria-busy="true"]')).toBeNull();
    expect(s.badge.issueCount()).toBe(1);
  });

  for (const status of ['failed', 'degraded', 'superseded'] as const) {
    it(`stops polling and never restores historical diagnostics after ${status}`, async () => {
      const s = setup();
      s.respond(0, { ...complete, status: 'running' });
      await vi.advanceTimersByTimeAsync(0);
      s.respond(1, { ...complete, status });
      s.hidden();
      expect(s.element.querySelector('[aria-busy="true"]')).toBeNull();
      expect(s.element.querySelector('.project-linter-panel__empty')?.textContent?.trim()).not.toBe(
        '',
      );
      await vi.advanceTimersByTimeAsync(5000);
      expect(s.requests).toHaveLength(2);
    });
  }

  it('clears Business results before Universal is persisted and ignores late responses across rapid switches', async () => {
    const s = setup();
    s.respond(0, complete);
    expect(s.badge.issueCount()).toBe(1);
    s.fixture.componentRef.setInput('refreshToken', 1);
    s.fixture.detectChanges();
    s.hidden();
    await vi.advanceTimersByTimeAsync(0);
    // This request belongs to Business and must not restore it after selecting Universal.
    s.picker.selectRuleset(universal);
    s.fixture.detectChanges();
    s.hidden();
    s.respond(1, complete);
    s.hidden();
    s.update.mock.results[0].value.next({ activeRulesetId: universal.id });
    s.fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
    s.picker.selectRuleset(business);
    s.fixture.detectChanges();
    s.respond(2, { ...complete, rulesetId: universal.id });
    s.hidden();
    s.update.mock.results[1].value.next({ activeRulesetId: null });
    s.fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
    s.respond(3, complete);
    expect(s.badge.issueCount()).toBe(1);
    expect(s.element.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it('ignores a late initial fetch after changing ruleset', () => {
    const s = setup();
    s.picker.selectRuleset(universal);
    s.respond(0, complete);
    s.hidden();
    expect(s.element.querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  it('ends the pending state when selection or polling fails', async () => {
    const s = setup();
    s.respond(0, complete);
    s.picker.selectRuleset(universal);
    s.update.mock.results[0].value.error(new Error('selection failed'));
    s.fixture.detectChanges();
    s.hidden();
    expect(s.element.textContent).toContain('Analysis failed');
    expect(s.element.querySelector('[aria-busy="true"]')).toBeNull();
    s.fixture.componentRef.setInput('refreshToken', 1);
    s.fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
    s.requests[1].error(new Error('poll failed'));
    s.fixture.detectChanges();
    s.hidden();
    expect(s.element.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it('shows the usual empty state only for a current successful result', () => {
    const s = setup();
    s.respond(0, { ...complete, diagnostics: [] });
    expect(s.element.textContent).toContain('No Spectral issues found.');
    expect(s.element.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it('shows measured duration and relative completion time after a polled run', async () => {
    vi.setSystemTime(new Date('2026-11-13T10:05:00.000Z'));
    const s = setup();
    s.respond(0, { ...complete, status: 'queued', stale: true });
    await vi.advanceTimersByTimeAsync(0);
    s.respond(1, { ...complete, status: 'running', stale: true });
    await vi.advanceTimersByTimeAsync(150);
    s.respond(2, {
      ...complete,
      lintedAt: '2026-11-13T10:05:00.150Z',
      diagnostics: [{ ...diagnostic, message: 'Current diagnostic' }],
    });
    const meta = s.element.querySelector('.project-linter-panel__meta');
    expect(meta?.textContent?.trim()).toBe('Linted just now · took 0.2s');
    expect(meta?.getAttribute('title')).toContain('runtime 0.2s');
  });

  it('shows only relative time for an already published result', () => {
    vi.setSystemTime(new Date('2026-11-13T10:05:00.000Z'));
    const s = setup();
    s.respond(0, {
      ...complete,
      lintedAt: '2026-11-13T10:04:00.000Z',
      diagnostics: [],
    });
    const meta = s.element.querySelector('.project-linter-panel__meta');
    expect(meta?.textContent?.trim()).toBe('Linted 1 minute ago');
    expect(meta?.getAttribute('title')).not.toContain('runtime');
  });

  it('does not invent a save wait when remounted with a leftover refresh token', () => {
    vi.setSystemTime(new Date('2026-11-13T10:05:00.000Z'));
    const s = setup({ refreshToken: 3 });
    s.respond(0, {
      ...complete,
      lintedAt: '2026-11-13T10:04:00.000Z',
      diagnostics: [],
    });
    const meta = s.element.querySelector('.project-linter-panel__meta');
    expect(meta?.textContent?.trim()).toBe('Linted 1 minute ago');
    expect(meta?.textContent).not.toContain('took');
    expect(s.requests).toHaveLength(1);
  });

  it('keeps the measured runtime when the panel remounts for the same lintedAt', async () => {
    vi.setSystemTime(new Date('2026-11-13T10:05:00.000Z'));
    const s = setup();
    s.respond(0, { ...complete, status: 'queued', stale: true });
    await vi.advanceTimersByTimeAsync(0);
    s.respond(1, { ...complete, status: 'running', stale: true });
    await vi.advanceTimersByTimeAsync(150);
    s.respond(2, {
      ...complete,
      lintedAt: '2026-11-13T10:05:00.150Z',
      diagnostics: [{ ...diagnostic, message: 'Current diagnostic' }],
    });
    expect(s.element.querySelector('.project-linter-panel__meta')?.textContent?.trim()).toBe(
      'Linted just now · took 0.2s',
    );

    s.fixture.destroy();
    const remount = TestBed.createComponent(ProjectLinterPanelComponent);
    remount.componentRef.setInput('projectId', 'isolated-project');
    remount.detectChanges();
    expect(s.requests).toHaveLength(4);
    s.requests[3].next({
      ...complete,
      lintedAt: '2026-11-13T10:05:00.150Z',
    });
    s.requests[3].complete();
    remount.detectChanges();
    expect(
      (remount.nativeElement as HTMLElement)
        .querySelector('.project-linter-panel__meta')
        ?.textContent?.trim(),
    ).toBe('Linted just now · took 0.2s');
  });

  it('does not display a successful but stale publication', () => {
    const s = setup();
    s.respond(0, { ...complete, stale: true });
    s.hidden();
    expect(s.element.textContent).toContain('outdated');
    expect(s.element.querySelector('[aria-busy="true"]')).toBeNull();
  });
  it('stops the spinner when the existing polling schedule times out', async () => {
    const s = setup();
    const pending: ProjectLintResponse = { ...complete, status: 'running', stale: true };
    s.getLint.mockReturnValue(of(pending));
    s.respond(0, pending);
    await vi.advanceTimersByTimeAsync(190000);
    s.fixture.detectChanges();
    s.hidden();
    expect(s.element.querySelector('[aria-busy="true"]')).toBeNull();
    expect(s.element.textContent).toContain('Refresh');
  });
  it('loads bounded pages, keeps global counts and preserves duplicate occurrences', () => {
    const s = setup();
    const first = new Subject<ProjectLintDiagnosticsResponse>();
    const second = new Subject<ProjectLintDiagnosticsResponse>();
    s.getLintDiagnostics.mockReturnValueOnce(first).mockReturnValueOnce(second);
    s.respond(0, { ...complete, total: 40, summary: { error: 40, warn: 0, info: 0, hint: 0 } });
    expect(s.getLintDiagnostics).toHaveBeenCalledTimes(1);
    expect(s.getLintDiagnostics.mock.calls[0][1]).toMatchObject({
      limit: 20,
      publicationId: complete.publicationId,
    });
    first.next({
      publicationId: complete.publicationId!,
      items: Array.from({ length: 20 }, (_, index) => ({ ...diagnostic, ordinal: index + 1 })),
      nextCursor: 'next',
    });
    first.complete();
    s.fixture.detectChanges();
    expect(s.element.querySelectorAll('apiora-problem-item')).toHaveLength(20);
    expect(s.badge.issueCount()).toBe(40);
    const panel = s.fixture.componentInstance as unknown as { loadMoreDiagnostics(): void };
    panel.loadMoreDiagnostics();
    panel.loadMoreDiagnostics();
    expect(s.getLintDiagnostics).toHaveBeenCalledTimes(2);
    expect(s.getLintDiagnostics.mock.calls[1][1].cursor).toBe('next');
    second.next({
      publicationId: complete.publicationId!,
      items: [{ ...diagnostic, ordinal: 21 }],
      nextCursor: null,
    });
    s.fixture.detectChanges();
    expect(s.element.querySelectorAll('apiora-problem-item')).toHaveLength(21);
    expect(s.badge.issueCount()).toBe(40);
  });

  it('discards old pages when the severity filter changes', () => {
    const s = setup();
    const old = new Subject<ProjectLintDiagnosticsResponse>();
    const current = new Subject<ProjectLintDiagnosticsResponse>();
    s.getLintDiagnostics.mockReturnValueOnce(old).mockReturnValueOnce(current);
    s.respond(0, complete);
    const panel = s.fixture.componentInstance as unknown as {
      toggleSeverityFilter(value: 'warn'): void;
    };
    panel.toggleSeverityFilter('warn');
    old.next({
      publicationId: complete.publicationId!,
      items: [{ ...diagnostic, ordinal: 1 }],
      nextCursor: null,
    });
    expect(s.getLintDiagnostics.mock.calls[1][1]).toMatchObject({ severity: 'warn' });
    current.next({ publicationId: complete.publicationId!, items: [], nextCursor: null });
    s.fixture.detectChanges();
    expect(s.element.querySelectorAll('apiora-problem-item')).toHaveLength(0);
    expect(s.element.textContent).not.toContain('Previous diagnostic');
    expect(s.badge.issueCount()).toBe(1);
  });

  it('reloads metadata after publication conflict without mixing pages', () => {
    const s = setup();
    const page = new Subject<ProjectLintDiagnosticsResponse>();
    s.getLintDiagnostics.mockReturnValueOnce(page);
    s.respond(0, complete);
    page.error(new HttpErrorResponse({ status: 409, error: { code: 'LINT_PUBLICATION_CHANGED' } }));
    s.fixture.detectChanges();
    s.hidden();
    expect(s.requests).toHaveLength(2);
    s.respond(1, { ...complete, status: 'queued', publicationId: null, stale: true, total: 0 });
    expect(s.element.querySelector('[aria-busy="true"]')).not.toBeNull();
  });
  it('does not automatically retry a failed next page', () => {
    const s = setup();
    const first = new Subject<ProjectLintDiagnosticsResponse>();
    const second = new Subject<ProjectLintDiagnosticsResponse>();
    s.getLintDiagnostics.mockReturnValueOnce(first).mockReturnValueOnce(second);
    s.respond(0, complete);
    first.next({
      publicationId: complete.publicationId!,
      items: [{ ...diagnostic, ordinal: 1 }],
      nextCursor: 'next',
    });
    first.complete();
    const panel = s.fixture.componentInstance as unknown as { loadMoreDiagnostics(): void };
    panel.loadMoreDiagnostics();
    second.error(new HttpErrorResponse({ status: 503 }));
    s.fixture.detectChanges();
    panel.loadMoreDiagnostics();
    expect(s.getLintDiagnostics).toHaveBeenCalledTimes(2);
    expect(s.element.querySelector('[role="alert"]')?.textContent).toContain(
      'Could not load diagnostics',
    );
  });
});
