import { describe, expect, it } from 'vitest';

import {
  createEmptyModelingEndpointSchemaDoc,
  createEmptyModelingField,
  createEmptyModelingParameter,
  createNewModelingModel,
} from '@apiora/studio-spec';

import {
  cloneFieldsForTreePreview,
  endpointSchemaTypeClass,
  endpointSchemaTypeLabel,
  ensureUniqueModelIds,
  findModelIdByDeepLinkRef,
  modelTypeClass,
  nextNumericModelName,
  nextNumericParameterName,
  normalizedEndpointPath,
  routeLabelFromEndpointKey,
} from './project-modeling-display.util';

describe('project-modeling-display.util', () => {
  it('normalizes endpoint paths', () => {
    expect(normalizedEndpointPath('')).toBe('/');
    expect(normalizedEndpointPath('users')).toBe('/users');
    expect(normalizedEndpointPath('/users')).toBe('/users');
  });

  it('parses route labels from endpoint keys', () => {
    expect(routeLabelFromEndpointKey(null)).toBeNull();
    expect(routeLabelFromEndpointKey('POST:/pets/{id}')).toEqual({
      method: 'POST',
      path: '/pets/{id}',
    });
  });

  it('maps model and endpoint schema type classes', () => {
    expect(modelTypeClass('oneOf')).toBe('project-modeling__model-type--oneof');
    expect(modelTypeClass('unknown')).toBe('project-modeling__model-type--object');
    expect(
      endpointSchemaTypeClass({
        ...createEmptyModelingEndpointSchemaDoc(),
        sourceMode: 'ref',
        schemaRef: '#/components/schemas/User',
      }),
    ).toBe('project-modeling__model-type--model');
  });

  it('labels endpoint schema types from refs and inline types', () => {
    expect(endpointSchemaTypeLabel(null, undefined)).toBe('object');
    expect(
      endpointSchemaTypeLabel(
        {
          ...createEmptyModelingEndpointSchemaDoc(),
          sourceMode: 'ref',
          schemaRef: '#/components/schemas/User',
        },
        'User',
      ),
    ).toBe('User');
    expect(
      endpointSchemaTypeLabel(
        { ...createEmptyModelingEndpointSchemaDoc(), sourceMode: 'inline', type: 'array' },
        undefined,
      ),
    ).toBe('array');
  });

  it('clones fields expanded for tree preview', () => {
    const child = { ...createEmptyModelingField(), id: 'child', expanded: false };
    const parent = { ...createEmptyModelingField(), id: 'parent', expanded: false, children: [child] };
    const cloned = cloneFieldsForTreePreview([parent]);
    expect(cloned[0].expanded).toBe(true);
    expect(cloned[0].children?.[0].expanded).toBe(true);
    expect(cloned[0].children?.[0].id).toBe('child');
  });

  it('ensures unique model ids', () => {
    const first = createNewModelingModel('A');
    const duplicate = { ...createNewModelingModel('B'), id: first.id };
    const unique = ensureUniqueModelIds([first, duplicate]);
    expect(unique[0].id).toBe(first.id);
    expect(unique[1].id).not.toBe(first.id);
  });

  it('allocates the next numeric model and parameter names', () => {
    expect(nextNumericModelName([])).toBe('Model1');
    expect(nextNumericModelName([createNewModelingModel('Model2')])).toBe('Model3');
    expect(nextNumericParameterName([])).toBe('param1');
    expect(
      nextNumericParameterName([{ ...createEmptyModelingParameter(), name: 'param4' }]),
    ).toBe('param5');
  });

  it('finds models from deep-link schema refs', () => {
    const model = createNewModelingModel('Pet');
    expect(findModelIdByDeepLinkRef([model], '#/components/schemas/Pet')).toBe(model.id);
    expect(findModelIdByDeepLinkRef([model], '#/components/schemas/Missing')).toBeNull();
  });
});
