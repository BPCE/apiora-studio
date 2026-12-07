import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSpecSaveScheduler } from './project-spec-save.scheduler';

describe('bounded save scheduling', () => {
  afterEach(() => vi.useRealTimers());

  it.each([250, 600, 1000])('coalesces 100 notifications with a %i ms quiet window', (quietMs) => {
    vi.useFakeTimers();
    const commit = vi.fn();
    const scheduler = createSpecSaveScheduler(commit, { quietMs, maxWaitMs: 2500 });
    for (let index = 0; index < 100; index++) {
      scheduler.schedule();
      vi.advanceTimersByTime(10);
    }
    expect(commit).not.toHaveBeenCalled();
    vi.advanceTimersByTime(quietMs);
    expect(commit).toHaveBeenCalledTimes(1);
    expect(scheduler.isPending()).toBe(false);
  });

  it('forces persistence during continuous changes and starts a fresh bounded window', () => {
    vi.useFakeTimers();
    const commit = vi.fn();
    const scheduler = createSpecSaveScheduler(commit, { quietMs: 600, maxWaitMs: 2500 });
    for (let index = 0; index < 50; index++) {
      scheduler.schedule();
      vi.advanceTimersByTime(100);
    }
    expect(commit).toHaveBeenCalledTimes(2);
    expect(scheduler.isPending()).toBe(false);
  });

  it('flushes once for navigation/export and cancels all timers on teardown', () => {
    vi.useFakeTimers();
    const commit = vi.fn();
    const scheduler = createSpecSaveScheduler(commit, { quietMs: 600, maxWaitMs: 2500 });
    scheduler.schedule();
    scheduler.schedule();
    scheduler.flush();
    scheduler.flush();
    expect(commit).toHaveBeenCalledTimes(1);
    scheduler.schedule();
    scheduler.cancel();
    vi.runAllTimers();
    expect(commit).toHaveBeenCalledTimes(1);
  });
});
