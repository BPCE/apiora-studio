import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map, startWith } from 'rxjs';
import { ThemeService } from '@apiora/angular-ui';

import { AdminAuthService } from '../../../core/admin-auth/services/admin-auth.service';
import { VersionFooterComponent } from '../../../core/version/version-footer.component';

@Component({
  selector: 'app-admin-layout',
  standalone: true,
  imports: [RouterOutlet, NgTemplateOutlet, VersionFooterComponent],
  templateUrl: './admin-layout.component.html',
  styleUrl: './admin-layout.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'admin-layout-host',
    '[class.admin-layout-host--dark]': 'theme.isDark()',
  },
})
export class AdminLayoutComponent {
  protected readonly adminAuth = inject(AdminAuthService);
  private readonly router = inject(Router);
  protected readonly theme = inject(ThemeService);

  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map(() => this.router.url),
      startWith(this.router.url),
    ),
    { initialValue: this.router.url },
  );

  protected readonly headerKind = computed(() => {
    const url = this.currentUrl();
    if (url.startsWith('/admin/workspaces')) {
      return 'workspaces' as const;
    }
    if (url.startsWith('/admin/guidelines')) {
      return 'guidelines' as const;
    }
    if (url.startsWith('/admin/rulesets')) {
      return 'rulesets' as const;
    }
    return 'dashboard' as const;
  });

  protected toggleTheme(): void {
    this.theme.toggle();
  }

  protected logout(): void {
    this.adminAuth.logout();
  }
}
