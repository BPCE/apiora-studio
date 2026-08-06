import { Injectable, computed, effect, signal } from '@angular/core';

export type ThemeMode = 'light' | 'dark';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly storageKey = 'apiora-theme';
  private readonly modeSig = signal<ThemeMode>('light');

  readonly mode = this.modeSig.asReadonly();
  readonly isDark = computed(() => this.modeSig() === 'dark');

  init(): void {
    const saved = localStorage.getItem(this.storageKey);
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    this.modeSig.set(saved === 'dark' || (!saved && prefersDark) ? 'dark' : 'light');

    effect(() => {
      const next = this.modeSig();
      document.documentElement.classList.toggle('dark', next === 'dark');
      localStorage.setItem(this.storageKey, next);
    });
  }

  toggle(): void {
    this.modeSig.update((current) => (current === 'dark' ? 'light' : 'dark'));
  }

  setMode(mode: ThemeMode): void {
    this.modeSig.set(mode);
  }
}
