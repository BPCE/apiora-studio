import type { Project, ProjectStep, ProjectType } from '@apiora/contracts';
import { specIdentityFromVersion } from '@apiora/studio-spec';

const STEP_LABELS: Record<ProjectStep, string> = {
  info: 'Info',
  needs: 'Needs',
  paths: 'Paths',
  modeling: 'Modeling',
  security: 'Security',
  endpoints: 'Endpoints',
};

const TYPE_LABELS: Record<ProjectType, string> = {
  rest: 'REST',
  asyncapi: 'AsyncAPI',
  arazzo: 'Arazzo',
};

export function formatProjectStep(step: ProjectStep): string {
  return STEP_LABELS[step] ?? step;
}

/** Route segment for project editor steps that exist in the Angular app. */
export function projectStepRouteSegment(
  step: ProjectStep,
): 'info' | 'needs' | 'paths' | 'modeling' | 'security' | 'endpoints' {
  if (
    step === 'needs' ||
    step === 'paths' ||
    step === 'modeling' ||
    step === 'security' ||
    step === 'endpoints'
  ) {
    return step;
  }
  return 'info';
}

export function formatProjectTypeLabel(type: ProjectType): string {
  return TYPE_LABELS[type] ?? type;
}

export function formatProjectSpecLabel(specVersion: string): string {
  const identity = specIdentityFromVersion(specVersion);
  const [major, minor] = identity.version.split('.');
  if (!major) {
    return `OAS ${identity.version}`;
  }

  return minor ? `OAS ${major}.${minor}` : `OAS ${major}`;
}

export function formatProjectCardTitle(title: string): string {
  return title.trim() || 'Untitled';
}

export function formatProjectCardVersion(documentVersion: string): string {
  const trimmed = documentVersion.trim();
  return trimmed ? `v${trimmed}` : '';
}

export function formatProjectUpdatedDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function matchesProjectVersionFilter(
  documentVersion: string,
  versionFilter: string,
): boolean {
  if (!versionFilter) {
    return true;
  }

  const major = documentVersion.split('.')[0] ?? '';
  return major === versionFilter.replace('v', '');
}

export function projectCardHoverClass(type: ProjectType): string {
  switch (type) {
    case 'asyncapi':
      return 'projects-list__card--asyncapi';
    case 'arazzo':
      return 'projects-list__card--arazzo';
    default:
      return 'projects-list__card--rest';
  }
}

export function projectTypeBadgeClass(type: ProjectType): string {
  switch (type) {
    case 'asyncapi':
      return 'projects-list__type-badge--asyncapi';
    case 'arazzo':
      return 'projects-list__type-badge--arazzo';
    default:
      return 'projects-list__type-badge--rest';
  }
}

export function projectSearchHaystack(project: Project): string {
  return [
    formatProjectCardTitle(project.title),
    project.title,
    project.description,
    project.slug,
  ]
    .join(' ')
    .toLowerCase();
}
