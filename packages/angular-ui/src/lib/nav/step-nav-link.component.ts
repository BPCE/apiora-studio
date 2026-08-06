import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from '@angular/core';

export type StepNavStatus = 'gray' | 'orange' | 'green' | 'red';

@Component({
  selector: 'apiora-step-nav-link',
  standalone: true,
  templateUrl: './step-nav-link.component.html',
  styleUrl: './step-nav-link.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'apiora-step-nav-link-host',
  },
})
export class StepNavLinkComponent {
  readonly href = input.required<string>();
  readonly active = input(false);
  readonly status = input<StepNavStatus>('gray');
  readonly disabled = input(false);

  protected readonly dotClass = computed(() => {
    if (this.active()) {
      return 'apiora-step-nav-link__dot apiora-step-nav-link__dot--active';
    }
    return `apiora-step-nav-link__dot apiora-step-nav-link__dot--${this.status()}`;
  });
}
