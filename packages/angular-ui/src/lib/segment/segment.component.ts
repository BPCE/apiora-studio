import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  ViewEncapsulation,
} from '@angular/core';

@Component({
  selector: 'apiora-segment',
  standalone: true,
  templateUrl: './segment.component.html',
  styleUrl: './segment.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'apiora-segment-host',
  },
})
export class SegmentComponent {
  readonly selected = input(false);
  readonly disabled = input(false);
  readonly value = input<string>('');

  readonly selectedChange = output<string>();

  onSelect(): void {
    if (this.disabled()) {
      return;
    }
    this.selectedChange.emit(this.value());
  }
}
