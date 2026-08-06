import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  HostListener,
  inject,
  Injector,
  viewChild,
} from '@angular/core';

import { filterSchemaRefCatalog } from './modeling-schema-ref-picker.data';
import { ModelingSchemaRefPickerService } from './modeling-schema-ref-picker.service';

@Component({
  selector: 'app-modeling-schema-ref-picker',
  standalone: true,
  templateUrl: './modeling-schema-ref-picker.component.html',
  styleUrl: './modeling-schema-ref-picker.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModelingSchemaRefPickerComponent {
  protected readonly picker = inject(ModelingSchemaRefPickerService);
  private readonly injector = inject(Injector);
  private readonly pasteInput = viewChild<ElementRef<HTMLInputElement>>('pasteInput');

  protected readonly pickerOpen = computed(() => this.picker.state().open);

  protected readonly filteredCatalog = computed(() => {
    const state = this.picker.state();
    if (!state.open) {
      return [];
    }
    return filterSchemaRefCatalog(this.picker.catalog(), state.searchQuery);
  });

  constructor() {
    effect(() => {
      if (!this.pickerOpen()) {
        return;
      }

      afterNextRender(
        () => {
          const input = this.pasteInput()?.nativeElement;
          if (!input) {
            return;
          }
          input.focus();
          input.select();
        },
        { injector: this.injector },
      );
    });
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.picker.state().open) {
      this.picker.cancel();
    }
  }

  protected onPasteInput(value: string): void {
    this.picker.updatePasteValue(value);
  }

  protected onSearchInput(value: string): void {
    this.picker.updateSearchQuery(value);
  }

  protected selectFromList(ref: string): void {
    this.picker.selectFromList(ref);
    const input = this.pasteInput()?.nativeElement;
    if (!input) {
      return;
    }
    const length = ref.length;
    input.focus();
    input.setSelectionRange(length, length);
  }

  protected apply(): void {
    this.picker.apply();
  }

  protected cancel(): void {
    this.picker.cancel();
  }
}
