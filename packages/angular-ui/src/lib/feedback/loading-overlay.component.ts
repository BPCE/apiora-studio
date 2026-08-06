import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { SpinnerComponent } from './spinner.component';

@Component({
  selector: 'apiora-loading-overlay',
  standalone: true,
  imports: [SpinnerComponent],
  templateUrl: './loading-overlay.component.html',
  styleUrl: './loading-overlay.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'apiora-loading-overlay',
    '[class.apiora-loading-overlay--open]': 'open()',
    '[attr.aria-hidden]': '!open()',
  },
})
export class LoadingOverlayComponent {
  readonly open = input(false);
  readonly message = input('Loading');
}
