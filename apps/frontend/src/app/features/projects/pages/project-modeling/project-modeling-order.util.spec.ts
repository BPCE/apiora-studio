import { randomUUID } from 'node:crypto';

import { signal } from '@angular/core';

import type { OpenApiDocument } from '@apiora/studio-spec';
import {
  createNewModelingModel,
  createEmptyModelingParametersDoc,
  createEmptyModelingEndpointSchemaDoc,
  parseModelingRequestBodiesFromOpenApiYaml,
  tryParseModelFromSchema,
  partitionSchemasForModeling,
  stripApioraStudioExtensionsFromYaml,
} from '@apiora/studio-spec';

import { vi } from 'vitest';
import { parse, stringify } from 'yaml';

import { ProjectSpecSessionService } from '../../services/project-spec-session.service';
import { resolveSessionPersistYaml } from '../../utils/project-spec-persist.util';
import {
  prependModelingModel,
  reorderModelingCollection,
  reorderModelingEndpointFields,
  reorderModelingModels,
  reorderModelingFields,
  type ModelingOrderHost,
} from './project-modeling-order.util';

const PROJECT_ID = randomUUID();
const SOURCE = `openapi: 3.0.3
info: { title: Customer API, version: 1.0.0 }
paths: {}
components:
  schemas:
    Customer:
      type: object
      properties:
        id: { type: string } # Identifier
        name: { type: string }
    Payment:
      type: object
      properties:
        amount: { type: number }
x-apiora-needs:
  apioraNeedsVersion: 1
  whos: Customers
`;

function createHost(): ModelingOrderHost {
  const doc: OpenApiDocument = parse(stripApioraStudioExtensionsFromYaml(SOURCE));
  const session = new ProjectSpecSessionService();
  session.set(PROJECT_ID, {
    doc,
    exportYaml: stripApioraStudioExtensionsFromYaml(SOURCE),
    persistedYaml: SOURCE,
    origin: 'server',
    exportLocked: false,
  });
  return {
    projectId: PROJECT_ID,
    specSession: session,
    models: signal(
      partitionSchemasForModeling(doc.components?.['schemas'] as Record<string, unknown>).models,
    ),
    modelingParameters: signal(createEmptyModelingParametersDoc()),
    selectedModelId: signal<string | null>(null),
    selectedFieldId: signal<string | null>(null),
    orderCommitted: vi.fn(),
    orderRejected: vi.fn(),
  };
}

describe('Modeling order session commits', () => {
  it('commits model order once and preserves the exact YAML through the existing save resolver', () => {
    const host = createHost();
    const customer = host.models()[0];
    const payment = host.models()[1];
    if (!customer || !payment) throw new Error('Model fixture is incomplete');
    host.selectedModelId.set(customer.id);
    reorderModelingModels(host, { from: payment.id, to: customer.id });
    expect(host.orderCommitted).toHaveBeenCalledOnce();
    expect(host.models().map((model) => model.name)).toEqual(['Payment', 'Customer']);
    expect(host.selectedModelId()).toBe(customer.id);
    const entry = host.specSession.get(PROJECT_ID);
    const persisted = resolveSessionPersistYaml(host.specSession, PROJECT_ID, '');
    expect(persisted).toBe(entry?.persistedYaml.trim());
    expect(persisted).toContain('# Identifier');
    expect(persisted).toContain('whos: Customers');
    expect(Object.keys(parse(persisted).components.schemas)).toEqual(['Payment', 'Customer']);
    expect(Object.keys(entry?.doc.components?.['schemas'] ?? {})).toEqual(['Payment', 'Customer']);
  });

  it('reorders fields without rebuilding their identities or expansion states', () => {
    const host = createHost();
    const customer = host.models()[0];
    if (!customer?.fields[0] || !customer.fields[1])
      throw new Error('Customer fixture is incomplete');
    host.selectedModelId.set(customer.id);
    reorderModelingFields(host, {
      parentId: null,
      from: customer.fields[1].id,
      to: customer.fields[0].id,
    });
    expect(host.models()[0]?.fields[0]).toBe(customer.fields[1]);
    expect(host.orderCommitted).toHaveBeenCalledOnce();
    const yaml = host.specSession.get(PROJECT_ID)?.exportYaml ?? '';
    expect(Object.keys(parse(yaml).components.schemas.Customer.properties)).toEqual(['name', 'id']);
    expect(yaml).toContain('# Identifier');
  });

  it('does not save or change the session for no-ops, foreign items or invalid parents', () => {
    const host = createHost();
    const revision = host.specSession.getRevision();
    reorderModelingCollection(host, ['components', 'schemas'], {
      from: 'Customer',
      to: 'Customer',
    });
    reorderModelingCollection(host, ['components', 'missing'], { from: 'Customer', to: 'Payment' });
    expect(host.orderCommitted).not.toHaveBeenCalled();
    expect(host.specSession.getRevision()).toBe(revision);
  });

  it.each(['requestBodies', 'responses', 'parameters', 'examples'])(
    'reorders reusable %s in the contract',
    (category) => {
      const host = createHost();
      const entry = host.specSession.get(PROJECT_ID);
      if (!entry) throw new Error('Session is missing');
      const yaml = `openapi: 3.0.3\ninfo: {title: Customer API, version: 1.0.0}\npaths: {}\ncomponents:\n  ${category}:\n    Customer: {description: Customer component}\n    Payment: {description: Payment component}\n`;
      host.specSession.set(PROJECT_ID, {
        ...entry,
        doc: parse(yaml),
        exportYaml: yaml,
        persistedYaml: yaml,
      });
      reorderModelingCollection(host, ['components', category], {
        from: 'Payment',
        to: 'Customer',
      });
      expect(
        Object.keys(parse(host.specSession.get(PROJECT_ID)?.exportYaml ?? '').components[category]),
      ).toEqual(['Payment', 'Customer']);
    },
  );

  it('reorders Swagger definitions without introducing an OAS 3 components section', () => {
    const host = createHost();
    const entry = host.specSession.get(PROJECT_ID);
    if (!entry) throw new Error('Session is missing');
    const yaml =
      'swagger: "2.0"\ninfo: {title: Customer API, version: 1.0.0}\npaths: {}\ndefinitions:\n  Customer: {type: object}\n  Payment: {type: object}\n';
    host.specSession.set(PROJECT_ID, {
      ...entry,
      doc: parse(yaml),
      exportYaml: yaml,
      persistedYaml: yaml,
    });
    const models = host.models();
    if (!models[0] || !models[1]) throw new Error('Model fixture is incomplete');
    reorderModelingModels(host, { from: models[1].id, to: models[0].id });
    const saved = parse(host.specSession.get(PROJECT_ID)?.exportYaml ?? '');
    expect(Object.keys(saved.definitions)).toEqual(['Payment', 'Customer']);
    expect(saved.components).toBeUndefined();
  });
});

it('keeps inline request schema order consistent with its existing studio payload', () => {
  const host = createHost();
  const model = tryParseModelFromSchema('CustomerRequest', {
    type: 'object',
    properties: { id: { type: 'string' }, name: { type: 'string' } },
  });
  if (!model?.fields[0] || !model.fields[1]) throw new Error('Request fixture is incomplete');
  const schema = { ...createEmptyModelingEndpointSchemaDoc(), fields: model.fields };
  const source = stringify({
    openapi: '3.0.3',
    info: { title: 'Customer API', version: '1.0.0' },
    paths: {
      '/customers': {
        post: {
          requestBody: {
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: { id: { type: 'string' }, name: { type: 'string' } },
                },
              },
            },
          },
        },
      },
    },
    'x-apiora-modeling-request-bodies': {
      apioraModelingEndpointSchemasVersion: 1,
      schemas: { 'POST:/customers': schema },
    },
  });
  const entry = host.specSession.get(PROJECT_ID);
  if (!entry) throw new Error('Session is missing');
  host.specSession.set(PROJECT_ID, {
    ...entry,
    doc: parse(source),
    exportYaml: stripApioraStudioExtensionsFromYaml(source),
    persistedYaml: source,
  });
  reorderModelingEndpointFields(host, schema, 'requestBody', 'POST:/customers', {
    parentId: null,
    from: model.fields[1].id,
    to: model.fields[0].id,
  });
  const saved = host.specSession.get(PROJECT_ID)?.persistedYaml ?? '';
  expect(
    Object.keys(
      parse(saved).paths['/customers'].post.requestBody.content['application/json'].schema
        .properties,
    ),
  ).toEqual(['name', 'id']);
  expect(
    parseModelingRequestBodiesFromOpenApiYaml(saved).schemas['POST:/customers']?.fields.map(
      (field) => field.name,
    ),
  ).toEqual(['name', 'id']);
  expect(host.orderCommitted).toHaveBeenCalledOnce();
});

describe('native model insertion', () => {
  it.each(['2.0', '3.0.3', '3.1.0'])(
    'prepends a new model once in OAS %s without modifying existing schemas',
    (version) => {
      const host = createHost();
      const source =
        version === '2.0'
          ? SOURCE.replace('openapi: 3.0.3', 'swagger: "2.0"').replace(
              'components:\n  schemas:',
              'definitions:',
            )
          : SOURCE.replace('3.0.3', version);
      const entry = host.specSession.get(PROJECT_ID);
      if (!entry) throw new Error('Missing session');
      host.specSession.set(PROJECT_ID, {
        ...entry,
        doc: parse(source),
        exportYaml: stripApioraStudioExtensionsFromYaml(source),
        persistedYaml: source,
      });
      const models = host.models();
      const model = createNewModelingModel('Model1');
      const revision = host.specSession.getRevision();
      expect(prependModelingModel(host, model)).toBe(true);
      expect(host.specSession.getRevision()).toBe(revision + 1);
      expect(host.orderCommitted).toHaveBeenCalledOnce();
      expect(host.models()).toEqual([model, ...models]);
      expect(host.models()[1]).toBe(models[0]);
      const updated = host.specSession.get(PROJECT_ID);
      const persisted = parse(updated?.persistedYaml ?? '');
      const schemas = version === '2.0' ? persisted.definitions : persisted.components.schemas;
      const previous =
        version === '2.0' ? parse(source).definitions : parse(source).components.schemas;
      expect(Object.keys(schemas)).toEqual(['Model1', 'Customer', 'Payment']);
      expect(schemas.Customer).toEqual(previous.Customer);
      expect(schemas.Payment).toEqual(previous.Payment);
      expect(updated?.persistedYaml).toContain('# Identifier');
      expect(updated?.persistedYaml).toContain('whos: Customers');
      expect(updated?.doc).toEqual(parse(updated?.exportYaml ?? ''));
    },
  );

  it('creates a missing schema map and rejects duplicates without a second revision', () => {
    const host = createHost();
    const entry = host.specSession.get(PROJECT_ID);
    if (!entry) throw new Error('Missing session');
    const source = 'openapi: 3.0.3\ninfo: { title: Customer API, version: 1.0.0 }\npaths: {}\n';
    host.specSession.set(PROJECT_ID, {
      ...entry,
      doc: parse(source),
      exportYaml: source,
      persistedYaml: source,
    });
    const model = createNewModelingModel('Model1');
    expect(prependModelingModel(host, model)).toBe(true);
    const revision = host.specSession.getRevision();
    expect(prependModelingModel(host, model)).toBe(false);
    expect(host.specSession.getRevision()).toBe(revision);
    expect(host.orderCommitted).toHaveBeenCalledOnce();
  });
});

it('preserves unrepresented schema keywords when inserting a model', () => {
  const host = createHost();
  const entry = host.specSession.get(PROJECT_ID);
  if (!entry) throw new Error('Missing session');
  const source = SOURCE.replace('3.0.3', '3.1.0').replace(
    '    Payment:',
    '    Conditional:\n      type: object\n      if: { required: [kind] }\n      then: { unevaluatedProperties: false }\n      x-catalog: { owner: Payments }\n    Payment:',
  );
  host.specSession.set(PROJECT_ID, {
    ...entry,
    doc: parse(source),
    exportYaml: stripApioraStudioExtensionsFromYaml(source),
    persistedYaml: source,
  });
  expect(prependModelingModel(host, createNewModelingModel('Model1'))).toBe(true);
  const updated = parse(host.specSession.get(PROJECT_ID)?.exportYaml ?? '');
  expect(updated.components.schemas).toEqual({
    Model1: { type: 'object' },
    ...parse(source).components.schemas,
  });
});

it.each(['components: { schemas: [] }', 'components: { schemas: ['])(
  'rejects an invalid schema collection without changing the session: %s',
  (collection) => {
    const host = createHost();
    const entry = host.specSession.get(PROJECT_ID);
    if (!entry) throw new Error('Missing session');
    host.specSession.set(PROJECT_ID, {
      ...entry,
      exportYaml: `openapi: 3.0.3\n${collection}\n`,
      persistedYaml: `openapi: 3.0.3\n${collection}\n`,
    });
    const revision = host.specSession.getRevision();
    const models = host.models();
    expect(prependModelingModel(host, createNewModelingModel('Model1'))).toBe(false);
    expect(host.specSession.getRevision()).toBe(revision);
    expect(host.models()).toBe(models);
    expect(host.orderCommitted).not.toHaveBeenCalled();
  },
);
