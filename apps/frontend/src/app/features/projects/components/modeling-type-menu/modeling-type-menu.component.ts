import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  HostListener,
  inject,
  Injector,
  viewChild,
} from '@angular/core';

import { ModelingTypeMenuService } from './modeling-type-menu.service';

@Component({
  selector: 'app-modeling-type-menu',
  standalone: true,
  templateUrl: './modeling-type-menu.component.html',
  styleUrl: './modeling-type-menu.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'modeling-type-menu-host',
  },
})
export class ModelingTypeMenuComponent {
  protected readonly menu = inject(ModelingTypeMenuService);
  private readonly injector = inject(Injector);
  private readonly menuPanel = viewChild<ElementRef<HTMLElement>>('menuPanel');

  constructor() {
    effect(() => {
      if (!this.menu.state().open) {
        return;
      }

      afterNextRender(
        () => {
          const panel = this.menuPanel()?.nativeElement;
          this.menu.fitToMenuElement(panel ?? null);
          panel?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
        },
        { injector: this.injector },
      );
    });
  }

  @HostListener('document:click', ['$event'])
  protected onDocumentClick(event: MouseEvent): void {
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }
    if (target.closest('.modeling-type-menu') || target.closest('.modeling-type-menu__trigger')) {
      return;
    }
    this.menu.close();
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    this.menu.close(true);
  }

  protected onMenuKeydown(event: KeyboardEvent): void {
    const buttons = Array.from(
      this.menuPanel()?.nativeElement.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ??
        [],
    );
    if (!buttons.length) return;
    const current = buttons.findIndex((button) => button === document.activeElement);
    let next: number;
    switch (event.key) {
      case 'ArrowDown':
        next = (current + 1) % buttons.length;
        break;
      case 'ArrowUp':
        next = (current - 1 + buttons.length) % buttons.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = buttons.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    buttons[next]?.focus();
  }

  protected select(type: string): void {
    this.menu.select(type);
  }
}
