import {
  ChangeDetectionStrategy,
  Component,
  input,
  ViewEncapsulation,
} from '@angular/core';

@Component({
  selector: 'apiora-label',
  standalone: true,
  templateUrl: './label.component.html',
  styleUrl: './label.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'apiora-label',
    '[class.apiora-label-row]': 'inline()',
    '[attr.for]': 'htmlFor() || null',
  },
})
export class LabelComponent {
  readonly htmlFor = input<string>('', { alias: 'for' });
  readonly inline = input(false);
  readonly required = input(false);
}
