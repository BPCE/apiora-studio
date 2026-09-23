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
      .flush({ docsUrl: 'https://api.xxx.intrabpce.fr' });
    await loaded;

    expect(config.docsUrl()).toBe('https://api.xxx.intrabpce.fr');
    expect(config.docsHref()).toBe('https://api.xxx.intrabpce.fr');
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
