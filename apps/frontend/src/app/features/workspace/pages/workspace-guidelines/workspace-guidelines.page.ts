import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { DomSanitizer, type SafeHtml } from '@angular/platform-browser';

import { EmptyStateComponent } from '@apiora/angular-ui';

import { AuthService } from '../../../../core/auth/services/auth.service';
import { readWorkspaceLabel } from '../../../../core/auth/utils/jwt-workspace';
import { GuidelinesCatalogService } from '../../../../core/guidelines/guidelines-catalog.service';
import type { Guideline } from '../../../../core/guidelines/guideline.types';
import {
  guidelineLastActivity,
  sortGuidelines,
  type GuidelineSort,
} from '../../../../core/guidelines/guidelines-catalog.util';
import { GuidelineMermaidDirective } from '../../../../core/guidelines/guideline-mermaid.directive';
import { renderGuidelineMarkdown } from '../../../../core/guidelines/render-guideline-markdown';
import { WorkspaceShellComponent } from '../../layout/workspace-shell.component';

@Component({
  selector: 'app-workspace-guidelines-page',
  standalone: true,
  imports: [WorkspaceShellComponent, EmptyStateComponent, GuidelineMermaidDirective],
  templateUrl: './workspace-guidelines.page.html',
  styleUrl: './workspace-guidelines.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspaceGuidelinesPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly catalog = inject(GuidelinesCatalogService);
  private readonly sanitizer = inject(DomSanitizer);

  protected readonly sortBy = signal<GuidelineSort>('manual');
  protected readonly selectedId = signal<string | null>(null);
  protected readonly isLoading = this.catalog.isLoading;
  protected readonly loadError = this.catalog.error;
  protected readonly hasLoaded = this.catalog.hasLoaded;

  protected readonly workspaceLabel = computed(() => {
    const token = this.auth.token();
    return token ? readWorkspaceLabel(token) : 'Workspace';
  });

  protected readonly guidelines = computed(() =>
    sortGuidelines(this.catalog.guidelines(), this.sortBy()),
  );

  protected readonly selectedGuideline = computed(() => {
    const items = this.guidelines();
    if (items.length === 0) {
      return null;
    }
    const id = this.selectedId();
    return items.find((item) => item.id === id) ?? items[0] ?? null;
  });

  protected readonly selectedHtml = computed<SafeHtml>(() => {
    const guideline = this.selectedGuideline();
    if (!guideline) {
      return this.sanitizer.bypassSecurityTrustHtml('');
    }
    return this.sanitizer.bypassSecurityTrustHtml(renderGuidelineMarkdown(guideline.content));
  });

  ngOnInit(): void {
    this.catalog.ensureLoaded();
  }

  protected retryLoad(): void {
    this.catalog.reload().subscribe();
  }

  protected isSelected(id: string): boolean {
    return this.selectedGuideline()?.id === id;
  }

  protected selectGuideline(guideline: Guideline): void {
    this.selectedId.set(guideline.id);
  }

  protected onSortChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    if (
      value === 'manual' ||
      value === 'recent' ||
      value === 'title-asc' ||
      value === 'title-desc'
    ) {
      this.sortBy.set(value);
    }
  }

  protected lastLabel(guideline: Guideline): string {
    const date = new Date(guidelineLastActivity(guideline));
    if (Number.isNaN(date.getTime())) {
      return '—';
    }
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(date);
  }
}
