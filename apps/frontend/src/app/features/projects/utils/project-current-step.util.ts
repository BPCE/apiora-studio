import { DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { Project, ProjectStep } from '@apiora/contracts';
import { catchError, Observable, of } from 'rxjs';

import type { ProjectsService } from '../services/projects.service';

/** Persists the UX resume pointer when the user opens a journey step. */
export function syncProjectCurrentStep(
  projectsService: ProjectsService,
  project: Project,
  step: ProjectStep,
): Observable<Project> {
  if (project.currentStep === step) {
    return of(project);
  }

  return projectsService.update(project.id, { currentStep: step }).pipe(
    catchError(() => of(project)),
  );
}

/** Non-blocking resume pointer sync: never delays step page rendering. */
export function scheduleSyncProjectCurrentStep(
  destroyRef: DestroyRef,
  projectsService: ProjectsService,
  project: Project,
  step: ProjectStep,
  onSynced: (project: Project) => void,
): void {
  syncProjectCurrentStep(projectsService, project, step)
    .pipe(takeUntilDestroyed(destroyRef))
    .subscribe(onSynced);
}
