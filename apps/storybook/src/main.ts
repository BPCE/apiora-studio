import { provideZonelessChangeDetection } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';

import { StorybookHostComponent } from './storybook-host.component';

bootstrapApplication(StorybookHostComponent, {
  providers: [provideZonelessChangeDetection()],
}).catch((err: unknown) => {
  console.error(err);
});
