import { HttpErrorResponse } from '@angular/common/http';

export type AdminDeleteConfirmField = 'name' | 'title';

export const adminDeleteHint = (
  matched: boolean,
  field: AdminDeleteConfirmField = 'name',
): string => {
  if (matched) {
    return field === 'title'
      ? 'Title matches. You can delete.'
      : 'Name matches. You can delete.';
  }

  return field === 'title'
    ? 'Type the exact title to enable deletion.'
    : 'Type the exact name to enable deletion.';
};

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
