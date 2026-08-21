import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { EmptyStateComponent } from '@apiora/angular-ui';
import type { DiffOpenApiResult } from '@apiora/oas-diff';

import { formatDiffValue } from '../../utils/format-diff-value.util';

@Component({
  selector: 'app-oas-diff-result',
  standalone: true,
  imports: [EmptyStateComponent],
  templateUrl: './oas-diff-result.component.html',
  styleUrl: './oas-diff-result.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OasDiffResultComponent {
  readonly result = input<DiffOpenApiResult | null>(null);

  protected readonly formatDiffValue = formatDiffValue;

  protected readonly idle = computed(() => this.result() == null);

  protected readonly error = computed(() => {
    const result = this.result();
    return result && !result.ok ? result.error : null;
  });

  protected readonly success = computed(() => {
    const result = this.result();
    return result && result.ok ? result : null;
  });
}
