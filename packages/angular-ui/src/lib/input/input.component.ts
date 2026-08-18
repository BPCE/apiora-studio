import {
  ChangeDetectionStrategy,
  Component,
  computed,
  forwardRef,
  input,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import {
  ControlValueAccessor,
  NG_VALUE_ACCESSOR,
} from '@angular/forms';

import type { ControlSize } from '../types/control-size';

export type InputType = 'text' | 'email' | 'password' | 'search' | 'url' | 'number';
export type { ControlSize };

let nextId = 0;

@Component({
  selector: 'apiora-input',
  standalone: true,
  templateUrl: './input.component.html',
  styleUrl: './input.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => InputComponent),
      multi: true,
    },
  ],
  host: {
    class: 'apiora-input-host',
  },
})
export class InputComponent implements ControlValueAccessor {
  readonly inputId = input(`apiora-input-${++nextId}`, { alias: 'id' });
  readonly type = input<InputType>('text');
  readonly name = input<string>('');
  readonly placeholder = input('');
  readonly size = input<ControlSize>('md');
  readonly mono = input(false);
  readonly onDark = input(false);
  readonly explorerSearch = input(false);
  readonly hasLeadingIcon = input(false, { alias: 'leadingIcon' });
  readonly readonly = input(false);
  readonly required = input(false);
  readonly invalid = input(false);
  readonly autocomplete = input<string>('off');

  protected readonly value = signal('');
  protected readonly isDisabled = signal(false);
  protected readonly passwordVisible = signal(false);

  /** Whether this input is a password field that should expose a reveal toggle. */
  protected readonly isPassword = computed(() => this.type() === 'password');

  /** Effective input type: `text` while a password is revealed, otherwise the declared type. */
  protected readonly resolvedType = computed<InputType>(() =>
    this.isPassword() && this.passwordVisible() ? 'text' : this.type(),
  );

  private onChange: (value: string) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  writeValue(value: string | null): void {
    this.value.set(value ?? '');
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.isDisabled.set(isDisabled);
  }

  protected onInput(event: Event): void {
    const next = (event.target as HTMLInputElement).value;
    this.value.set(next);
    this.onChange(next);
  }

  protected onBlur(): void {
    this.onTouched();
  }

  /** Enter submits the nearest form when it has an enabled submit button. */
  protected onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || event.isComposing || event.repeat) {
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }
    if (!(event.target instanceof HTMLInputElement)) {
      return;
    }

    const form = event.target.form ?? event.target.closest('form');
    if (!form) {
      return;
    }

    const submitter = findEnabledSubmitter(form);
    if (!submitter) {
      return;
    }

    event.preventDefault();
    if (typeof form.requestSubmit === 'function') {
      form.requestSubmit(submitter);
      return;
    }
    submitter.click();
  }

  protected togglePasswordVisibility(): void {
    this.passwordVisible.update((visible) => !visible);
  }
}

function findEnabledSubmitter(
  form: HTMLFormElement,
): HTMLButtonElement | HTMLInputElement | undefined {
  const candidates = Array.from(
    document.querySelectorAll<HTMLButtonElement | HTMLInputElement>(
      'button[type="submit"], input[type="submit"]',
    ),
  );
  return candidates.find((element) => {
    if (element.disabled) {
      return false;
    }
    if (element.form === form) {
      return true;
    }
    return element.form == null && form.contains(element);
  });
}
