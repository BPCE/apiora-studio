import { isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  PLATFORM_ID,
  signal,
} from '@angular/core';

/** Which pane fills the available space once the panel collapses to a stacked column. */
export type SplitStackPrimary = 'start' | 'end' | 'both';

/**
 * Two-pane layout with an optional draggable divider.
 *
 * Project the panes with the `apioraSplitStart` and `apioraSplitEnd` attributes.
 * The divider can be dragged with a pointer or moved with the keyboard
 * (arrow keys, `Home`/`End`). Below `stackBelow` the panel collapses to a
 * single column and the divider is hidden.
 */
@Component({
  selector: 'apiora-split-panel',
  standalone: true,
  templateUrl: './split-panel.component.html',
  styleUrl: './split-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'apiora-split-panel',
    '[class.apiora-split-panel--vertical]': 'vertical()',
    '[class.apiora-split-panel--stacked]': 'stacked()',
    '[class.apiora-split-panel--dragging]': 'dragging()',
  },
})
export class SplitPanelComponent {
  /** Stack the panes top/bottom instead of left/right. */
  readonly vertical = input(false);
  /** Allow dragging the divider to resize the panes. */
  readonly resizable = input(true);
  /** Start pane size as a percentage of the container (0 to 100). */
  readonly ratio = input(50);
  /** Smallest allowed start pane size, as a percentage. */
  readonly min = input(15);
  /** Largest allowed start pane size, as a percentage. */
  readonly max = input(85);
  /** Collapse to a stacked column below this viewport width (px). `null` disables. */
  readonly stackBelow = input<number | null>(1024);
  /** Which pane fills the space once stacked. */
  readonly stackPrimary = input<SplitStackPrimary>('both');

  /** Emits the new start pane percentage whenever the divider moves. */
  readonly ratioChange = output<number>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly dragging = signal(false);
  protected readonly stacked = signal(false);

  /** Working ratio: tracks the input but is updated locally while dragging. */
  protected readonly currentRatio = linkedSignal(() => this.clamp(this.ratio()));
  protected readonly roundedRatio = computed(() => Math.round(this.currentRatio()));

  protected readonly canResize = computed(() => this.resizable() && !this.stacked());
  protected readonly showGutter = computed(() => this.resizable() && !this.stacked());

  protected readonly startHidden = computed(
    () => this.stacked() && this.stackPrimary() === 'end',
  );
  protected readonly endHidden = computed(
    () => this.stacked() && this.stackPrimary() === 'start',
  );

  protected readonly startFlex = computed(() => {
    if (!this.stacked()) {
      return `0 0 ${this.currentRatio()}%`;
    }
    return this.stackPrimary() === 'end' ? '0 0 auto' : '1 1 auto';
  });
  protected readonly endFlex = computed(() => (this.stacked() ? '1 1 auto' : '1 1 0'));

  protected readonly ariaOrientation = computed<'horizontal' | 'vertical'>(() =>
    this.vertical() ? 'horizontal' : 'vertical',
  );

  constructor() {
    if (this.isBrowser && typeof window.matchMedia === 'function') {
      this.observeBreakpoint();
    }
  }

  private observeBreakpoint(): void {
    const onChange = (event: MediaQueryListEvent | MediaQueryList): void => {
      this.stacked.set(event.matches);
    };

    let media: MediaQueryList | null = null;
    const stop = effect((onCleanup) => {
      const breakpoint = this.stackBelow();
      if (breakpoint == null) {
        this.stacked.set(false);
        return;
      }
      media = window.matchMedia(`(max-width: ${breakpoint - 1}px)`);
      this.stacked.set(media.matches);
      media.addEventListener('change', onChange);
      onCleanup(() => media?.removeEventListener('change', onChange));
    });

    this.destroyRef.onDestroy(() => stop.destroy());
  }

  protected onPointerDown(event: PointerEvent): void {
    if (!this.canResize()) {
      return;
    }
    event.preventDefault();
    (event.target as HTMLElement).setPointerCapture?.(event.pointerId);
    this.dragging.set(true);
  }

  protected onPointerMove(event: PointerEvent): void {
    if (!this.dragging()) {
      return;
    }
    this.updateFromPoint(event.clientX, event.clientY);
  }

  protected onPointerUp(event: PointerEvent): void {
    if (!this.dragging()) {
      return;
    }
    this.dragging.set(false);
    (event.target as HTMLElement).releasePointerCapture?.(event.pointerId);
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (!this.canResize()) {
      return;
    }

    const step = event.shiftKey ? 10 : 2;
    const decreaseKey = this.vertical() ? 'ArrowUp' : 'ArrowLeft';
    const increaseKey = this.vertical() ? 'ArrowDown' : 'ArrowRight';

    let next: number;
    switch (event.key) {
      case decreaseKey:
        next = this.currentRatio() - step;
        break;
      case increaseKey:
        next = this.currentRatio() + step;
        break;
      case 'Home':
        next = this.min();
        break;
      case 'End':
        next = this.max();
        break;
      default:
        return;
    }

    event.preventDefault();
    this.setRatio(next);
  }

  private updateFromPoint(clientX: number, clientY: number): void {
    const rect = this.host.nativeElement.getBoundingClientRect();
    const ratio = this.vertical()
      ? ((clientY - rect.top) / rect.height) * 100
      : ((clientX - rect.left) / rect.width) * 100;
    this.setRatio(ratio);
  }

  private setRatio(value: number): void {
    const clamped = this.clamp(value);
    if (clamped === this.currentRatio()) {
      return;
    }
    this.currentRatio.set(clamped);
    this.ratioChange.emit(clamped);
  }

  private clamp(value: number): number {
    const min = this.min();
    const max = Math.max(min, this.max());
    return Math.min(Math.max(value, min), max);
  }
}
