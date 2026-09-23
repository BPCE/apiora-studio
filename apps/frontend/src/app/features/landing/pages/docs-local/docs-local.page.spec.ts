import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ToastService } from '@apiora/angular-ui';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { API_BASE_URL } from '../../../../core/config/api-url';
import { LocalDocsGateway } from '../../utils/local-docs.gateway';
import { DocsLocalPage } from './docs-local.page';

type DocsLocalTestApi = {
  checking(): boolean;
  copyCommand(): Promise<void>;
  retry(): void;
};

describe('DocsLocalPage', () => {
  let fixture: ComponentFixture<DocsLocalPage>;
  let page: DocsLocalTestApi;
  let httpMock: HttpTestingController;
  let toastShow: ReturnType<typeof vi.fn>;
  let gateway: { probe: ReturnType<typeof vi.fn>; redirect: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    toastShow = vi.fn();
    gateway = {
      probe: vi.fn().mockResolvedValue(false),
      redirect: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [DocsLocalPage],
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: '', redirectTo: '/', pathMatch: 'full' }]),
        { provide: ToastService, useValue: { show: toastShow } },
        { provide: LocalDocsGateway, useValue: gateway },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(DocsLocalPage);
    page = fixture.componentInstance as unknown as DocsLocalTestApi;
    fixture.detectChanges();
    httpMock.match('/version.json').forEach((req) => req.flush({ version: 'test' }));
    httpMock
      .match(`${API_BASE_URL}/health/version`)
      .forEach((req) => req.flush({ version: 'test' }));
    await fixture.whenStable();
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture?.destroy();
    httpMock?.verify();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shows the local docs command when Docusaurus is not running', () => {
    expect(page.checking()).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Documentation is not running');
    expect(fixture.nativeElement.textContent).toContain('pnpm docs:dev');
    expect(gateway.redirect).not.toHaveBeenCalled();
  });

  it('redirects to the docs URL when the local server is reachable', async () => {
    gateway.probe.mockResolvedValue(true);
    page.retry();
    await fixture.whenStable();

    expect(gateway.redirect).toHaveBeenCalled();
  });

  it('copies the start command', async () => {
    vi.stubGlobal('navigator', {
      clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
    });

    await page.copyCommand();

    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('pnpm docs:dev');
    expect(toastShow).toHaveBeenCalledWith('Command copied.', { variant: 'success' });
  });
});
