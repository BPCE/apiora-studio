import { Injectable, Logger } from '@nestjs/common';

import type { OnModuleDestroy } from '@nestjs/common';

import { RunProjectLintUseCase } from '../use-cases/run-project-lint.use-case';

const LINT_DEBOUNCE_MS = 0;

@Injectable()
export class ProjectLintSchedulerService implements OnModuleDestroy {
  private readonly logger = new Logger(ProjectLintSchedulerService.name);
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly inflight = new Set<Promise<void>>();
  private shuttingDown = false;

  constructor(private readonly runProjectLintUseCase: RunProjectLintUseCase) {}

  schedule(workspaceId: string, projectId: string): void {
    if (this.shuttingDown) {
      return;
    }

    const existingTimer = this.timers.get(projectId);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }

    this.timers.set(
      projectId,
      setTimeout(() => {
        this.timers.delete(projectId);
        if (this.shuttingDown) {
          return;
        }
        void this.runLint(workspaceId, projectId);
      }, LINT_DEBOUNCE_MS),
    );
  }

  async onModuleDestroy(): Promise<void> {
    this.shuttingDown = true;

    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();

    await Promise.allSettled([...this.inflight]);
    // Drain timer callbacks that may already have been queued before clearTimeout.
    await new Promise<void>((resolve) => {
      setImmediate(resolve);
    });
    await Promise.allSettled([...this.inflight]);
  }

  private async runLint(workspaceId: string, projectId: string): Promise<void> {
    const task = this.executeLint(workspaceId, projectId);
    this.inflight.add(task);
    try {
      await task;
    } finally {
      this.inflight.delete(task);
    }
  }

  private async executeLint(
    workspaceId: string,
    projectId: string,
  ): Promise<void> {
    try {
      await this.runProjectLintUseCase.execute({ workspaceId, projectId });
    } catch (error) {
      this.logger.error(
        `Background lint failed for project ${projectId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
