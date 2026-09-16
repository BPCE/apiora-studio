import { DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { concatMap, EMPTY, finalize, Observable, Subject } from 'rxjs';

/**
 * Serializes spec PUTs so paste + debounced form saves cannot race last-write-wins.
 */
export function createSerialPersist(
  destroyRef: DestroyRef,
  persist: (yaml: string) => Observable<unknown>,
): { enqueue: (yaml: string) => void; isBusy: () => boolean } {
  let pending = 0;
  const requests = new Subject<string>();

  requests
    .pipe(
      concatMap((yaml) => {
        const content = yaml.trim();
        if (!content) {
          pending = Math.max(0, pending - 1);
          return EMPTY;
        }
        return persist(content).pipe(
          finalize(() => {
            pending = Math.max(0, pending - 1);
          }),
        );
      }),
      takeUntilDestroyed(destroyRef),
    )
    .subscribe();

  return {
    enqueue: (yaml) => {
      pending += 1;
      requests.next(yaml);
    },
    isBusy: () => pending > 0,
  };
}

/** Warn on refresh/close while a save is in flight or the session is ahead of disk. */
export function bindProjectSpecUnloadGuard(destroyRef: DestroyRef, isDirty: () => boolean): void {
  const onUnload = (event: BeforeUnloadEvent) => {
    if (!isDirty()) {
      return;
    }
    event.preventDefault();
    event.returnValue = '';
  };

  window.addEventListener('beforeunload', onUnload);
  destroyRef.onDestroy(() => {
    window.removeEventListener('beforeunload', onUnload);
  });
}
