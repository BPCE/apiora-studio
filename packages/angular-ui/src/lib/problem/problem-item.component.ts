import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from '@angular/core';

export type ProblemSeverity = 'error' | 'warning' | 'info';

@Component({
  selector: 'apiora-problem-item',
  standalone: true,
  templateUrl: './problem-item.component.html',
  styleUrl: './problem-item.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: {
    role: 'listitem',
    class: 'apiora-problem-item-host',
  },
})
export class ProblemItemComponent {
  readonly message = input.required<string>();
  readonly meta = input('');
  readonly metaTitle = input('');
  readonly severity = input<ProblemSeverity>('error');
  readonly highlighted = input(false);

  readonly activated = output<void>();

  protected readonly dotClass = computed(
    () => `apiora-problem-dot apiora-problem-dot-${this.severity()}`,
  );

  onActivate(): void {
    this.activated.emit();
  }
}
