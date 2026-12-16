import type { DestroyRef } from '@angular/core';
import { catchError, EMPTY, of, Subject, tap, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { bindProjectSpecUnloadGuard, createSerialPersist } from './project-spec-save.queue';

function fakeDestroyRef(): DestroyRef {
  return {
    onDestroy: () => () => undefined,
  } as unknown as DestroyRef;
}

describe('createSerialPersist', () => {
  it('ignores blank saves and passes block scalar whitespace through unchanged', () => {
    const persist = vi.fn(() => of(null));
    const queue = createSerialPersist(fakeDestroyRef(), persist);
    const source = 'x-note: |+\r\n  last  \r\n\r\n';
    queue.enqueue('  \n');
    queue.enqueue(source);
    expect(persist).toHaveBeenCalledExactlyOnceWith(source);
  });

  it('runs persist calls in enqueue order and stays busy until the queue drains', () => {
    const order: string[] = [];
    const firstDone = new Subject<void>();
    let calls = 0;

    const queue = createSerialPersist(fakeDestroyRef(), (yaml) => {
      calls += 1;
      if (calls === 1) {
        return firstDone.pipe(
          tap(() => {
            order.push(yaml);
          }),
        );
      }
      order.push(yaml);
      return of(null);
    });

    queue.enqueue('first');
    queue.enqueue('second');
    expect(queue.isBusy()).toBe(true);
    expect(order).toEqual([]);

    firstDone.next();
    firstDone.complete();

    expect(order).toEqual(['first', 'second']);
    expect(queue.isBusy()).toBe(false);
  });

  it('skips blank yaml without leaving the queue busy', () => {
    const persist = vi.fn(() => of(null));
    const queue = createSerialPersist(fakeDestroyRef(), persist);
    queue.enqueue('   ');
    expect(persist).not.toHaveBeenCalled();
    expect(queue.isBusy()).toBe(false);
  });

  it('drains after persist errors when the persist observable completes', () => {
    const persist = vi.fn(() =>
      throwError(() => new Error('network')).pipe(catchError(() => EMPTY)),
    );
    const queue = createSerialPersist(fakeDestroyRef(), persist);

    queue.enqueue('first');
    queue.enqueue('second');

    expect(persist).toHaveBeenCalledTimes(2);
    expect(persist).toHaveBeenNthCalledWith(1, 'first');
    expect(persist).toHaveBeenNthCalledWith(2, 'second');
    expect(queue.isBusy()).toBe(false);
  });
});

describe('bindProjectSpecUnloadGuard', () => {
  it('warns on beforeunload while dirty and unregisters on destroy', () => {
    const destroyCallbacks: Array<() => void> = [];
    const destroyRef = {
      onDestroy: (callback: () => void) => {
        destroyCallbacks.push(callback);
        return () => undefined;
      },
    } as unknown as DestroyRef;

    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    bindProjectSpecUnloadGuard(destroyRef, () => true);

    expect(add).toHaveBeenCalledWith('beforeunload', expect.any(Function));
    destroyCallbacks[0]?.();
    expect(remove).toHaveBeenCalledWith('beforeunload', expect.any(Function));

    add.mockRestore();
    remove.mockRestore();
  });
});
