import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { environment } from '../../../environments/environment';
import { RuntimeConfigService } from './runtime-config.service';

describe('RuntimeConfigService', () => {
  let httpMock: HttpTestingController;
  let config: RuntimeConfigService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    config = TestBed.inject(RuntimeConfigService);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('defaults to the compile-time docs URL before load', () => {
    expect(config.docsUrl()).toBe(environment.docsUrl);
  });

  it('applies docsUrl from /config.json', async () => {
    const loaded = config.load();
    httpMock
      .expectOne('/config.json')
      .flush({ docsUrl: 'https://docs.preprod.example.com' });
    await loaded;

    expect(config.docsUrl()).toBe('https://docs.preprod.example.com');
    expect(config.docsHref()).toBe('https://docs.preprod.example.com');
  });

  it('keeps the compile-time fallback when config.json is missing', async () => {
    const loaded = config.load();
    httpMock
      .expectOne('/config.json')
      .flush(null, { status: 404, statusText: 'Not Found' });
    await loaded;

    expect(config.docsUrl()).toBe(environment.docsUrl);
  });

  it('keeps the fallback when docsUrl is blank', async () => {
    const loaded = config.load();
    httpMock.expectOne('/config.json').flush({ docsUrl: '  ' });
    await loaded;

    expect(config.docsUrl()).toBe(environment.docsUrl);
  });
});
