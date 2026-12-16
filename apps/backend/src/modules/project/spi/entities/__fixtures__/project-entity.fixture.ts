import type { ProjectEntity } from '../project.entity';

export function buildProjectEntity(
  overrides: Partial<ProjectEntity> = {},
): ProjectEntity {
  return {
    id: '488870b5-0f9f-4aca-9c65-eb5d96b235cf',
    workspaceId: 'c757faef-c973-4fc0-9ff2-f7f13fed3324',
    specRevision: 0n,
    title: 'Customer Management API',
    slug: 'customer-management-api',
    description: '',
    projectType: 'rest',
    specFamily: 'openapi',
    specVersion: '3.0.3',
    documentVersion: '1.0.0',
    currentStep: 'info',
    activeRulesetId: null,
    createdAt: new Date('2026-05-20T10:00:00.000Z'),
    updatedAt: new Date('2026-05-20T10:00:00.000Z'),
    ...overrides,
  };
}
