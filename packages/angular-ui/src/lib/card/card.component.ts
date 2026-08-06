import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

@Component({
  selector: 'apiora-card',
  standalone: true,
  templateUrl: './card.component.html',
  styleUrl: './card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'apiora-card',
    '[class.apiora-card--interactive]': 'interactive()',
    '[attr.role]': 'interactive() ? "button" : null',
    '[attr.tabindex]': 'interactive() ? 0 : null',
    '(click)': 'onActivate($event)',
    '(keydown.enter)': 'onKeyActivate($event)',
    '(keydown.space)': 'onKeyActivate($event)',
  },
})
export class CardComponent {
  readonly interactive = input(false);

  readonly activated = output<void>();

  onActivate(event: Event): void {
    if (!this.interactive()) {
      return;
    }
    this.activated.emit();
  }

  onKeyActivate(event: Event): void {
    if (!this.interactive()) {
      return;
    }
    event.preventDefault();
    this.activated.emit();
  }
}
