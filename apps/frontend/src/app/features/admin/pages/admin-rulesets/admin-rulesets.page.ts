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
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  EmptyStateComponent,
  FieldComponent,
  InputComponent,
  TextareaComponent,
} from '@apiora/angular-ui';

import { RulesetsCatalogService } from '../../../../core/rulesets/rulesets-catalog.service';
import {
  RULESET_CONTENT_MAX_CHARS,
  RULESET_DESCRIPTION_MAX,
  RULESET_NAME_MAX,
  type Ruleset,
} from '../../../../core/rulesets/ruleset.types';

@Component({
  selector: 'app-admin-rulesets-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    FieldComponent,
    InputComponent,
    TextareaComponent,
    EmptyStateComponent,
  ],
  templateUrl: './admin-rulesets.page.html',
  styleUrl: './admin-rulesets.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminRulesetsPage implements OnInit {
  private readonly catalog = inject(RulesetsCatalogService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly nameMax = RULESET_NAME_MAX;
  protected readonly descriptionMax = RULESET_DESCRIPTION_MAX;
  protected readonly contentMax = RULESET_CONTENT_MAX_CHARS;
  protected readonly showValidation = signal(false);
  protected readonly feedback = signal<{ text: string; ok: boolean } | null>(null);
  protected readonly editingId = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly deleteModalOpen = signal(false);
  protected readonly rulesetToDelete = signal<Ruleset | null>(null);

  protected readonly rulesets = this.catalog.rulesets;
  protected readonly isLoading = this.catalog.isLoading;
  protected readonly loadError = this.catalog.error;
  protected readonly isEditing = computed(() => this.editingId() !== null);

  protected readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(RULESET_NAME_MAX)],
    }),
    description: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(RULESET_DESCRIPTION_MAX)],
    }),
    content: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.maxLength(RULESET_CONTENT_MAX_CHARS),
      ],
    }),
  });

  ngOnInit(): void {
    this.catalog.ensureLoaded();
  }

  protected nameError(): string {
    if (!this.showValidation()) {
      return '';
    }
    const control = this.form.controls.name;
    if (control.hasError('required')) {
      return 'Name is required.';
    }
    if (control.hasError('maxlength')) {
      return `Max ${this.nameMax} characters.`;
    }
    return '';
  }

  protected contentError(): string {
    if (!this.showValidation()) {
      return '';
    }
    const control = this.form.controls.content;
    if (control.hasError('required')) {
      return 'YAML content is required.';
    }
    if (control.hasError('maxlength')) {
      return `Max ${this.contentMax} characters.`;
    }
    return '';
  }

  protected cancelEdit(): void {
    this.editingId.set(null);
    this.showValidation.set(false);
    this.form.reset({ name: '', description: '', content: '' });
  }

  protected startCreate(): void {
    this.cancelEdit();
  }

  protected edit(ruleset: Ruleset): void {
    this.feedback.set(null);
    this.editingId.set(ruleset.id);
    this.showValidation.set(false);
    this.catalog
      .loadDetail(ruleset.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((detail) => {
        if (!detail) {
          this.feedback.set({ text: 'Unable to load ruleset content.', ok: false });
          return;
        }
        this.form.setValue({
          name: detail.name,
          description: detail.description,
          content: detail.content,
        });
      });
  }

  protected submit(): void {
    this.showValidation.set(true);
    if (this.form.invalid || this.saving()) {
      return;
    }

    const value = this.form.getRawValue();
    this.saving.set(true);
    this.feedback.set(null);

    const request$ = this.editingId()
      ? this.catalog.update(this.editingId()!, value)
      : this.catalog.create(value);

    request$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((result) => {
      this.saving.set(false);
      if (!result.ok) {
        this.feedback.set({ text: result.message, ok: false });
        return;
      }
      this.feedback.set({
        text: this.editingId() ? 'Ruleset updated.' : 'Ruleset created.',
        ok: true,
      });
      this.cancelEdit();
    });
  }

  protected askDelete(ruleset: Ruleset): void {
    if (ruleset.isPlatformDefault) {
      this.feedback.set({
        text: 'The platform default ruleset cannot be deleted.',
        ok: false,
      });
      return;
    }
    this.rulesetToDelete.set(ruleset);
    this.deleteModalOpen.set(true);
  }

  protected closeDeleteModal(): void {
    this.deleteModalOpen.set(false);
    this.rulesetToDelete.set(null);
  }

  protected confirmDelete(): void {
    const target = this.rulesetToDelete();
    if (!target) {
      return;
    }
    this.catalog
      .delete(target.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          if (this.editingId() === target.id) {
            this.cancelEdit();
          }
          this.closeDeleteModal();
          this.feedback.set({ text: 'Ruleset deleted.', ok: true });
        },
        error: () => {
          this.feedback.set({ text: 'Unable to delete ruleset.', ok: false });
          this.closeDeleteModal();
        },
      });
  }
}
