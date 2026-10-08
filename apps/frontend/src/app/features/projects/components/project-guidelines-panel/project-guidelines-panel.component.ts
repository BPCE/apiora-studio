import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  HostListener,
  inject,
  Injector,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { DomSanitizer, type SafeHtml } from '@angular/platform-browser';

import type { Guideline } from '../../../../core/guidelines/guideline.types';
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
  private readonly injector = inject(Injector);

  private readonly listRef = viewChild<ElementRef<HTMLElement>>('listRef');
  private readonly fullscreenOverlay = viewChild<ElementRef<HTMLElement>>('fullscreenOverlay');

  protected readonly activeGuidelineId = signal<string | null>(null);
  protected readonly fullscreenGuideline = signal<Guideline | null>(null);
  protected readonly searchQuery = signal('');
  protected readonly searchFocused = signal(false);
  protected readonly suggestionHighlight = signal(-1);
  protected readonly suggestionsListId = 'project-guidelines-search-suggestions';

  protected readonly isLoading = this.catalog.isLoading;
  protected readonly loadError = this.catalog.error;
  protected readonly hasLoaded = this.catalog.hasLoaded;
  protected readonly guidelines = this.catalog.guidelines;

  protected readonly visibleGuidelines = computed(() => {
    const query = this.searchQuery().trim().toLowerCase();
    const items = this.guidelines();
    if (!query) {
      return items;
    }
    return items.filter(
      (item) =>
        item.title.toLowerCase().includes(query) ||
        item.content.toLowerCase().includes(query),
    );
  });

  protected readonly suggestions = computed(() => {
    const query = this.searchQuery().trim().toLowerCase();
    if (!query) {
      return [] as Guideline[];
    }
    return this.guidelines()
      .filter((item) => item.title.toLowerCase().includes(query))
      .slice(0, 8);
  });

  protected readonly suggestionsOpen = computed(
    () => this.searchFocused() && this.suggestions().length > 0,
  );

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
    return this.visibleGuidelines().findIndex((item) => item.id === id);
  });

  protected readonly fullscreenCanPrevious = computed(() => this.fullscreenIndex() > 0);

  protected readonly fullscreenCanNext = computed(() => {
    const index = this.fullscreenIndex();
    return index >= 0 && index < this.visibleGuidelines().length - 1;
  });

  protected readonly fullscreenPositionLabel = computed(() => {
    const index = this.fullscreenIndex();
    const total = this.visibleGuidelines().length;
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

  protected onSearchInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.searchQuery.set(value);
    this.suggestionHighlight.set(this.suggestions().length > 0 ? 0 : -1);
  }

  protected onSearchFocus(): void {
    this.searchFocused.set(true);
    if (this.suggestions().length > 0 && this.suggestionHighlight() < 0) {
      this.suggestionHighlight.set(0);
    }
  }

  protected onSearchBlur(): void {
    window.setTimeout(() => {
      this.searchFocused.set(false);
      this.suggestionHighlight.set(-1);
    }, 120);
  }

  protected onSearchKeydown(event: KeyboardEvent): void {
    const items = this.suggestions();
    if (event.key === 'Escape') {
      if (this.searchQuery().trim()) {
        event.preventDefault();
        this.clearSearch();
      }
      return;
    }

    if (items.length === 0) {
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.suggestionHighlight.update((index) =>
        index < 0 ? 0 : Math.min(index + 1, items.length - 1),
      );
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.suggestionHighlight.update((index) =>
        index <= 0 ? items.length - 1 : index - 1,
      );
      return;
    }

    if (event.key === 'Enter') {
      const highlighted = items[this.suggestionHighlight()] ?? items[0];
      if (highlighted) {
        event.preventDefault();
        this.selectSuggestion(highlighted);
      }
    }
  }

  protected clearSearch(): void {
    this.searchQuery.set('');
    this.suggestionHighlight.set(-1);
  }

  protected selectSuggestion(guideline: Guideline, event?: Event): void {
    event?.preventDefault();
    this.searchQuery.set(guideline.title);
    this.searchFocused.set(false);
    this.suggestionHighlight.set(-1);
    this.openGuideline(guideline.id);
  }

  protected guidelineHtml(content: string): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(renderGuidelineMarkdown(content));
  }

  protected isGuidelineOpen(id: string): boolean {
    return this.activeGuidelineId() === id;
  }

  protected toggleGuideline(id: string): void {
    const opening = this.activeGuidelineId() !== id;
    this.activeGuidelineId.update((current) => (current === id ? null : id));
    if (this.fullscreenGuideline()?.id === id && this.activeGuidelineId() !== id) {
      this.exitFullscreen();
    }
    if (opening) {
      afterNextRender(() => this.scrollGuidelineIntoView(id), { injector: this.injector });
    }
  }

  private openGuideline(id: string): void {
    this.activeGuidelineId.set(id);
    afterNextRender(() => this.scrollGuidelineIntoView(id), { injector: this.injector });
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
    const previous = this.visibleGuidelines()[index - 1];
    if (previous) {
      this.openFullscreenGuideline(previous);
    }
  }

  protected showNextFullscreen(): void {
    const items = this.visibleGuidelines();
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
    afterNextRender(() => {
      const body = document.querySelector<HTMLElement>('.project-guidelines-panel__fs-body');
      body?.scrollTo({ top: 0 });
    }, { injector: this.injector });
  }

  private scrollGuidelineIntoView(id: string): void {
    const list = this.listRef()?.nativeElement;
    if (!list) {
      return;
    }

    const item = list.querySelector<HTMLElement>(`[data-guideline-id="${CSS.escape(id)}"]`);
    if (!item) {
      return;
    }

    const delta = item.getBoundingClientRect().top - list.getBoundingClientRect().top;
    list.scrollTop += delta;
  }
}
