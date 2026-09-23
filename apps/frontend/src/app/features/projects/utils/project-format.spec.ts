import { describe, expect, it } from 'vitest';

import {
  formatProjectCardTitle,
  formatProjectCardVersion,
  formatProjectStep,
  formatProjectSpecLabel,
  formatProjectTypeLabel,
  formatProjectUpdatedDate,
  matchesProjectVersionFilter,
  projectSearchHaystack,
  projectStepRouteSegment,
} from './project-format';

describe('project-format', () => {
  it('formats project step labels', () => {
    expect(formatProjectStep('info')).toBe('Info');
    expect(formatProjectStep('endpoints')).toBe('Endpoints');
  });

  it('maps current step to an implemented editor route', () => {
    expect(projectStepRouteSegment('paths')).toBe('paths');
    expect(projectStepRouteSegment('needs')).toBe('needs');
    expect(projectStepRouteSegment('modeling')).toBe('modeling');
    expect(projectStepRouteSegment('security')).toBe('security');
    expect(projectStepRouteSegment('endpoints')).toBe('endpoints');
  });

  it('formats project type labels', () => {
    expect(formatProjectTypeLabel('rest')).toBe('REST');
    expect(formatProjectTypeLabel('asyncapi')).toBe('AsyncAPI');
  });

  it('formats spec dialect labels as OAS plus major.minor, without the patch', () => {
    expect(formatProjectSpecLabel('3.0.3')).toBe('OAS 3.0');
    expect(formatProjectSpecLabel('3.0.4')).toBe('OAS 3.0');
    expect(formatProjectSpecLabel('3.1.0')).toBe('OAS 3.1');
    expect(formatProjectSpecLabel('2.0')).toBe('OAS 2.0');
  });

  it('shows Untitled when the project name is empty', () => {
    expect(formatProjectCardTitle('test')).toBe('test');
    expect(formatProjectCardTitle('   ')).toBe('Untitled');
    expect(formatProjectCardTitle('')).toBe('Untitled');
  });

  it('omits the card version when document version is empty', () => {
    expect(formatProjectCardVersion('1.0.0')).toBe('v1.0.0');
    expect(formatProjectCardVersion('')).toBe('');
  });

  it('matches version filters by document major version', () => {
    expect(matchesProjectVersionFilter('2.1.0', 'v2')).toBe(true);
    expect(matchesProjectVersionFilter('1.0.0', 'v2')).toBe(false);
    expect(matchesProjectVersionFilter('3.0.0', '')).toBe(true);
  });

  it('builds a searchable haystack from project fields', () => {
    expect(
      projectSearchHaystack({
        id: 'p1',
        workspaceId: 'w1',
        title: 'Customer API',
        slug: 'customer-api',
        description: 'Customer data',
        projectType: 'rest',
        specFamily: 'openapi',
        specVersion: '3.0.3',
        documentVersion: '1.0.0',
        currentStep: 'info',
    activeRulesetId: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      }),
    ).toContain('customer api');
  });

  it('formats updated dates', () => {
    expect(formatProjectUpdatedDate('2026-03-20T00:00:00.000Z')).toMatch(/Mar/);
  });
});
