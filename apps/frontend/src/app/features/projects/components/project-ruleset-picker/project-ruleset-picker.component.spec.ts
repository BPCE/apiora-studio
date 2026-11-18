import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { ToastService } from '@apiora/angular-ui';
import type { Ruleset } from '@apiora/contracts';
import { RulesetsApiService } from '../../../../core/rulesets/rulesets-api.service';
import { ProjectsService } from '../../services/projects.service';
import { ProjectRulesetPickerComponent } from './project-ruleset-picker.component';

const pending: Ruleset = {
  id: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
  name: 'Main',
  slug: 'bpce-main',
  description: '',
  source: 'builtin',
  isPlatformDefault: false,
  git: null,
  createdAt: '2026-11-10T00:00:00Z',
  updatedAt: '2026-11-10T00:00:00Z',
  activeVersionId: null,
};

describe('Project ruleset readiness', () => {
  it('disables unready versions and only persists a ready selection', () => {
    const ready = {
      ...pending,
      id: '550e8400-e29b-41d4-a716-446655440000',
      name: 'Ready',
      slug: 'ready',
      activeVersionId: pending.id,
    };
    const update = vi.fn(() => of({ activeRulesetId: ready.id }));
    TestBed.configureTestingModule({
      imports: [ProjectRulesetPickerComponent],
      providers: [
        {
          provide: RulesetsApiService,
          useValue: { listWorkspace: () => of({ items: [pending, ready] }) },
        },
        { provide: ProjectsService, useValue: { update } },
        { provide: ToastService, useValue: { show: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(ProjectRulesetPickerComponent);
    fixture.componentRef.setInput('projectId', 'project');
    fixture.detectChanges();
    const page = fixture.componentInstance as unknown as {
      selectRuleset(ruleset: Ruleset): void;
      toggleMenu(): void;
    };
    page.toggleMenu();
    fixture.detectChanges();
    const options = fixture.nativeElement.querySelectorAll(
      '[role="option"]',
    ) as NodeListOf<HTMLButtonElement>;
    expect(options[0].disabled).toBe(true);
    page.selectRuleset(pending);
    expect(update).not.toHaveBeenCalled();
    page.selectRuleset(ready);
    expect(update).toHaveBeenCalledWith('project', { activeRulesetId: ready.id });
  });
});
