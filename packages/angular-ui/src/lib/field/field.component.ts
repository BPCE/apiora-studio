import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { LabelComponent } from '../label/label.component';

@Component({
  selector: 'apiora-field',
  standalone: true,
  imports: [LabelComponent],
  templateUrl: './field.component.html',
  styleUrl: './field.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'apiora-field',
  },
})
export class FieldComponent {
  readonly label = input('');
  readonly controlId = input('');
  readonly required = input(false);
  readonly inlineLabel = input(false);
  readonly hint = input('');
  readonly error = input('');
}
