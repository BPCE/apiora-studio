import { CdkDrag } from '@angular/cdk/drag-drop';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import {
  ModelingReorderDirective,
  ModelingReorderHandleDirective,
  type ModelingReorder,
} from './modeling-reorder.directive';

/** Existing reusable OpenAPI components, in document order. */
@Component({
  selector: 'app-modeling-component-list',
  standalone: true,
  imports: [CdkDrag, ModelingReorderDirective, ModelingReorderHandleDirective],
  template: `
    <div [appModelingReorder]="names()" (reordered)="reordered.emit($event)">
      @for (name of names(); track name) {
        <div cdkDrag [cdkDragData]="name" class="component-row">
          <button type="button" [appModelingReorderHandle]="name">
            <i class="ph ph-dots-six-vertical" aria-hidden="true"></i>
          </button>
          <span>{{ name }}</span>
        </div>
      }
    </div>
  `,
  styleUrl: './modeling-component-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModelingComponentListComponent {
  readonly names = input<string[]>([]);
  readonly reordered = output<ModelingReorder>();
}
