import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { DomSanitizer, type SafeHtml } from '@angular/platform-browser';

import {
  STATIC_GUIDELINES_CATALOG,
  STATIC_GUIDELINES_PER_PAGE,
} from '../../data/static-guidelines.data';

@Component({
  selector: 'app-project-guidelines-panel',
  standalone: true,
  imports: [],
  templateUrl: './project-guidelines-panel.component.html',
  styleUrl: './project-guidelines-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectGuidelinesPanelComponent {
  private readonly sanitizer = inject(DomSanitizer);

  protected readonly guidelinesPage = signal(1);
  protected readonly activeGuidelineId = signal<string | null>(null);

  protected readonly pageCount = computed(() =>
    Math.max(
      1,
      Math.ceil(STATIC_GUIDELINES_CATALOG.length / STATIC_GUIDELINES_PER_PAGE),
    ),
  );

  protected readonly visibleGuidelines = computed(() => {
    const page = this.guidelinesPage();
    const start = (page - 1) * STATIC_GUIDELINES_PER_PAGE;
    return STATIC_GUIDELINES_CATALOG.slice(start, start + STATIC_GUIDELINES_PER_PAGE);
  });

  protected guidelineHtml(html: string): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(html);
  }

  protected isGuidelineOpen(id: string): boolean {
    return this.activeGuidelineId() === id;
  }

  protected toggleGuideline(id: string): void {
    this.activeGuidelineId.update((current) => (current === id ? null : id));
  }

  protected previousPage(): void {
    if (this.guidelinesPage() <= 1) {
      return;
    }
    this.guidelinesPage.update((page) => page - 1);
    this.activeGuidelineId.set(null);
  }

  protected nextPage(): void {
    if (this.guidelinesPage() >= this.pageCount()) {
      return;
    }
    this.guidelinesPage.update((page) => page + 1);
    this.activeGuidelineId.set(null);
  }
}
