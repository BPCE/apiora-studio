import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormGroup } from '@angular/forms';
import { Subject } from 'rxjs';
import { vi } from 'vitest';

import { ToastService } from '@apiora/angular-ui';
import {
  RulesetsCatalogService,
  type RulesetMutationResult,
} from '../../../../core/rulesets/rulesets-catalog.service';
import { AdminRulesetsPage } from './admin-rulesets.page';

type AdminRulesetsTestApi = {
  drawerForm: FormGroup;
  drawerFeedback(): { text: string; ok: boolean } | null;
  savingDrawer(): boolean;
  openCreateDrawer(): void;
  setVisibility(visibility: 'public' | 'private'): void;
  submitDrawer(): void;
};

describe('AdminRulesetsPage Git import', () => {
  let fixture: ComponentFixture<AdminRulesetsPage>;
  let page: AdminRulesetsTestApi;
  let createResult: Subject<RulesetMutationResult>;
  const rulesets = signal([]);
  const create = vi.fn();
  const toastShow = vi.fn();

  beforeEach(async () => {
    createResult = new Subject<RulesetMutationResult>();
    create.mockReset();
    create.mockReturnValue(createResult);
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
            create,
          },
        },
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
});
