import { describe, expect, it } from 'vitest';

import {
  createEmptyModelingEndpointSchemaDoc,
  createEmptyModelingEndpointSchemasDoc,
  createEmptyModelingField,
  createNewModelingModel,
  normalizeModelingField,
  type ModelingEndpointSchemaDoc,
} from '@apiora/studio-spec';

import {
  DEFAULT_SCHEMA_TREE_EXPANDED,
  findModelingFieldForDetailModal,
  isSchemaTreeExpandedForEditorKind,
  reconcileEndpointDocInlineFields,
  schemaTreeContextForEditorKind,
} from './project-modeling-detail-modal.util';

describe('project-modeling-detail-modal.util', () => {
  it('maps editor kinds to schema tree contexts', () => {
    expect(schemaTreeContextForEditorKind('model')).toBe('model');
    expect(schemaTreeContextForEditorKind('requestBody')).toBe('requestBody');
    expect(schemaTreeContextForEditorKind('response')).toBe('response');
    expect(schemaTreeContextForEditorKind('parameter')).toBeNull();
  });

  it('reads schema tree expansion per editor context', () => {
    const expanded = {
      ...DEFAULT_SCHEMA_TREE_EXPANDED,
      model: false,
      requestBody: true,
    };

    expect(isSchemaTreeExpandedForEditorKind('model', expanded)).toBe(false);
    expect(isSchemaTreeExpandedForEditorKind('requestBody', expanded)).toBe(true);
    expect(isSchemaTreeExpandedForEditorKind('parameter', expanded)).toBe(true);
  });

  it('finds endpoint inline fields when workspace models do not contain the id', () => {
    const field = normalizeModelingField({
      ...createEmptyModelingField(),
      id: 'endpoint-field-1',
      name: 'page',
    });
    const endpointSchema: ModelingEndpointSchemaDoc = {
      ...createEmptyModelingEndpointSchemaDoc(),
      sourceMode: 'inline',
      fields: [field],
    };

    const found = findModelingFieldForDetailModal(
      'endpoint-field-1',
      [createNewModelingModel()],
      'requestBody',
      endpointSchema,
    );

    expect(found?.name).toBe('page');
  });

  it('does not find endpoint fields when schema is ref mode', () => {
    const field = normalizeModelingField({
      ...createEmptyModelingField(),
      id: 'endpoint-field-1',
      name: 'page',
    });
    const endpointSchema: ModelingEndpointSchemaDoc = {
      ...createEmptyModelingEndpointSchemaDoc(),
      sourceMode: 'ref',
      schemaRef: '#/components/schemas/User',
      fields: [field],
    };

    expect(
      findModelingFieldForDetailModal(
        'endpoint-field-1',
        [createNewModelingModel()],
        'requestBody',
        endpointSchema,
      ),
    ).toBeNull();
  });

  it('preserves orphan model refs inside inline endpoint schemas', () => {
    const field = normalizeModelingField({
      ...createEmptyModelingField(),
      id: 'field-1',
      type: 'model',
      schemaRef: '#/components/schemas/Missing',
    });
    const doc = createEmptyModelingEndpointSchemasDoc();
    doc.schemas['GET:/users'] = {
      ...createEmptyModelingEndpointSchemaDoc(),
      sourceMode: 'inline',
      fields: [field],
    };

    const reconciled = reconcileEndpointDocInlineFields(doc, [], []);
    const nextField = reconciled.schemas['GET:/users']?.fields?.[0];

    expect(nextField).toMatchObject({
      type: 'model',
      schemaRef: '#/components/schemas/Missing',
    });
  });
});
