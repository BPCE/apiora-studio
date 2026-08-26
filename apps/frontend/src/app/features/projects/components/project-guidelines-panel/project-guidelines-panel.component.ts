import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { DomSanitizer, type SafeHtml } from '@angular/platform-browser';

import { GUIDELINES_PER_PAGE } from '../../../../core/guidelines/guideline.types';
import { GuidelinesCatalogService } from '../../../../core/guidelines/guidelines-catalog.service';
import { renderGuidelineMarkdown } from '../../../../core/guidelines/render-guideline-markdown';

@Component({
  selector: 'app-project-guidelines-panel',
  standalone: true,
  templateUrl: './project-guidelines-panel.component.html',
  styleUrl: './project-guidelines-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectGuidelinesPanelComponent implements OnInit {
  private readonly sanitizer = inject(DomSanitizer);
  private readonly catalog = inject(GuidelinesCatalogService);

  protected readonly guidelinesPage = signal(1);
  protected readonly activeGuidelineId = signal<string | null>(null);

  protected readonly pageCount = computed(() =>
    Math.max(1, Math.ceil(this.catalog.guidelines().length / GUIDELINES_PER_PAGE)),
  );

  protected readonly currentPage = computed(() =>
    Math.min(Math.max(1, this.guidelinesPage()), this.pageCount()),
  );

  protected readonly visibleGuidelines = computed(() => {
    const start = (this.currentPage() - 1) * GUIDELINES_PER_PAGE;
    return this.catalog.guidelines().slice(start, start + GUIDELINES_PER_PAGE);
  });

  ngOnInit(): void {
    this.catalog.ensureLoaded();
  }

  protected guidelineHtml(content: string): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(renderGuidelineMarkdown(content));
  }

  protected isGuidelineOpen(id: string): boolean {
    return this.activeGuidelineId() === id;
  }

  protected toggleGuideline(id: string): void {
    this.activeGuidelineId.update((current) => (current === id ? null : id));
  }

  protected previousPage(): void {
    if (this.currentPage() <= 1) {
      return;
    }
    this.guidelinesPage.set(this.currentPage() - 1);
    this.activeGuidelineId.set(null);
  }

  protected nextPage(): void {
    if (this.currentPage() >= this.pageCount()) {
      return;
    }
    this.guidelinesPage.set(this.currentPage() + 1);
    this.activeGuidelineId.set(null);
  }
}
