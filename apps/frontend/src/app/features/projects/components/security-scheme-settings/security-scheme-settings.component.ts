import { NgClass } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';

import type { SecuritySchemeForm } from '@apiora/studio-spec';

@Component({
  selector: 'app-security-scheme-settings',
  standalone: true,
  imports: [FormsModule, NgClass],
  templateUrl: './security-scheme-settings.component.html',
  styleUrl: './security-scheme-settings.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SecuritySchemeSettingsComponent {
  readonly scheme = input.required<SecuritySchemeForm>();
  readonly schemeIndex = input.required<number>();
  readonly lintControlClass = input<(fieldId: string) => string>(() => '');
  readonly schemeChange = output<Partial<SecuritySchemeForm>>();

  protected patch(partial: Partial<SecuritySchemeForm>): void {
    this.schemeChange.emit(partial);
  }

  protected fieldId(suffix: string): string {
    return `security-scheme-${this.schemeIndex()}-${suffix}`;
  }

  protected controlClass(suffix: string): string {
    return this.lintControlClass()(this.fieldId(suffix));
  }
}
