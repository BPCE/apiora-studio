import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { SpinnerComponent } from '@apiora/angular-ui';

const ROTATE_MS = 2200;
const DEFAULT_MESSAGES = ['Working…'] as const;

@Component({
  selector: 'app-busy-progress-overlay',
  standalone: true,
  imports: [SpinnerComponent],
  templateUrl: './busy-progress-overlay.component.html',
  styleUrl: './busy-progress-overlay.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BusyProgressOverlayComponent {
  private readonly destroyRef = inject(DestroyRef);

  readonly open = input(false);
  readonly title = input('Please wait');
  readonly lead = input('Please wait — navigation is disabled until this finishes.');
  readonly detail = input('');
  readonly messages = input<readonly string[]>(DEFAULT_MESSAGES);

  protected readonly statusMessage = signal<string>(DEFAULT_MESSAGES[0]);
  protected readonly statusKey = signal(0);

  private rotateTimer: ReturnType<typeof setInterval> | null = null;
  private messageIndex = 0;

  constructor() {
    effect(() => {
      if (this.open()) {
        // Track message list changes while open so large/small variants can swap mid-flight.
        this.messages();
        this.startRotation();
        document.body.style.overflow = 'hidden';
      } else {
        this.stopRotation();
        document.body.style.overflow = '';
      }
    });

    this.destroyRef.onDestroy(() => {
      this.stopRotation();
      document.body.style.overflow = '';
    });
  }

  private startRotation(): void {
    this.stopRotation();
    this.messageIndex = 0;
    const messages = this.resolveMessages();
    this.statusMessage.set(messages[0]);
    this.statusKey.update((k) => k + 1);

    this.rotateTimer = setInterval(() => {
      const msgs = this.resolveMessages();
      this.messageIndex = (this.messageIndex + 1) % msgs.length;
      this.statusMessage.set(msgs[this.messageIndex]!);
      this.statusKey.update((k) => k + 1);
    }, ROTATE_MS);
  }

  private stopRotation(): void {
    if (this.rotateTimer !== null) {
      clearInterval(this.rotateTimer);
      this.rotateTimer = null;
    }
  }

  private resolveMessages(): readonly string[] {
    const messages = this.messages();
    return messages.length > 0 ? messages : DEFAULT_MESSAGES;
  }
}
