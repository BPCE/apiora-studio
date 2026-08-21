import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { AuthService } from '../../../../core/auth/services/auth.service';
import { ProjectsService } from '../../../projects/services/projects.service';
import { OasCheckPage } from './oas-check.page';

type CheckPageApi = {
  yaml: { set(value: string): void };
  result(): { ok: boolean; problems: Array<{ code: string }> } | null;
  rulesetControl: { setValue(value: string): void };
  check(): void;
  clear(): void;
};

describe('OasCheckPage', () => {
  let fixture: ComponentFixture<OasCheckPage>;
  let page: CheckPageApi;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [OasCheckPage],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { token: () => null, logout: vi.fn(), login: vi.fn() },
        },
        {
          provide: ProjectsService,
          useValue: { list: () => of({ items: [], page: 1, limit: 20, hasNext: false }) },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OasCheckPage);
    page = fixture.componentInstance as unknown as CheckPageApi;
    fixture.detectChanges();
  });

  it('runs the selected ruleset and can reset the panel', () => {
    page.yaml.set(`openapi: 3.0.3
info:
  title: Demo
  version: 1.0.0
paths:
  /clients:
    get:
      responses:
        '200':
          description: ok
`);
    page.rulesetControl.setValue('bpce-strict');
    page.check();

    expect(page.result()?.ok).toBe(false);
    expect(page.result()?.problems.some((problem) => problem.code === 'operation-operationId')).toBe(
      true,
    );

    page.clear();
    expect(page.result()).toBeNull();
  });

  it('re-runs when the ruleset changes after a spec is loaded', () => {
    page.yaml.set(`openapi: 3.0.3
info:
  title: Demo
  version: 1.0.0
paths:
  /clients:
    get:
      responses:
        '200':
          description: ok
`);
    page.check();
    expect(page.result()?.problems.some((problem) => problem.code === 'operation-tags')).toBe(true);

    page.rulesetControl.setValue('lightweight');
    fixture.detectChanges();

    expect(page.result()?.problems.some((problem) => problem.code === 'operation-tags')).toBe(
      false,
    );
  });
});
