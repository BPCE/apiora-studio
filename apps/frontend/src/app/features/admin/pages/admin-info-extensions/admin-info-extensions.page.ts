import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormArray, FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { EmptyStateComponent, SpinnerComponent, ToastService } from '@apiora/angular-ui';

import { InfoExtensionsCatalogService } from '../../../../core/info-extensions/info-extensions-catalog.service';
import type { InfoExtension } from '../../../../core/info-extensions/info-extension.types';
import {
  optionalExtensionKeyValidator,
  optionalExtensionValueValidator,
  projectInfoFieldError,
} from '../../../projects/utils/project-info-form.validators';
import { matchesAdminSearch } from '../../shared/admin-list-query.util';

@Component({
  selector: 'app-admin-info-extensions-page',
  standalone: true,
  imports: [ReactiveFormsModule, EmptyStateComponent, SpinnerComponent],
  templateUrl: './admin-info-extensions.page.html',
  styleUrl: './admin-info-extensions.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminInfoExtensionsPage implements OnInit {
  private readonly catalog = inject(InfoExtensionsCatalogService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  protected readonly isLoading = this.catalog.isLoading;
  protected readonly loadError = this.catalog.error;
  protected readonly savingIndex = signal<number | null>(null);
  protected readonly rowMessage = signal<{ index: number; text: string } | null>(null);
  private readonly formRevision = signal(0);
  protected readonly searchQuery = signal('');

  protected readonly form = this.fb.nonNullable.group({
    extensions: this.fb.nonNullable.array<FormGroup>([]),
  });

  protected readonly filteredExtensionIndexes = computed(() => {
    this.formRevision();
    const query = this.searchQuery();
    return this.extensions.controls
      .map((group, index) => ({ group, index }))
      .filter(({ group }) =>
        matchesAdminSearch(
          `${String(group.get('key')?.value ?? '')} ${String(group.get('value')?.value ?? '')}`,
          query,
        ),
      )
      .map(({ index }) => index);
  });

  ngOnInit(): void {
    this.catalog
      .reload()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((items) => this.setRows(items));
  }

  protected onSearchInput(event: Event): void {
    this.searchQuery.set((event.target as HTMLInputElement).value);
  }

  protected get extensions(): FormArray<FormGroup> {
    return this.form.controls.extensions;
  }

  protected extensionGroups(): FormGroup[] {
    this.formRevision();
    return this.extensions.controls;
  }

  protected addRow(): void {
    this.searchQuery.set('');
    this.extensions.push(this.createRow());
    this.formRevision.update((revision) => revision + 1);
  }

  protected removeRow(index: number): void {
    const id = String(this.extensions.at(index)?.get('id')?.value ?? '');
    if (!id) {
      this.extensions.removeAt(index);
      this.formRevision.update((revision) => revision + 1);
      return;
    }

    this.savingIndex.set(index);
    this.catalog
      .delete(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.extensions.removeAt(index);
          this.savingIndex.set(null);
          this.formRevision.update((revision) => revision + 1);
        },
        error: () => {
          this.savingIndex.set(null);
          this.toast.show('Could not delete extension.', { variant: 'danger' });
        },
      });
  }

  protected onRowBlur(index: number): void {
    const group = this.extensions.at(index);
    if (!group || group.get('pending')?.value) {
      return;
    }

    this.markControlTouched(group.get('key'));
    this.markControlTouched(group.get('value'));
    const key = String(group.get('key')?.value ?? '').trim();
    const value = String(group.get('value')?.value ?? '').trim();
    if (!key && !value) {
      return;
    }
    if (group.invalid) {
      this.rowMessage.set(null);
      return;
    }

    const id = String(group.get('id')?.value ?? '');
    const savedKey = String(group.get('savedKey')?.value ?? '');
    const savedValue = String(group.get('savedValue')?.value ?? '');
    if (id && key === savedKey && value === savedValue) {
      return;
    }

    group.patchValue({ pending: true }, { emitEvent: false });
    this.savingIndex.set(index);
    const request$ = id
      ? this.catalog.update(id, { key, value })
      : this.catalog.create({ key, value });

    request$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((result) => {
      group.patchValue({ pending: false }, { emitEvent: false });
      this.savingIndex.set(null);
      if (!result.ok) {
        this.rowMessage.set({ index, text: result.message });
        return;
      }

      group.patchValue(
        {
          id: result.item.id,
          key: result.item.key,
          value: result.item.value,
          savedKey: result.item.key,
          savedValue: result.item.value,
        },
        { emitEvent: false },
      );
      this.rowMessage.set(null);
    });
  }

  protected keyError(index: number): string {
    this.formRevision();
    return (
      this.rowServerError(index) ||
      projectInfoFieldError(this.extensions.at(index)?.get('key'), {
        extensionKey: 'Key must start with x- (e.g. x-vendor-tag).',
        extensionKeyRequired: 'Enter an extension key.',
      })
    );
  }

  protected keyInvalid(index: number): boolean {
    return Boolean(this.keyError(index));
  }

  protected valueError(index: number): string {
    this.formRevision();
    if (this.rowMessage()?.index === index) {
      return '';
    }
    return projectInfoFieldError(this.extensions.at(index)?.get('value'), {
      extensionValueRequired: 'Enter a value for this extension.',
      extensionJson: 'Enter valid JSON or plain text.',
    });
  }

  protected valueInvalid(index: number): boolean {
    return Boolean(this.valueError(index)) || this.rowMessage()?.index === index;
  }

  private rowServerError(index: number): string {
    const message = this.rowMessage();
    return message?.index === index ? message.text : '';
  }

  private setRows(items: InfoExtension[]): void {
    this.extensions.clear({ emitEvent: false });
    for (const item of items) {
      this.extensions.push(this.createRow(item), { emitEvent: false });
    }
    this.formRevision.update((revision) => revision + 1);
  }

  private createRow(extension?: InfoExtension): FormGroup {
    const group = this.fb.nonNullable.group({
      id: [extension?.id ?? ''],
      key: [extension?.key ?? '', optionalExtensionKeyValidator],
      value: [extension?.value ?? '', optionalExtensionValueValidator],
      savedKey: [extension?.key ?? ''],
      savedValue: [extension?.value ?? ''],
      pending: [false],
    });

    group.get('key')?.valueChanges.subscribe(() => {
      group.get('value')?.updateValueAndValidity({ emitEvent: false });
      this.formRevision.update((revision) => revision + 1);
    });
    group.get('value')?.valueChanges.subscribe(() => {
      group.get('key')?.updateValueAndValidity({ emitEvent: false });
      this.formRevision.update((revision) => revision + 1);
    });

    return group;
  }

  private markControlTouched(control: { markAsTouched(): void } | null | undefined): void {
    control?.markAsTouched();
    this.formRevision.update((revision) => revision + 1);
  }
}
