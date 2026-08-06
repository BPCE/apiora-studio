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
          this.menu.fitToMenuElement(this.menuPanel()?.nativeElement ?? null);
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
    this.menu.close();
  }

  protected select(type: string): void {
    this.menu.select(type);
  }
}
