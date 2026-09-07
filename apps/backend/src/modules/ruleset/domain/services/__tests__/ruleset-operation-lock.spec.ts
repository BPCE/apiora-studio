import { withRulesetOperationLock } from '@modules/ruleset/domain/services/ruleset-operation-lock';

describe('[UNIT] withRulesetOperationLock', () => {
  it('serializes operations for the same ruleset', async () => {
    let releaseFirst: () => void = () => undefined;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let markFirstStarted: () => void = () => undefined;
    const firstStarted = new Promise<void>((resolve) => {
      markFirstStarted = resolve;
    });
    const calls: string[] = [];

    const first = withRulesetOperationLock('ruleset-id', async () => {
      calls.push('first:start');
      markFirstStarted();
      await firstGate;
      calls.push('first:end');
    });
    const second = withRulesetOperationLock('ruleset-id', () => {
      calls.push('second');
      return Promise.resolve();
    });

    await firstStarted;
    expect(calls).toEqual(['first:start']);

    releaseFirst();
    await Promise.all([first, second]);
    expect(calls).toEqual(['first:start', 'first:end', 'second']);
  });

  it('does not block operations for different rulesets', async () => {
    let releaseFirst: () => void = () => undefined;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const calls: string[] = [];

    const first = withRulesetOperationLock('ruleset-a', async () => {
      await firstGate;
    });
    const second = withRulesetOperationLock('ruleset-b', () => {
      calls.push('second');
      return Promise.resolve();
    });

    await second;
    expect(calls).toEqual(['second']);
    releaseFirst();
    await first;
  });
});
