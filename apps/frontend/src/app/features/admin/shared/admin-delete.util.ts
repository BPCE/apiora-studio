import { HttpErrorResponse } from '@angular/common/http';

export const resolveAdminDeleteError = (
  error: unknown,
  fallback = 'Unable to delete.',
): string => {
  if (error instanceof HttpErrorResponse) {
    if (typeof error.error?.message === 'string') {
      const message = error.error.message.trim();
      if (/still selected by/i.test(message)) {
        return `Cannot delete — ${message.charAt(0).toLowerCase()}${message.slice(1)}`;
      }
      return message;
    }
    if (error.status === 401) {
      return 'Session expired. Sign in again.';
    }
  }

  return fallback;
};
