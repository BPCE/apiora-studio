import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ThemeService, ToastHostComponent } from '@apiora/angular-ui';

import { VersionFooterComponent } from './core/version/version-footer.component';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, ToastHostComponent, VersionFooterComponent],
  template: `
    <router-outlet />
    <apiora-toast-host />
    <app-version-footer />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  constructor() {
    inject(ThemeService).init();
  }
}
