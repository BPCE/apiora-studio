import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { SplitPanelComponent } from '@apiora/angular-ui';

@Component({
  selector: 'app-oas-tool-layout',
  standalone: true,
  imports: [SplitPanelComponent],
  templateUrl: './oas-tool-layout.component.html',
  styleUrl: './oas-tool-layout.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'oas-tool-layout-host',
  },
})
export class OasToolLayoutComponent {
  readonly startIcon = input.required<string>();
  readonly startTitle = input.required<string>();
  readonly endIcon = input.required<string>();
  readonly endTitle = input.required<string>();
  readonly ratio = input(50);
  readonly min = input(28);
  readonly max = input(72);
  readonly startAriaLabel = input('Editor');
  readonly endAriaLabel = input('Result');
}
