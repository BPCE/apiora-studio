import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { EmptyStateComponent, SpinnerComponent } from '@apiora/angular-ui';
import { catchError, forkJoin, map, of, switchMap } from 'rxjs';

import type { Project, ProjectLintResponse, Ruleset } from '@apiora/contracts';
import { AuthService } from '../../../../core/auth/services/auth.service';
import { readWorkspaceLabel } from '../../../../core/auth/utils/jwt-workspace';
import {
  partitionRulesetOptions,
  platformDefaultRuleset,
} from '../../../../core/rulesets/partition-ruleset-options';
import { RulesetsApiService } from '../../../../core/rulesets/rulesets-api.service';
import { ProjectLintNavigationService } from '../../../projects/services/project-lint-navigation.service';
import { ProjectsService } from '../../../projects/services/projects.service';
import { WorkspaceShellComponent } from '../../layout/workspace-shell.component';
import { formatWorkspaceLintSummary } from './format-workspace-lint-summary.util';
import { formatProjectCardTitle } from '../../../projects/utils/project-format';

export type WorkspaceLinterProjectRow = {
  project: Project;
  lint: ProjectLintResponse | null;
};

@Component({
  selector: 'app-workspace-linter-page',
  standalone: true,
  imports: [WorkspaceShellComponent, EmptyStateComponent, SpinnerComponent],
  templateUrl: './workspace-linter.page.html',
  styleUrl: './workspace-linter.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspaceLinterPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly projectsService = inject(ProjectsService);
  private readonly rulesetsApi = inject(RulesetsApiService);
  private readonly lintNavigation = inject(ProjectLintNavigationService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly loading = signal(true);
  protected readonly loadFailed = signal(false);
  protected readonly rows = signal<WorkspaceLinterProjectRow[]>([]);
  protected readonly rulesets = signal<Ruleset[]>([]);
  protected readonly savingProjectId = signal<string | null>(null);
  protected readonly rulesetError = signal<string | null>(null);

  protected readonly workspaceLabel = computed(() => {
    const token = this.auth.token();
    return token ? readWorkspaceLabel(token) : 'Workspace';
  });

  protected readonly partitionedRulesets = computed(() =>
    partitionRulesetOptions(this.rulesets()),
  );

  protected readonly platformDefault = computed(() =>
    platformDefaultRuleset(this.rulesets()),
  );

  protected formatProjectCardTitle = formatProjectCardTitle;

  ngOnInit(): void {
    this.loadRows();
  }

  protected openOasCheck(): void {
    void this.router.navigateByUrl('/workspace/oas/check');
  }

  protected openProjectLinter(row: WorkspaceLinterProjectRow): void {
    this.lintNavigation.openProjectLinter(row.project.id, row.project.currentStep);
  }

  protected lintSummary(row: WorkspaceLinterProjectRow): string {
    return formatWorkspaceLintSummary(row.lint);
  }

  protected lintCounts(row: WorkspaceLinterProjectRow): { error: number; warn: number } | null {
    if (!row.lint?.lintedAt) {
      return null;
    }
    const { error, warn } = row.lint.summary;
    if (error === 0 && warn === 0) {
      return null;
    }
    return { error, warn };
  }

  protected itemTone(row: WorkspaceLinterProjectRow): 'error' | 'warn' | 'ok' | 'pending' {
    if (!row.lint?.lintedAt) {
      return 'pending';
    }
    if (row.lint.summary.error > 0) {
      return 'error';
    }
    if (row.lint.summary.warn > 0) {
      return 'warn';
    }
    return 'ok';
  }

  protected itemIcon(row: WorkspaceLinterProjectRow): string {
    switch (this.itemTone(row)) {
      case 'error':
        return 'ph-warning-circle';
      case 'warn':
        return 'ph-warning';
      case 'ok':
        return 'ph-check-circle';
      default:
        return 'ph-hourglass';
    }
  }

  protected rulesetSelectValue(row: WorkspaceLinterProjectRow): string {
    return row.project.activeRulesetId ?? '';
  }

  protected onRulesetChange(row: WorkspaceLinterProjectRow, event: Event): void {
    const select = event.target as HTMLSelectElement;
    const nextId = select.value === '' ? null : select.value;
    const currentId = row.project.activeRulesetId ?? null;
    if (nextId === currentId) {
      return;
    }

    this.savingProjectId.set(row.project.id);
    this.rulesetError.set(null);

    this.projectsService
      .update(row.project.id, { activeRulesetId: nextId })
      .pipe(
        switchMap((project) =>
          this.projectsService.getLint(project.id).pipe(
            map((lint) => ({ project, lint })),
            catchError(() => of({ project, lint: row.lint })),
          ),
        ),
        catchError(() => {
          this.rulesetError.set('Unable to update ruleset. Try again.');
          select.value = this.rulesetSelectValue(row);
          return of(null);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((updated) => {
        this.savingProjectId.set(null);
        if (!updated) {
          return;
        }
        this.rows.update((current) =>
          current.map((entry) =>
            entry.project.id === updated.project.id
              ? { project: updated.project, lint: updated.lint }
              : entry,
          ),
        );
      });
  }

  private loadRows(): void {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.rulesetError.set(null);

    forkJoin({
      projects: this.projectsService.list(),
      rulesets: this.rulesetsApi.listWorkspace().pipe(
        map((response) => response.items),
        catchError(() => of([] as Ruleset[])),
      ),
    })
      .pipe(
        switchMap(({ projects, rulesets }) => {
          this.rulesets.set(rulesets);
          if (projects.items.length === 0) {
            return of([] as WorkspaceLinterProjectRow[]);
          }

          return forkJoin(
            projects.items.map((project) =>
              this.projectsService.getLint(project.id).pipe(
                map((lint) => ({ project, lint })),
                catchError(() => of({ project, lint: null })),
              ),
            ),
          );
        }),
        catchError(() => {
          this.loadFailed.set(true);
          return of([] as WorkspaceLinterProjectRow[]);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((rows) => {
        this.rows.set(rows);
        this.loading.set(false);
      });
  }
}
