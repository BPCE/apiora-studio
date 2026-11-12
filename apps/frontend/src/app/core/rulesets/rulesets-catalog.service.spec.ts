import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';

import type { RulesetDetail } from './ruleset.types';
import { RulesetsCatalogService, type RulesetFormInput } from './rulesets-catalog.service';
import { RulesetsApiService } from './rulesets-api.service';

const rulesetDetail: RulesetDetail = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'API rules',
  slug: 'api-rules',
  description: '',
  source: 'uploaded',
  isPlatformDefault: false,
  git: {
    repoUrl: 'https://git.example.com/org/rules.git',
    ref: 'main',
    entryPath: '.spectral.yaml',
    commitSha: 'abc123',
    syncedAt: '2026-09-07T10:00:00.000Z',
  },
  content: 'extends:\n  - spectral:oas\n',
  createdAt: '2026-09-07T10:00:00.000Z',
  updatedAt: '2026-09-07T10:00:00.000Z',
};

const publicInput = (overrides: Partial<RulesetFormInput> = {}): RulesetFormInput => ({
  name: ' API rules ',
  description: '',
  repoUrl: ' https://git.example.com/org/rules.git ',
  ref: ' main ',
  entryPath: '',
  visibility: 'public',
  ...overrides,
});

describe('RulesetsCatalogService Git credentials', () => {
  let service: RulesetsCatalogService;
  const create = vi.fn();
  const update = vi.fn();
  const sync = vi.fn();

  beforeEach(() => {
    create.mockReset();
    update.mockReset();
    sync.mockReset();
    create.mockReturnValue(of(rulesetDetail));
    update.mockReturnValue(of(rulesetDetail));
    sync.mockReturnValue(
      of({
        id: rulesetDetail.id,
        rulesetId: rulesetDetail.id,
        bundleHash: 'a'.repeat(64),
        commitSha: null,
      }),
    );

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        {
          provide: RulesetsApiService,
          useValue: {
            create,
            update,
            sync,
          },
        },
      ],
    });

    service = TestBed.inject(RulesetsCatalogService);
  });

  it('never sends a token for a public repository', () => {
    service
      .create(publicInput({ gitToken: ' stale-token ' }))
      .subscribe((result) => expect(result.ok).toBe(true));

    expect(create).toHaveBeenCalledWith({
      name: 'API rules',
      description: undefined,
      repoUrl: 'https://git.example.com/org/rules.git',
      ref: 'main',
    });
  });

  it('requires and trims the token for a private repository', () => {
    service
      .create(publicInput({ visibility: 'private', gitToken: ' read-token ' }))
      .subscribe((result) => expect(result.ok).toBe(true));

    expect(create).toHaveBeenCalledWith({
      name: 'API rules',
      description: undefined,
      repoUrl: 'https://git.example.com/org/rules.git',
      ref: 'main',
      gitToken: 'read-token',
    });
  });

  it('does not call the API when a private repository has no token', () => {
    service.create(publicInput({ visibility: 'private', gitToken: '   ' })).subscribe((result) =>
      expect(result).toEqual({
        ok: false,
        message: 'Git token is required for private repositories.',
      }),
    );

    expect(create).not.toHaveBeenCalled();
  });

  it('sends only metadata when Git source did not change', () => {
    service
      .update('ruleset-id', publicInput({ gitToken: ' stale-token ' }))
      .subscribe((result) => expect(result.ok).toBe(true));

    expect(update).toHaveBeenCalledWith('ruleset-id', {
      name: 'API rules',
      description: '',
    });
  });

  it('includes Git fields and an ephemeral token for an explicit re-import', () => {
    service
      .update(
        'ruleset-id',
        publicInput({
          reimportGit: true,
          gitToken: ' read-token ',
          entryPath: ' ruleset.yml ',
        }),
      )
      .subscribe((result) => expect(result.ok).toBe(true));

    expect(update).toHaveBeenCalledWith('ruleset-id', {
      name: 'API rules',
      description: '',
      repoUrl: 'https://git.example.com/org/rules.git',
      ref: 'main',
      entryPath: 'ruleset.yml',
      gitToken: 'read-token',
    });
  });

  it('sends null to restore entry-path auto-detection', () => {
    service
      .update(
        'ruleset-id',
        publicInput({
          reimportGit: true,
          entryPath: '   ',
        }),
      )
      .subscribe();

    expect(update).toHaveBeenCalledWith('ruleset-id', expect.objectContaining({ entryPath: null }));
  });

  it('only sends a sync token when one is supplied', () => {
    service.sync('ruleset-id').subscribe();
    service.sync('ruleset-id', 'read-token').subscribe();

    expect(sync).toHaveBeenNthCalledWith(1, 'ruleset-id', {});
    expect(sync).toHaveBeenNthCalledWith(2, 'ruleset-id', {
      gitToken: 'read-token',
    });
  });

  it('uses a sync-specific fallback error', () => {
    sync.mockReturnValueOnce(throwError(() => new Error('unexpected transport failure')));

    service.sync('ruleset-id').subscribe((result) => {
      expect(result).toEqual({
        ok: false,
        message: 'Unable to sync ruleset.',
      });
    });
  });

  it('returns a candidate without rewriting active catalogue metadata', () => {
    service
      .sync(rulesetDetail.id)
      .subscribe((result) =>
        expect(result).toMatchObject({ ok: true, candidate: { bundleHash: 'a'.repeat(64) } }),
      );
    expect(service.rulesets()).toEqual([]);
  });
});
