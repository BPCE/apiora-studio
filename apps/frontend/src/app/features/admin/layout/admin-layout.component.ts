import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter, map, startWith } from 'rxjs';
import { ThemeService } from '@apiora/angular-ui';

import { AdminAuthService } from '../../../core/admin-auth/services/admin-auth.service';
import { VersionFooterComponent } from '../../../core/version/version-footer.component';

type AdminNavId = 'overview' | 'workspaces' | 'guidelines' | 'extensions' | 'rulesets';

@Component({
  selector: 'app-admin-layout',
  standalone: true,
  imports: [RouterLink, RouterOutlet, VersionFooterComponent],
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

  protected readonly navItems: ReadonlyArray<{
    id: AdminNavId;
    label: string;
    href: string;
    icon: string;
  }> = [
    { id: 'overview', label: 'Overview', href: '/admin', icon: 'ph-house' },
    {
      id: 'workspaces',
      label: 'Workspaces',
      href: '/admin/workspaces',
      icon: 'ph-buildings',
    },
    {
      id: 'guidelines',
      label: 'Guidelines',
      href: '/admin/guidelines',
      icon: 'ph-notebook',
    },
    {
      id: 'extensions',
      label: 'Extensions',
      href: '/admin/extensions',
      icon: 'ph-puzzle-piece',
    },
    {
      id: 'rulesets',
      label: 'Rulesets',
      href: '/admin/rulesets',
      icon: 'ph-list-checks',
    },
  ];

  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map(() => this.router.url),
      startWith(this.router.url),
    ),
    { initialValue: this.router.url },
  );

  protected readonly activeNav = computed((): AdminNavId => {
    const url = this.currentUrl();
    if (url.startsWith('/admin/workspaces')) {
      return 'workspaces';
    }
    if (url.startsWith('/admin/guidelines')) {
      return 'guidelines';
    }
    if (url.startsWith('/admin/extensions')) {
      return 'extensions';
    }
    if (url.startsWith('/admin/rulesets')) {
      return 'rulesets';
    }
    return 'overview';
  });

  protected toggleTheme(): void {
    this.theme.toggle();
  }

  protected logout(): void {
    this.adminAuth.logout();
  }
}
