import { DestroyRef } from '@angular/core';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import type { Project } from '@apiora/contracts';
import type { ProjectsService } from '../services/projects.service';
import {
  scheduleSyncProjectCurrentStep,
  syncProjectCurrentStep,
} from './project-current-step.util';

const project = {
  id: 'project-1',
  currentStep: 'info',
    activeRulesetId: null,
} as Project;

describe('syncProjectCurrentStep', () => {
  it('skips PATCH when the step already matches', () => {
    const update = vi.fn();
    const service = { update } as unknown as ProjectsService;

    syncProjectCurrentStep(service, { ...project, currentStep: 'paths' }, 'paths').subscribe(
      (result) => {
        expect(result.currentStep).toBe('paths');
      },
    );

    expect(update).not.toHaveBeenCalled();
  });

  it('PATCHes currentStep when it differs', () => {
    const update = vi.fn(() => of({ ...project, currentStep: 'modeling' }));
    const service = { update } as unknown as ProjectsService;

    syncProjectCurrentStep(service, project, 'modeling').subscribe((result) => {
      expect(result.currentStep).toBe('modeling');
    });

    expect(update).toHaveBeenCalledWith('project-1', { currentStep: 'modeling' });
  });

  it('keeps the server step locally when PATCH fails', () => {
    const update = vi.fn(() => throwError(() => new Error('network')));
    const service = { update } as unknown as ProjectsService;

    syncProjectCurrentStep(service, project, 'needs').subscribe((result) => {
      expect(result.currentStep).toBe('info');
    });
  });
});

describe('scheduleSyncProjectCurrentStep', () => {
  it('invokes onSynced without blocking the caller', () => {
    const update = vi.fn(() => of({ ...project, currentStep: 'modeling' }));
    const service = { update } as unknown as ProjectsService;
    const onSynced = vi.fn();
    const destroyRef = { onDestroy: vi.fn() } as unknown as DestroyRef;

    scheduleSyncProjectCurrentStep(destroyRef, service, project, 'modeling', onSynced);

    expect(onSynced).toHaveBeenCalledWith(expect.objectContaining({ currentStep: 'modeling' }));
  });
});
