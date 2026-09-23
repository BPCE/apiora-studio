import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { catchError, firstValueFrom, map, of, tap } from 'rxjs';

import { environment } from '../../../environments/environment';
import { resolveDocsHref, resolveDocsUrl } from './docs-url';

type PublicRuntimeConfig = { docsUrl?: string };

@Injectable({ providedIn: 'root' })
export class RuntimeConfigService {
  private readonly http = inject(HttpClient);
  private readonly docsUrlState = signal(resolveDocsUrl(environment.docsUrl));

  readonly docsUrl = this.docsUrlState.asReadonly();
  readonly docsHref = computed(() => resolveDocsHref(this.docsUrlState()));

  load(): Promise<void> {
    return firstValueFrom(
      this.http.get<PublicRuntimeConfig>('/config.json').pipe(
        catchError(() => of({} as PublicRuntimeConfig)),
        tap((body) => {
          this.docsUrlState.set(resolveDocsUrl(body.docsUrl, environment.docsUrl));
        }),
        map(() => undefined),
      ),
    );
  }
}
