import { ChangeDetectionStrategy, Component } from '@angular/core';

/** Minimal host app required by the Angular Storybook builder browserTarget. */
@Component({
  selector: 'story-root',
  standalone: true,
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StorybookHostComponent {}
