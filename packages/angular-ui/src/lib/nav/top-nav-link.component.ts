import {
  ChangeDetectionStrategy,
  Component,
  input,
  ViewEncapsulation,
} from '@angular/core';

@Component({
  selector: 'apiora-top-nav-link',
  standalone: true,
  templateUrl: './top-nav-link.component.html',
  styleUrl: './top-nav-link.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'apiora-top-nav-link',
    '[class.apiora-top-nav-link-active]': 'active()',
  },
})
export class TopNavLinkComponent {
  readonly href = input.required<string>();
  readonly active = input(false);
  readonly external = input(false);
}
