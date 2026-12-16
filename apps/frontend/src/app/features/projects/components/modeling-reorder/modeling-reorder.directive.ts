import { CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import type { CdkDragDrop } from '@angular/cdk/drag-drop';
import { Directive, effect, HostListener, inject, input, output } from '@angular/core';

export interface ModelingReorder {
  from: string;
  to: string;
}

/** Isolated sibling list: only a committed drop or keyboard move emits an edit. */
@Directive({
  selector: '[appModelingReorder]',
  standalone: true,
  hostDirectives: [CdkDropList],
})
export class ModelingReorderDirective {
  private readonly list = inject(CdkDropList);
  private cancelled = false;
  readonly keys = input.required<readonly string[]>({ alias: 'appModelingReorder' });
  readonly disabled = input(false, { alias: 'appModelingReorderDisabled' });
  readonly reordered = output<ModelingReorder>();

  constructor() {
    effect(() => {
      this.list.data = this.keys();
      this.list.disabled = this.disabled();
    });
    this.list.dropped.subscribe((event: CdkDragDrop<readonly string[]>) => {
      if (event.previousContainer !== event.container || this.cancelled) return;
      if (typeof event.item.data !== 'string') return;
      this.move(event.item.data, this.keys()[event.currentIndex]);
    });
  }

  @HostListener('pointerdown')
  protected onPointerDown(): void {
    this.cancelled = false;
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    this.cancelled = true;
  }

  move(from: string | undefined, to: string | undefined): void {
    if (this.disabled() || !from || !to || from === to) return;
    if (!this.keys().includes(from) || !this.keys().includes(to)) return;
    this.reordered.emit({ from, to });
  }

  moveByKey(key: string, direction: number): void {
    this.move(key, this.keys()[this.keys().indexOf(key) + direction]);
  }
}

@Directive({
  selector: 'button[appModelingReorderHandle]',
  standalone: true,
  hostDirectives: [CdkDragHandle],
  host: {
    class: 'modeling-reorder-handle',
    'aria-label': 'Reorder. Use Alt+ArrowUp or Alt+ArrowDown to move within this list.',
    title: 'Drag to reorder; Alt+ArrowUp / Alt+ArrowDown',
    '(keydown)': 'onKeydown($event)',
    '(click)': '$event.stopPropagation()',
    style: 'cursor: grab; background: transparent; border: 0; color: inherit; padding: 2px;',
  },
})
export class ModelingReorderHandleDirective {
  private readonly list = inject(ModelingReorderDirective);
  readonly key = input.required<string>({ alias: 'appModelingReorderHandle' });

  protected onKeydown(event: KeyboardEvent): void {
    if (!event.altKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    this.list.moveByKey(this.key(), event.key === 'ArrowUp' ? -1 : 1);
  }
}
