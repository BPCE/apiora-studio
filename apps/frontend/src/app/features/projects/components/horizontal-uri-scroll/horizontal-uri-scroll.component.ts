import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import { applyHorizontalWheelScroll, uriContentOverflows } from './horizontal-uri-scroll.util';

@Component({
  selector: 'app-horizontal-uri-scroll',
  standalone: true,
  templateUrl: './horizontal-uri-scroll.component.html',
  styleUrl: './horizontal-uri-scroll.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HorizontalUriScrollComponent {
  readonly value = input.required<string>();

  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly viewport = viewChild<ElementRef<HTMLElement>>('viewport');
  private readonly track = viewChild<ElementRef<HTMLElement>>('track');
  private readonly root = viewChild<ElementRef<HTMLElement>>('root');

  private syncing = false;

  protected readonly overflowing = signal(false);

  constructor() {
    afterNextRender(
      () => {
        const viewport = this.viewport()?.nativeElement;
        const root = this.root()?.nativeElement;
        if (!viewport) {
          return;
        }
        const observer = new ResizeObserver(() => this.measure());
        observer.observe(viewport);
        const onWheel = (event: WheelEvent) => this.onWheel(event);
        root?.addEventListener('wheel', onWheel, { passive: false });
        this.destroyRef.onDestroy(() => {
          observer.disconnect();
          root?.removeEventListener('wheel', onWheel);
        });
        this.measure();
      },
      { injector: this.injector },
    );

    effect(() => {
      this.value();
      untracked(() => queueMicrotask(() => this.measure()));
    });
  }

  protected onViewportScroll(): void {
    this.syncScroll(this.viewport()?.nativeElement, this.track()?.nativeElement);
  }

  protected onTrackScroll(): void {
    this.syncScroll(this.track()?.nativeElement, this.viewport()?.nativeElement);
  }

  protected onWheel(event: WheelEvent): void {
    const viewport = this.viewport()?.nativeElement;
    if (!viewport) {
      return;
    }

    if (!applyHorizontalWheelScroll(viewport, event.deltaX, event.deltaY)) {
      return;
    }

    event.preventDefault();
    this.syncScroll(viewport, this.track()?.nativeElement);
  }

  private syncScroll(source: HTMLElement | undefined, target: HTMLElement | undefined): void {
    if (this.syncing || !source || !target) {
      return;
    }
    this.syncing = true;
    target.scrollLeft = source.scrollLeft;
    this.syncing = false;
  }

  private measure(): void {
    const viewport = this.viewport()?.nativeElement;
    if (!viewport) {
      return;
    }
    this.overflowing.set(uriContentOverflows(viewport.scrollWidth, viewport.clientWidth));
  }
}
