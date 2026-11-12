import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ToastService } from '@apiora/angular-ui';
import { Subject, of } from 'rxjs';
import { vi } from 'vitest';

import type { ComponentFixture } from '@angular/core/testing';
import type { FormGroup } from '@angular/forms';
import type { RulesetVersion } from '@apiora/contracts';

import { RulesetsApiService } from '../../../../core/rulesets/rulesets-api.service';
import { RulesetsCatalogService } from '../../../../core/rulesets/rulesets-catalog.service';
import { AdminRulesetsPage } from './admin-rulesets.page';

import type {
  RulesetCandidateResult,
  RulesetMutationResult,
} from '../../../../core/rulesets/rulesets-catalog.service';
import type { Ruleset } from '../../../../core/rulesets/ruleset.types';

type AdminRulesetsTestApi = {
  drawerForm: FormGroup;
  drawerFeedback(): { text: string; ok: boolean } | null;
  drawerOpen(): boolean;
  savingDrawer(): boolean;
  syncingDrawer(): boolean;
  filteredRulesets(): Ruleset[];
  openCreateDrawer(): void;
  openDrawer(ruleset: Ruleset): void;
  closeDrawer(): void;
  setVisibility(visibility: 'public' | 'private'): void;
  submitDrawer(): void;
  syncDrawer(): void;
  activateVersion(version: RulesetVersion): void;
  versions(): RulesetVersion[];
};

const ruleset: Ruleset = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Private rules',
  slug: 'private-rules',
  description: '',
  source: 'uploaded',
  isPlatformDefault: false,
  git: {
    repoUrl: 'https://git.example.com/org/rules.git',
    ref: 'main',
    entryPath: '.spectral.yml',
    commitSha: 'abc123',
    syncedAt: '2026-09-07T10:00:00.000Z',
  },
  createdAt: '2026-09-07T10:00:00.000Z',
  updatedAt: '2026-09-07T10:00:00.000Z',
};

describe('AdminRulesetsPage Git import', () => {
  let fixture: ComponentFixture<AdminRulesetsPage>;
  let page: AdminRulesetsTestApi;
  let createResult: Subject<RulesetMutationResult>;
  let updateResult: Subject<RulesetMutationResult>;
  let syncResult: Subject<RulesetCandidateResult>;
  const rulesets = signal<Ruleset[]>([]);
  const promote = vi.fn(() => of({ promotionId: 'id' }));
  const reload = vi.fn(() => of([]));
  const create = vi.fn();
  const update = vi.fn();
  const sync = vi.fn();
  const toastShow = vi.fn();

  beforeEach(async () => {
    rulesets.set([]);
    createResult = new Subject<RulesetMutationResult>();
    updateResult = new Subject<RulesetMutationResult>();
    syncResult = new Subject<RulesetCandidateResult>();
    promote.mockClear();
    reload.mockClear();
    create.mockReset();
    update.mockReset();
    sync.mockReset();
    create.mockReturnValue(createResult);
    update.mockReturnValue(updateResult);
    sync.mockReturnValue(syncResult);
    toastShow.mockReset();

    await TestBed.configureTestingModule({
      imports: [AdminRulesetsPage],
      providers: [
        provideZonelessChangeDetection(),
        {
          provide: RulesetsCatalogService,
          useValue: {
            rulesets: rulesets.asReadonly(),
            isLoading: signal(false).asReadonly(),
            error: signal(null).asReadonly(),
            ensureLoaded: vi.fn(),
            reload,
            create,
            update,
            sync,
          },
        },
        { provide: RulesetsApiService, useValue: { versions: vi.fn(() => of([])), promote } },
        { provide: ToastService, useValue: { show: toastShow } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AdminRulesetsPage);
    page = fixture.componentInstance as unknown as AdminRulesetsTestApi;
    fixture.detectChanges();
    page.openCreateDrawer();
    page.drawerForm.patchValue({
      name: 'Private rules',
      repoUrl: 'https://git.example.com/org/rules.git',
    });
  });

  it('requires a token after switching to a private repository', () => {
    page.setVisibility('private');
    page.submitDrawer();

    expect(page.drawerForm.controls['gitToken'].hasError('required')).toBe(true);
    expect(create).not.toHaveBeenCalled();
  });

  it('stops saving and displays the import error', () => {
    page.submitDrawer();

    expect(page.savingDrawer()).toBe(true);
    createResult.next({ ok: false, message: 'Git clone failed.' });
    createResult.complete();

    expect(page.savingDrawer()).toBe(false);
    expect(page.drawerFeedback()).toEqual({
      text: 'Git clone failed.',
      ok: false,
    });
    expect(toastShow).toHaveBeenCalledWith('Git clone failed.', {
      variant: 'danger',
    });
  });

  it('submits the drawer form from the footer button', () => {
    fixture.detectChanges();
    const submitButton = fixture.nativeElement.querySelector(
      'button[form="ruleset-drawer-form"]',
    ) as HTMLButtonElement | null;

    expect(submitButton).not.toBeNull();
    submitButton?.click();
    expect(create).toHaveBeenCalled();
  });

  it('sends the private token for a successful create', () => {
    page.setVisibility('private');
    page.drawerForm.patchValue({ gitToken: ' read-token ' });
    page.submitDrawer();

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        visibility: 'private',
        gitToken: 'read-token',
      }),
    );
  });

  it('updates metadata without requesting a Git re-import', () => {
    rulesets.set([ruleset]);
    page.openDrawer(ruleset);
    page.drawerForm.patchValue({ name: 'Renamed rules' });
    page.submitDrawer();

    expect(update).toHaveBeenCalledWith(
      ruleset.id,
      expect.objectContaining({
        name: 'Renamed rules',
        reimportGit: false,
      }),
    );
  });

  it('re-imports when the Git source changes and forwards an optional token', () => {
    rulesets.set([ruleset]);
    page.openDrawer(ruleset);
    page.drawerForm.patchValue({
      repoUrl: 'https://git.example.com/org/new-rules.git',
      gitToken: ' read-token ',
    });
    page.submitDrawer();

    expect(update).toHaveBeenCalledWith(
      ruleset.id,
      expect.objectContaining({
        repoUrl: 'https://git.example.com/org/new-rules.git',
        reimportGit: true,
        gitToken: 'read-token',
      }),
    );
  });

  it('sends an optional private token on sync and locks competing actions', () => {
    rulesets.set([ruleset]);
    page.openDrawer(ruleset);
    page.drawerForm.patchValue({ gitToken: ' read-token ' });
    page.syncDrawer();

    expect(sync).toHaveBeenCalledWith(ruleset.id, 'read-token');
    expect(page.syncingDrawer()).toBe(true);

    page.submitDrawer();
    page.closeDrawer();
    expect(update).not.toHaveBeenCalled();
    expect(page.drawerOpen()).toBe(true);

    syncResult.next({
      ok: false,
      message: 'Unable to authenticate Git repository.',
    });
    syncResult.complete();
    expect(page.syncingDrawer()).toBe(false);
  });

  it('prepares a builtin candidate without activating it, then explicitly promotes it', () => {
    const builtin = { ...ruleset, source: 'builtin' as const };
    rulesets.set([builtin]);
    page.openDrawer(builtin);
    expect(page.drawerForm.disabled).toBe(true);
    fixture.detectChanges();
    const feedback = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(feedback).toContain('Built-in ruleset metadata cannot be edited or deleted.');
    expect(feedback).toContain('Versions can be prepared');
    page.syncDrawer();
    expect(sync).toHaveBeenCalledWith(builtin.id, undefined);
    const version = {
      id: ruleset.id,
      rulesetId: ruleset.id,
      bundleHash: 'a'.repeat(64),
      commitSha: null,
    };
    syncResult.next({ ok: true, candidate: version });
    syncResult.complete();
    expect(promote).not.toHaveBeenCalled();
    expect(page.versions()).toEqual([version]);
    page.activateVersion(version);
    expect(promote).toHaveBeenCalledWith(builtin.id, version.id);
    expect(reload).toHaveBeenCalled();
  });

  it('pins Business API -> Universal -> Main before customs regardless of syncedAt', () => {
    const stamp = (iso: string) => ({
      createdAt: iso,
      updatedAt: iso,
      git: {
        repoUrl: 'https://git.example.com/org/rules.git',
        ref: 'main',
        entryPath: '.spectral.yml',
        commitSha: 'abc123',
        syncedAt: iso,
      },
    });
    rulesets.set([
      {
        ...ruleset,
        id: 'main',
        name: 'Main',
        slug: 'bpce-main',
        source: 'builtin',
        ...stamp('2026-10-08T12:00:00.000Z'),
      },
      {
        ...ruleset,
        id: 'custom',
        name: 'adidas',
        slug: 'adidas',
        ...stamp('2026-10-08T13:00:00.000Z'),
      },
      {
        ...ruleset,
        id: 'universal',
        name: 'Universal',
        slug: 'bpce-universal',
        source: 'builtin',
        ...stamp('2026-10-08T11:00:00.000Z'),
      },
      {
        ...ruleset,
        id: 'business',
        name: 'Business API (default)',
        slug: 'bpce-business-api',
        source: 'builtin',
        isPlatformDefault: true,
        ...stamp('2026-10-08T10:00:00.000Z'),
      },
    ]);
    fixture.detectChanges();

    expect(page.filteredRulesets().map((item) => item.slug)).toEqual([
      'bpce-business-api',
      'bpce-universal',
      'bpce-main',
      'adidas',
    ]);
  });
});
