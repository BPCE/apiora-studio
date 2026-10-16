import { Injectable, Logger } from '@nestjs/common';

import type { OnModuleDestroy } from '@nestjs/common';

import { RunProjectLintUseCase } from '../use-cases/run-project-lint.use-case';

/** Coalesce rapid PUT /spec saves before Spectral starts. */
const LINT_DEBOUNCE_MS = 1_500;

/** Cap parallel Spectral workers so one pod is not overwhelmed. */
const MAX_CONCURRENT_LINTS = 2;

@Injectable()
export class ProjectLintSchedulerService implements OnModuleDestroy {
  private readonly logger = new Logger(ProjectLintSchedulerService.name);
  private readonly timers = new Map<string, NodeJS.Timeout>();
  /** Latest workspaceId waiting for a free Spectral slot (deduped by projectId). */
  private readonly pending = new Map<string, string>();
  private readonly running = new Set<string>();
  private readonly inflight = new Set<Promise<void>>();
  private active = 0;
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
        this.enqueue(workspaceId, projectId);
      }, LINT_DEBOUNCE_MS),
    );
  }

  async onModuleDestroy(): Promise<void> {
    this.shuttingDown = true;

    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
    this.pending.clear();

    await Promise.allSettled([...this.inflight]);
    await new Promise<void>((resolve) => {
      setImmediate(resolve);
    });
    await Promise.allSettled([...this.inflight]);
  }

  private enqueue(workspaceId: string, projectId: string): void {
    this.pending.set(projectId, workspaceId);
    this.pump();
  }

  private pump(): void {
    while (
      !this.shuttingDown &&
      this.active < MAX_CONCURRENT_LINTS &&
      this.pending.size > 0
    ) {
      const next = this.takeNextIdlePending();
      if (!next) {
        break;
      }

      this.active += 1;
      this.running.add(next.projectId);
      const task = this.executeLint(next.workspaceId, next.projectId).finally(
        () => {
          this.running.delete(next.projectId);
          this.active -= 1;
          this.inflight.delete(task);
          this.pump();
        },
      );
      this.inflight.add(task);
    }
  }

  private takeNextIdlePending(): {
    projectId: string;
    workspaceId: string;
  } | null {
    for (const [projectId, workspaceId] of this.pending) {
      if (this.running.has(projectId)) {
        continue;
      }
      this.pending.delete(projectId);
      return { projectId, workspaceId };
    }
    return null;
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
