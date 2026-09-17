import { describe, expect, it } from 'vitest';

import {
  createEmptyModelingEndpointSchemasDoc,
} from '@apiora/studio-spec';

import { reconcileLoadedModelingSchemas } from './project-modeling-reconcile.util';

describe('project-modeling-reconcile.util', () => {
  it('returns passthrough schemas for the caller to set', () => {
    const result = reconcileLoadedModelingSchemas(
      {
        Pet: {
          type: 'object',
          properties: { id: { type: 'string' } },
        },
      },
      createEmptyModelingEndpointSchemasDoc(),
      createEmptyModelingEndpointSchemasDoc(),
      {},
    );

    expect(result.models.some((model) => model.name === 'Pet')).toBe(true);
    expect(result.passthroughSchemas).toEqual({});
  });

  it('keeps passthrough schemas that modeling cannot edit', () => {
    const result = reconcileLoadedModelingSchemas(
      {
        BinaryBlob: {
          type: 'string',
          format: 'binary',
        },
      },
      createEmptyModelingEndpointSchemasDoc(),
      createEmptyModelingEndpointSchemasDoc(),
      {},
    );

    expect(Object.keys(result.passthroughSchemas)).toContain('BinaryBlob');
  });
});
