import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonComponent, ThemeService, ToastService } from '@apiora/angular-ui';

import { DOCS_DEV_COMMAND, isLocalDocsUrl } from '../../../../core/config/docs-url';
import { RuntimeConfigService } from '../../../../core/config/runtime-config.service';
import { VersionFooterComponent } from '../../../../core/version/version-footer.component';
import { LocalDocsGateway } from '../../utils/local-docs.gateway';

@Component({
  selector: 'app-docs-local-page',
  standalone: true,
  imports: [RouterLink, ButtonComponent, VersionFooterComponent],
  templateUrl: './docs-local.page.html',
  styleUrl: './docs-local.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'docs-local-host',
    '[class.docs-local-host--dark]': 'theme.isDark()',
  },
})
export class DocsLocalPage implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private readonly toast = inject(ToastService);
  private readonly docs = inject(LocalDocsGateway);
  private readonly runtimeConfig = inject(RuntimeConfigService);
  protected readonly theme = inject(ThemeService);

  protected readonly docsUrl = this.runtimeConfig.docsUrl;
  protected readonly command = DOCS_DEV_COMMAND;
  protected readonly checking = signal(true);

  private pollTimer: ReturnType<typeof setInterval> | null = null;

  ngOnInit(): void {
    const docsUrl = this.docsUrl();
    if (!isLocalDocsUrl(docsUrl)) {
      this.docs.redirect(docsUrl);
      return;
    }

    void this.checkDocs(true);
    this.startPolling();
  }

  protected toggleTheme(): void {
    this.theme.toggle();
  }

  protected async copyCommand(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.command);
      this.toast.show('Command copied.', { variant: 'success' });
    } catch {
      this.toast.show('Could not copy the command.', { variant: 'danger' });
    }
  }

  protected retry(): void {
    void this.checkDocs(true);
  }

  private startPolling(): void {
    this.pollTimer = setInterval(() => {
      void this.checkDocs(false);
    }, 2500);
    this.destroyRef.onDestroy(() => this.stopPolling());
  }

  private stopPolling(): void {
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private async checkDocs(showChecking: boolean): Promise<void> {
    if (showChecking) {
      this.checking.set(true);
    }

    const reachable = await this.docs.probe(this.docsUrl());
    if (reachable) {
      this.stopPolling();
      this.docs.redirect(this.docsUrl());
      return;
    }

    this.checking.set(false);
  }
}
