import type { ProjectStep } from '@apiora/contracts';

export interface ProjectStepNavItem {
  id: ProjectStep;
  label: string;
}

export const PROJECT_STEP_NAV: ProjectStepNavItem[] = [
  { id: 'info', label: 'Info' },
  { id: 'needs', label: 'Needs' },
  { id: 'paths', label: 'Paths' },
  { id: 'modeling', label: 'Modeling' },
  { id: 'security', label: 'Security' },
  { id: 'endpoints', label: 'Endpoints' },
];
