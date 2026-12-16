import { describe, expect, it } from 'vitest';

import { createEmptyModelingEndpointSchemaDoc } from './modeling-endpoint-schema';
import { createEmptyModelingEndpointSchemasDoc } from './modeling-endpoint-schemas';
import { createEmptyModelingField } from './modeling';
import {
  clearModelingSchemaRefsInEndpointSchemasDoc,
  endpointSchemaRefResolves,
  modelingSchemaRefForName,
  reconcileOrphanModelingSchemaRefsInFields,
  reconcileUnresolvedModelingSchemaRefs,
  renameModelingSchemaRef,
  renameModelingSchemaRefsInEndpointSchemasDoc,
  renameModelingSchemaRefsInFields,
  schemaRefMatchesModelName,
  schemaRefMatchesPassthroughName,
} from './modeling-schema-ref';

describe('modeling-schema-ref', () => {
  it('builds and matches schema refs by model name', () => {
    expect(modelingSchemaRefForName('User')).toBe('#/components/schemas/User');
    expect(schemaRefMatchesModelName('#/components/schemas/Model1', 'Model1')).toBe(true);
    expect(schemaRefMatchesModelName('#/definitions/Model1', 'Model1')).toBe(true);
    expect(schemaRefMatchesModelName('#/components/schemas/Model1', 'User')).toBe(false);
  });

  it('renames schema refs in fields and endpoint docs', () => {
    const field = createEmptyModelingField();
    field.type = 'model';
    field.schemaRef = '#/components/schemas/Model1';

    expect(renameModelingSchemaRef(field.schemaRef, 'Model1', 'User')).toBe(
      '#/components/schemas/User',
    );
    expect(renameModelingSchemaRefsInFields([field], 'Model1', 'User')[0]?.schemaRef).toBe(
      '#/components/schemas/User',
    );

    const endpointDoc = createEmptyModelingEndpointSchemasDoc();
    endpointDoc.schemas['POST:/users'] = {
      ...createEmptyModelingEndpointSchemaDoc(),
      sourceMode: 'ref',
      schemaRef: '#/components/schemas/Model1',
    };

    const renamed = renameModelingSchemaRefsInEndpointSchemasDoc(endpointDoc, 'Model1', 'User');
    expect(renamed.schemas['POST:/users']?.schemaRef).toBe('#/components/schemas/User');
  });

  it('clears schema refs when a model is deleted', () => {
    const endpointDoc = createEmptyModelingEndpointSchemasDoc();
    endpointDoc.schemas['POST:/users'] = {
      ...createEmptyModelingEndpointSchemaDoc(),
      sourceMode: 'ref',
      schemaRef: '#/components/schemas/Model4',
    };

    const cleared = clearModelingSchemaRefsInEndpointSchemasDoc(endpointDoc, 'Model4');
    expect(cleared.schemas['POST:/users']).toMatchObject({
      sourceMode: 'inline',
      type: 'object',
      schemaRef: '',
      fields: [],
    });
  });

  it('preserves orphan endpoint refs on load', () => {
    const endpointDoc = createEmptyModelingEndpointSchemasDoc();
    endpointDoc.schemas['POST:/users'] = {
      ...createEmptyModelingEndpointSchemaDoc(),
      sourceMode: 'ref',
      schemaRef: '#/components/schemas/Model4',
    };

    const models = [
      { id: 'm1', name: 'Model1', type: 'object' as const, shared: false, fields: [], exemple: '' },
    ];
    const reconciled = reconcileUnresolvedModelingSchemaRefs(models, endpointDoc);
    expect(reconciled.schemas['POST:/users']).toMatchObject({
      sourceMode: 'ref',
      schemaRef: '#/components/schemas/Model4',
    });
  });

  it('keeps refs that resolve to passthrough OpenAPI schemas', () => {
    const field = createEmptyModelingField();
    field.type = 'model';
    field.schemaRef = '#/components/schemas/LegacyDto';

    const models = [
      { id: 'm1', name: 'User', type: 'object' as const, shared: false, fields: [], exemple: '' },
    ];
    const passthrough = ['LegacyDto'];

    expect(schemaRefMatchesPassthroughName(field.schemaRef, 'LegacyDto')).toBe(true);
    expect(endpointSchemaRefResolves(field.schemaRef, models, passthrough)).toBe(true);
    expect(
      reconcileOrphanModelingSchemaRefsInFields([field], models, passthrough)[0],
    ).toMatchObject({
      type: 'model',
      schemaRef: '#/components/schemas/LegacyDto',
    });

    const endpointDoc = createEmptyModelingEndpointSchemasDoc();
    endpointDoc.schemas['POST:/users'] = {
      ...createEmptyModelingEndpointSchemaDoc(),
      sourceMode: 'ref',
      schemaRef: '#/components/schemas/LegacyDto',
    };
    const reconciled = reconcileUnresolvedModelingSchemaRefs(models, endpointDoc, passthrough);
    expect(reconciled.schemas['POST:/users']?.schemaRef).toBe('#/components/schemas/LegacyDto');
  });
});
