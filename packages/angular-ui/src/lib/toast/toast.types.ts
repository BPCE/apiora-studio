import type { BadgeVariant } from '../badge/badge.component';

export interface ToastMessage {
  id: string;
  message: string;
  variant: BadgeVariant;
  durationMs: number;
}

export interface ToastOptions {
  variant?: BadgeVariant;
  durationMs?: number;
}
