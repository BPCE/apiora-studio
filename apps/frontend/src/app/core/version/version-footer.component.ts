import { HttpClient } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';
import { catchError, of } from 'rxjs';

import { API_BASE_URL } from '../config/api-url';

type VersionFile = { version?: string };
type BackendVersionResponse = { service?: string; version?: string };

@Component({
  selector: 'app-version-footer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <footer class="version-footer" aria-label="Application versions">
      <span>front {{ frontendVersion() }}</span>
      <span class="version-footer__sep" aria-hidden="true">·</span>
      <span>back {{ backendVersion() }}</span>
    </footer>
  `,
  styles: `
    .version-footer {
      position: fixed;
      right: 0.75rem;
      bottom: 0.5rem;
      z-index: 40;
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      padding: 0.2rem 0.45rem;
      border-radius: 0.35rem;
      font-size: 0.7rem;
      line-height: 1.2;
      letter-spacing: 0.02em;
      color: color-mix(in srgb, CanvasText 55%, transparent);
      background: color-mix(in srgb, Canvas 72%, transparent);
      pointer-events: none;
      user-select: none;
    }

    .version-footer__sep {
      opacity: 0.6;
    }
  `,
})
export class VersionFooterComponent {
  private readonly http = inject(HttpClient);

  readonly frontendVersion = signal('…');
  readonly backendVersion = signal('…');

  constructor() {
    this.http
      .get<VersionFile>('/version.json', { headers: { Accept: 'application/json' } })
      .pipe(catchError(() => of({ version: 'dev' })))
      .subscribe((body) => {
        this.frontendVersion.set(body.version?.trim() || 'dev');
      });

    this.http
      .get<BackendVersionResponse>(`${API_BASE_URL}/health/version`)
      .pipe(catchError(() => of({ version: 'unavailable' })))
      .subscribe((body) => {
        this.backendVersion.set(body.version?.trim() || 'unavailable');
      });
  }
}
