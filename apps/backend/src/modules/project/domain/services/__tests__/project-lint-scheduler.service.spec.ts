import { mock, mockReset } from 'jest-mock-extended';

import type { MockProxy } from 'jest-mock-extended';

import { ProjectLintSchedulerService } from '../../../../../../test/support/legacy/project-lint-scheduler.service';

import type { RunProjectLintUseCase } from '../../../../../../test/support/legacy/run-project-lint.use-case';

describe('[UNIT] ProjectLintSchedulerService', () => {
  let service: ProjectLintSchedulerService;
  const runProjectLintUseCase: MockProxy<RunProjectLintUseCase> =
    mock<RunProjectLintUseCase>();
  const resolvers: Array<() => void> = [];

  beforeEach(() => {
    jest.useFakeTimers();
    mockReset(runProjectLintUseCase);
    resolvers.length = 0;
    runProjectLintUseCase.execute.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          resolvers.push(() => resolve(true));
        }),
    );
    service = new ProjectLintSchedulerService(runProjectLintUseCase);
  });

  afterEach(async () => {
    const destroyPromise = service.onModuleDestroy();
    while (resolvers.length > 0) {
      resolvers.shift()?.();
      await Promise.resolve();
    }
    await jest.runOnlyPendingTimersAsync();
    await destroyPromise;
    jest.useRealTimers();
  });

  it('debounces rapid schedule calls for the same project', async () => {
    service.schedule('ws-1', 'project-a');
    service.schedule('ws-1', 'project-a');
    service.schedule('ws-1', 'project-a');

    expect(runProjectLintUseCase.execute.mock.calls).toEqual([]);

    await jest.advanceTimersByTimeAsync(1_500);

    expect(runProjectLintUseCase.execute.mock.calls).toEqual([
      [{ workspaceId: 'ws-1', projectId: 'project-a' }],
    ]);
  });

  it('runs at most two Spectral jobs at a time', async () => {
    service.schedule('ws-1', 'project-a');
    service.schedule('ws-1', 'project-b');
    service.schedule('ws-1', 'project-c');

    await jest.advanceTimersByTimeAsync(1_500);

    expect(runProjectLintUseCase.execute.mock.calls).toHaveLength(2);

    resolvers[0]?.();
    await Promise.resolve();
    await Promise.resolve();

    expect(runProjectLintUseCase.execute.mock.calls).toHaveLength(3);
    expect(runProjectLintUseCase.execute.mock.calls[2]?.[0]).toEqual({
      workspaceId: 'ws-1',
      projectId: 'project-c',
    });
  });

  it('re-queues a project that is scheduled again while running', async () => {
    service.schedule('ws-1', 'project-a');
    await jest.advanceTimersByTimeAsync(1_500);
    expect(runProjectLintUseCase.execute.mock.calls).toHaveLength(1);

    service.schedule('ws-1', 'project-a');
    await jest.advanceTimersByTimeAsync(1_500);
    expect(runProjectLintUseCase.execute.mock.calls).toHaveLength(1);

    resolvers[0]?.();
    await Promise.resolve();
    await Promise.resolve();

    expect(runProjectLintUseCase.execute.mock.calls).toHaveLength(2);
    expect(runProjectLintUseCase.execute.mock.calls[1]?.[0]).toEqual({
      workspaceId: 'ws-1',
      projectId: 'project-a',
    });
  });
});
