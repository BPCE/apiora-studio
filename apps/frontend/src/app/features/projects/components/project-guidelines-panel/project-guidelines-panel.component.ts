import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  HostListener,
  inject,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { DomSanitizer, type SafeHtml } from '@angular/platform-browser';

import type { Guideline } from '../../../../core/guidelines/guideline.types';
import { GUIDELINES_PER_PAGE } from '../../../../core/guidelines/guideline.types';
import { GuidelinesCatalogService } from '../../../../core/guidelines/guidelines-catalog.service';
import { GuidelineMermaidDirective } from '../../../../core/guidelines/guideline-mermaid.directive';
import { renderGuidelineMarkdown } from '../../../../core/guidelines/render-guideline-markdown';

@Component({
  selector: 'app-project-guidelines-panel',
  standalone: true,
  imports: [GuidelineMermaidDirective],
  templateUrl: './project-guidelines-panel.component.html',
  styleUrl: './project-guidelines-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectGuidelinesPanelComponent implements OnInit {
  private readonly sanitizer = inject(DomSanitizer);
  private readonly catalog = inject(GuidelinesCatalogService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly fullscreenOverlay = viewChild<ElementRef<HTMLElement>>('fullscreenOverlay');

  protected readonly guidelinesPage = signal(1);
  protected readonly activeGuidelineId = signal<string | null>(null);
  protected readonly fullscreenGuideline = signal<Guideline | null>(null);

  protected readonly isLoading = this.catalog.isLoading;
  protected readonly loadError = this.catalog.error;
  protected readonly hasLoaded = this.catalog.hasLoaded;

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

  protected readonly fullscreenHtml = computed<SafeHtml>(() => {
    const guideline = this.fullscreenGuideline();
    if (!guideline) {
      return this.sanitizer.bypassSecurityTrustHtml('');
    }
    return this.guidelineHtml(guideline.content);
  });

  protected readonly fullscreenIndex = computed(() => {
    const id = this.fullscreenGuideline()?.id;
    if (!id) {
      return -1;
    }
    return this.catalog.guidelines().findIndex((item) => item.id === id);
  });

  protected readonly fullscreenCanPrevious = computed(() => this.fullscreenIndex() > 0);

  protected readonly fullscreenCanNext = computed(() => {
    const index = this.fullscreenIndex();
    return index >= 0 && index < this.catalog.guidelines().length - 1;
  });

  protected readonly fullscreenPositionLabel = computed(() => {
    const index = this.fullscreenIndex();
    const total = this.catalog.guidelines().length;
    if (index < 0 || total === 0) {
      return '—';
    }
    return `${index + 1} / ${total}`;
  });

  constructor() {
    // Keep the overlay above workspace chrome (header creates its own stacking context).
    afterRenderEffect(() => {
      const open = this.fullscreenGuideline() !== null;
      const el = this.fullscreenOverlay()?.nativeElement;
      if (open && el && el.parentElement !== document.body) {
        document.body.appendChild(el);
      }
      document.body.style.overflow = open ? 'hidden' : '';
    });

    this.destroyRef.onDestroy(() => {
      document.body.style.overflow = '';
    });
  }

  ngOnInit(): void {
    this.catalog.ensureLoaded();
  }

  @HostListener('document:keydown', ['$event'])
  protected onDocumentKeydown(event: KeyboardEvent): void {
    if (!this.fullscreenGuideline()) {
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      this.exitFullscreen();
      return;
    }

    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      this.showNextFullscreen();
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      this.showPreviousFullscreen();
    }
  }

  protected retryLoad(): void {
    this.catalog.reload().subscribe();
  }

  protected guidelineHtml(content: string): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(renderGuidelineMarkdown(content));
  }

  protected isGuidelineOpen(id: string): boolean {
    return this.activeGuidelineId() === id;
  }

  protected toggleGuideline(id: string): void {
    this.activeGuidelineId.update((current) => (current === id ? null : id));
    if (this.fullscreenGuideline()?.id === id && this.activeGuidelineId() !== id) {
      this.exitFullscreen();
    }
  }

  protected enterFullscreen(guideline: Guideline, event: Event): void {
    event.stopPropagation();
    this.openFullscreenGuideline(guideline);
  }

  protected exitFullscreen(): void {
    this.fullscreenGuideline.set(null);
  }

  protected closeFullscreenOverlay(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.exitFullscreen();
    }
  }

  protected onFullscreenOverlaySpace(event: Event): void {
    event.preventDefault();
    this.exitFullscreen();
  }

  protected showPreviousFullscreen(): void {
    const index = this.fullscreenIndex();
    if (index <= 0) {
      return;
    }
    const previous = this.catalog.guidelines()[index - 1];
    if (previous) {
      this.openFullscreenGuideline(previous);
    }
  }

  protected showNextFullscreen(): void {
    const items = this.catalog.guidelines();
    const index = this.fullscreenIndex();
    if (index < 0 || index >= items.length - 1) {
      return;
    }
    const next = items[index + 1];
    if (next) {
      this.openFullscreenGuideline(next);
    }
  }

  private openFullscreenGuideline(guideline: Guideline): void {
    this.activeGuidelineId.set(guideline.id);
    this.fullscreenGuideline.set(guideline);
    const index = this.catalog.guidelines().findIndex((item) => item.id === guideline.id);
    if (index >= 0) {
      this.guidelinesPage.set(Math.floor(index / GUIDELINES_PER_PAGE) + 1);
    }
  }

  protected previousPage(): void {
    if (this.currentPage() <= 1) {
      return;
    }
    this.exitFullscreen();
    this.guidelinesPage.set(this.currentPage() - 1);
    this.activeGuidelineId.set(null);
  }

  protected nextPage(): void {
    if (this.currentPage() >= this.pageCount()) {
      return;
    }
    this.exitFullscreen();
    this.guidelinesPage.set(this.currentPage() + 1);
    this.activeGuidelineId.set(null);
  }
}
