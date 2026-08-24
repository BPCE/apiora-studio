import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { AuthService } from '../../../../core/auth/services/auth.service';
import { ProjectsService } from '../../../projects/services/projects.service';
import { OasDiffPage } from './oas-diff.page';

type DiffPageApi = {
  olderYaml: { set(value: string): void; (): string };
  newerYaml: { set(value: string): void; (): string };
  result(): { ok: boolean; identical?: boolean; changes: Array<{ path: string }> } | null;
  compare(): void;
  clear(): void;
  openImport(target: 'older' | 'newer'): void;
  onImported(result: { yaml: string; fileName: string }): void;
  importOpen(): boolean;
};

describe('OasDiffPage', () => {
  let fixture: ComponentFixture<OasDiffPage>;
  let page: DiffPageApi;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [OasDiffPage],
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

    fixture = TestBed.createComponent(OasDiffPage);
    page = fixture.componentInstance as unknown as DiffPageApi;
    fixture.detectChanges();
  });

  it('compares two documents and then clears the workspace', () => {
    const older = 'openapi: 3.0.3\ninfo:\n  title: A\n  version: 1.0.0\npaths: {}\n';
    const newer = 'openapi: 3.0.3\ninfo:\n  title: A\n  version: 1.1.0\npaths: {}\n';

    page.olderYaml.set(older);
    page.newerYaml.set(newer);
    page.compare();

    const result = page.result();
    expect(result?.ok).toBe(true);
    if (result?.ok) {
      expect(result.identical).toBe(false);
      expect(result.changes.some((change) => change.path.includes('version'))).toBe(true);
    }

    page.clear();
    expect(page.olderYaml()).toBe('');
    expect(page.newerYaml()).toBe('');
    expect(page.result()).toBeNull();
  });

  it('loads an imported file into the selected editor', () => {
    page.openImport('newer');
    page.onImported({ yaml: 'openapi: 3.0.3\n', fileName: 'spec.yaml' });
    expect(page.newerYaml()).toBe('openapi: 3.0.3\n');
    expect(page.importOpen()).toBe(false);
  });
});
