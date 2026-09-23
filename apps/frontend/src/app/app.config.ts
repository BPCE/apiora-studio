import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
  provideZonelessChangeDetection,
} from '@angular/core';
import { provideRouter } from '@angular/router';

import { routes } from './app.routes';
import { adminAuthInterceptor } from './core/admin-auth/interceptors/admin-auth.interceptor';
import { authInterceptor } from './core/auth/interceptors/auth.interceptor';
import { RuntimeConfigService } from './core/config/runtime-config.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZonelessChangeDetection(),
    provideRouter(routes),
    provideHttpClient(withInterceptors([adminAuthInterceptor, authInterceptor])),
    provideAppInitializer(() => inject(RuntimeConfigService).load()),
  ],
};
