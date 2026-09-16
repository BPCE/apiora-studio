import { describe, expect, it } from 'vitest';

import {
  MODELING_PARAMETER_LOCATION_OPTIONS,
  MODELING_PARAMETER_LOCATIONS,
  createEmptyModelingParameter,
  createEmptyModelingParametersDoc,
  ensureModelingParametersFromPathTemplates,
  normalizeModelingParameter,
} from './modeling-parameters';

describe('modeling-parameters', () => {
  it('exposes stable location options for the parameter modal', () => {
    expect(MODELING_PARAMETER_LOCATIONS).toEqual(['query', 'path', 'header']);
    expect(MODELING_PARAMETER_LOCATION_OPTIONS.map((option) => option.value)).toEqual(
      MODELING_PARAMETER_LOCATIONS,
    );
  });

  it('normalizes invalid parameter locations to query', () => {
    const parameter = normalizeModelingParameter({
      ...createEmptyModelingParameter(),
      in: 'cookie' as never,
    });

    expect(parameter.in).toBe('query');
  });

  it('keeps path and header locations', () => {
    expect(
      normalizeModelingParameter({
        ...createEmptyModelingParameter(),
        in: 'path',
      }).in,
    ).toBe('path');

    expect(
      normalizeModelingParameter({
        ...createEmptyModelingParameter(),
        in: 'header',
      }).in,
    ).toBe('header');
  });

  it('adds missing path parameters from OpenAPI path templates', () => {
    const doc = ensureModelingParametersFromPathTemplates(
      createEmptyModelingParametersDoc(),
      {
        '/users/{userId}': {
          get: { summary: 'Get user' },
        },
      },
    );

    expect(doc.parameters).toEqual([
      expect.objectContaining({
        name: 'userId',
        in: 'path',
        required: true,
        type: 'string',
      }),
    ]);
  });

  it('removes path parameters that are no longer in any template', () => {
    const current = ensureModelingParametersFromPathTemplates(
      createEmptyModelingParametersDoc(),
      {
        '/users/{userId}': {
          get: { summary: 'Get user' },
        },
      },
    );
    const next = ensureModelingParametersFromPathTemplates(current, {
      '/users': {
        get: { summary: 'Get user' },
      },
    });

    expect(next.parameters).toEqual([]);
  });
});
