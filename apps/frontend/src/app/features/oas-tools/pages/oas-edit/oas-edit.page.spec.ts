import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ToastService } from '@apiora/angular-ui';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { AuthService } from '../../../../core/auth/services/auth.service';
import { ProjectsService } from '../../../projects/services/projects.service';
import { OasEditPage } from './oas-edit.page';

type EditPageApi = {
  yaml(): string;
  preview(): { parseError: string | null; spec: { info: Record<string, unknown> } };
  onYamlChange(text: string): void;
  exportYaml(): void;
};

describe('OasEditPage', () => {
  let fixture: ComponentFixture<OasEditPage>;
  let page: EditPageApi;
  const toastShow = vi.fn();

  beforeEach(async () => {
    localStorage.clear();
    toastShow.mockReset();

    await TestBed.configureTestingModule({
      imports: [OasEditPage],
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
        { provide: ToastService, useValue: { show: toastShow } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OasEditPage);
    page = fixture.componentInstance as unknown as EditPageApi;
    fixture.detectChanges();
  });

  it('builds a live preview from the editor YAML', () => {
    page.onYamlChange('openapi: 3.0.3\ninfo:\n  title: Sandbox API\n  version: 1.0.0\npaths: {}\n');
    expect(page.preview().parseError).toBeNull();
    expect(page.preview().spec.info['title']).toBe('Sandbox API');
    expect(localStorage.getItem('Apiora-oas-edit-draft-v1')).toContain('Sandbox API');
  });

  it('downloads the named contract with its original content', async () => {
    const content =
      'openapi: 3.0.3\ninfo:\n  title: swiftGpiTracker\n  version: 1.2.0\npaths: {}\n';
    const createUrl = vi.fn((_blob: Blob) => 'blob:contract-export');
    vi.stubGlobal('URL', { createObjectURL: createUrl, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      expect(this.download).toBe('swift-gpi-tracker-v1-oas3.yaml');
      expect(this.href).toBe('blob:contract-export');
    });
    try {
      page.onYamlChange(content);
      page.exportYaml();
      expect(click).toHaveBeenCalledOnce();
      const blob = createUrl.mock.calls[0]?.[0];
      const downloaded = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        if (blob) reader.readAsText(blob);
      });
      expect(downloaded).toBe(content);
    } finally {
      click.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it.each([19_999, 20_000, 20_001])(
    'keeps pasted text at %i lines and resumes preview after reduction',
    (lines) => {
      const base = 'openapi: 3.1.0\ninfo: { title: Recovery, version: "1" }\npaths: {}\n';
      for (const units of [499_999, 500_000, 500_001]) {
        const content = (base + '# comment\n'.repeat(lines - 4) + '#').padEnd(units, 'x');
        page.onYamlChange(content);
        expect(page.yaml()).toBe(content);
        expect(!!page.preview().parseError).toBe(lines > 20_000 || units > 500_000);
      }
      page.onYamlChange(base);
      expect(page.preview().parseError).toBeNull();
    },
  );

  it('refuses to export invalid YAML', () => {
    page.onYamlChange('openapi: [unclosed');
    page.exportYaml();
    expect(toastShow).toHaveBeenCalled();
  });
});
