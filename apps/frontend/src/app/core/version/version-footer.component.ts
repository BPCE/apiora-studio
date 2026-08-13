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
  templateUrl: './version-footer.component.html',
  styleUrl: './version-footer.component.scss',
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
