import { Injectable, signal } from '@angular/core';

import type { ToastMessage, ToastOptions } from './toast.types';

let nextToastId = 0;

@Injectable({ providedIn: 'root' })
export class ToastService {
  readonly messages = signal<readonly ToastMessage[]>([]);

  show(message: string, options: ToastOptions = {}): string {
    const id = `apiora-toast-${++nextToastId}`;
    const toast: ToastMessage = {
      id,
      message,
      variant: options.variant ?? 'neutral',
      durationMs: options.durationMs ?? 4000,
    };
    this.messages.update((list) => [...list, toast]);
    if (toast.durationMs > 0) {
      window.setTimeout(() => this.dismiss(id), toast.durationMs);
    }
    return id;
  }

  dismiss(id: string): void {
    this.messages.update((list) => list.filter((t) => t.id !== id));
  }

  clear(): void {
    this.messages.set([]);
  }
}
