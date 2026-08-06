import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { RadioGroupComponent } from './radio-group.component';

let nextId = 0;

@Component({
  selector: 'apiora-radio',
  standalone: true,
  templateUrl: './radio.component.html',
  styleUrl: './radio.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'apiora-radio',
    '[class.apiora-radio--checked]': 'isChecked()',
  },
})
export class RadioComponent {
  readonly inputId = input(`apiora-radio-${++nextId}`);
  readonly value = input.required<string>();

  private readonly group = inject(RadioGroupComponent, { host: true });

  protected readonly isChecked = computed(
    () => this.group.selected() === this.value(),
  );

  protected readonly isDisabled = computed(() => this.group.isDisabledState());

  protected select(): void {
    this.group.select(this.value());
  }

  protected onBlur(): void {
    this.group.markTouched();
  }
}
