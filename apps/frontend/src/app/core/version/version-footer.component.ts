import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { AppVersionService } from './app-version.service';

@Component({
  selector: 'app-version-footer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './version-footer.component.html',
  styleUrl: './version-footer.component.scss',
})
export class VersionFooterComponent {
  private readonly versions = inject(AppVersionService);

  protected readonly frontendVersion = this.versions.frontendVersion;
  protected readonly backendVersion = this.versions.backendVersion;
}
