import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';

import type { ModelingParameter, ModelingParameterPrimitiveType } from '@apiora/studio-spec';

import { MODELING_PARAMETER_TYPE_MENU_ITEMS } from '../modeling-type-menu/modeling-type-menu.data';
import { ModelingTypeMenuService } from '../modeling-type-menu/modeling-type-menu.service';
import { ModelingFieldDetailModalService } from '../modeling-field-detail-modal/modeling-field-detail-modal.service';

export type ModelingParameterChange = { id: string; patch: Partial<ModelingParameter> };

@Component({
  selector: 'app-modeling-parameter-editor',
  standalone: true,
  templateUrl: './modeling-parameter-editor.component.html',
  styleUrl: './modeling-parameter-editor.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModelingParameterEditorComponent {
  private readonly typeMenu = inject(ModelingTypeMenuService);
  private readonly detailModal = inject(ModelingFieldDetailModalService);

  readonly parameter = input.required<ModelingParameter>();

  readonly parameterChange = output<ModelingParameterChange>();

  protected typeClass(): string {
    const type = this.parameter().type;
    const map: Record<string, string> = {
      string: 'parameter-editor__type--string',
      integer: 'parameter-editor__type--integer',
      number: 'parameter-editor__type--number',
      boolean: 'parameter-editor__type--boolean',
    };
    return map[type] ?? 'parameter-editor__type--string';
  }

  protected updateName(name: string): void {
    this.parameterChange.emit({ id: this.parameter().id, patch: { name } });
  }

  protected toggleRequired(): void {
    this.parameterChange.emit({
      id: this.parameter().id,
      patch: { required: !this.parameter().required },
    });
  }

  protected openTypeMenu(event: MouseEvent): void {
    event.stopPropagation();
    const anchor = event.currentTarget;
    if (!(anchor instanceof HTMLElement)) {
      return;
    }

    this.typeMenu.open(anchor, MODELING_PARAMETER_TYPE_MENU_ITEMS, 'model', (type) => {
      const current = this.parameter();
      const patch: Partial<ModelingParameter> = {
        type: type as ModelingParameterPrimitiveType,
      };
      if (current.type !== type && current.format.trim()) {
        patch.format = '';
      }
      this.parameterChange.emit({
        id: current.id,
        patch,
      });
    });
  }

  protected openDetailModal(event: MouseEvent): void {
    event.stopPropagation();
    event.preventDefault();
    const parameter = this.parameter();
    const parameterId = parameter.id;
    this.detailModal.openParameter(parameter, (patch) => {
      this.parameterChange.emit({ id: parameterId, patch });
    });
  }
}
