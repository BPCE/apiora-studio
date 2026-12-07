import { expect, it } from 'vitest';
import { parse } from 'yaml';
import { projectModelingEdit } from './modeling-edit-projection';
import { partitionSchemasForModeling } from './modeling-schema-parse';
import { createEmptyModelingParametersDoc } from './modeling-parameters';
import { createEmptyModelingEndpointSchemasDoc } from './modeling-endpoint-schemas';

const SOURCE = `openapi: 3.1.0
info: { title: Customer API, version: 1.0.0 }
paths: {}
components:
  schemas:
    Customer: { type: object, description: Initial, properties: { name: { type: string } } }
    Account: { type: object, description: Native account }
    Denied: false
`;

it('proposes only the selected schema and keeps native neighbors even if a stale form differs', () => {
  const document = parse(SOURCE);
  const { models, passthroughSchemas } = partitionSchemasForModeling(document.components.schemas);
  const selected = models.find((model) => model.name === 'Customer');
  if (!selected) throw new Error('Customer fixture required');
  const next = models.map((model) => ({
    ...model,
    schemaExtras: {
      ...model.schemaExtras,
      description: model === selected ? 'Changed' : 'Stale projection',
    },
  }));
  const result = projectModelingEdit({
    document,
    context: { kind: 'model' },
    models: next,
    selectedModelId: selected.id,
    passthroughSchemas,
    endpointSchema: null,
    requestBodies: createEmptyModelingEndpointSchemasDoc(),
    responses: createEmptyModelingEndpointSchemasDoc(),
    parameters: createEmptyModelingParametersDoc(),
  });
  expect(result?.components?.['schemas']).toEqual({
    ...document.components.schemas,
    Customer: { ...document.components.schemas.Customer, description: 'Changed' },
  });
  expect(result?.components?.['schemas']).not.toBe(document.components.schemas);
  expect(document.components.schemas.Customer.description).toBe('Initial');
});
