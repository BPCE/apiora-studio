import { describe, expect, it } from 'vitest';

import {
  buildOpenApiSchemaFromModelingEndpointDoc,
  createEmptyModelingEndpointSchemaDoc,
  endpointKeyFromParts,
  isModelingEndpointSchemaDocEmpty,
  modelingEndpointSchemaLabel,
} from './modeling-endpoint-schema';
import {
  createEmptyModelingParametersDoc,
  normalizeModelingParameter,
  serializeModelingParametersForExtension,
} from './modeling-parameters';
import {
  createEmptyModelingEndpointSchemasDoc,
  parseModelingRequestBodiesFromOpenApiYaml,
  serializeModelingRequestBodiesForExtension,
} from './modeling-request-bodies';
import { parseModelingResponsesFromOpenApiYaml } from './modeling-responses';

describe('modeling-endpoint-schema', () => {
  it('builds $ref schema from ref mode doc', () => {
    const doc = createEmptyModelingEndpointSchemaDoc();
    doc.sourceMode = 'ref';
    doc.schemaRef = '#/components/schemas/User';
    expect(buildOpenApiSchemaFromModelingEndpointDoc(doc)).toEqual({
      $ref: '#/components/schemas/User',
    });
    expect(modelingEndpointSchemaLabel(doc)).toBe('#/components/schemas/User');
  });

  it('detects empty docs', () => {
    expect(isModelingEndpointSchemaDocEmpty(null)).toBe(true);
    expect(isModelingEndpointSchemaDocEmpty(createEmptyModelingEndpointSchemaDoc())).toBe(true);
  });

  it('formats endpoint keys', () => {
    expect(endpointKeyFromParts('get', '/users')).toBe('GET:/users');
  });

  it('preserves schemaExtras on inline endpoint schema rebuild', () => {
    const doc = createEmptyModelingEndpointSchemaDoc();
    doc.schemaExtras = {
      title: 'Inline Body',
      'x-apiora-note': 'kept',
    };
    doc.fields = [
      {
        id: 'f1',
        name: 'name',
        type: 'string',
        required: true,
        readOnly: false,
        writeOnly: false,
        nullable: false,
        deprecated: false,
        description: '',
        format: '',
        example: '',
        fieldDefault: '',
        enumText: '',
        minimum: '',
        maximum: '',
        exclusiveMinimum: false,
        exclusiveMaximum: false,
        multipleOf: '',
        minLength: '',
        maxLength: '',
        pattern: '',
      },
    ];

    expect(buildOpenApiSchemaFromModelingEndpointDoc(doc)).toMatchObject({
      title: 'Inline Body',
      'x-apiora-note': 'kept',
      type: 'object',
      properties: { name: { type: 'string' } },
      required: ['name'],
    });
  });
});

describe('modeling extensions', () => {
  it('serializes request bodies extension', () => {
    const doc = createEmptyModelingEndpointSchemasDoc();
    doc.schemas['POST:/users'] = {
      ...createEmptyModelingEndpointSchemaDoc(),
      sourceMode: 'ref',
      schemaRef: '#/components/schemas/UserInput',
    };
    const payload = serializeModelingRequestBodiesForExtension(doc);
    expect(payload['schemas']).toBeTruthy();
  });

  it('serializes parameters extension', () => {
    const doc = createEmptyModelingParametersDoc();
    doc.parameters.push(
      normalizeModelingParameter({
        id: 'param-1',
        name: 'userId',
        type: 'string',
        required: true,
        in: 'path',
        description: 'User id',
        format: '',
        example: '',
      }),
    );
    const payload = serializeModelingParametersForExtension(doc);
    expect(Array.isArray(payload['parameters'])).toBe(true);
  });
});

describe('hydrate modeling schemas from OpenAPI paths', () => {
  const petstoreYaml = `
openapi: 3.0.3
info:
  title: Petstore
  version: 1.0.0
paths:
  /pet/{petId}:
    post:
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/Pet'
      responses:
        '200':
          description: ok
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Pet'
  /users:
    post:
      requestBody:
        content:
          application/json:
            schema:
              type: object
              required: [email]
              properties:
                email:
                  type: string
      responses:
        '201':
          description: created
  /pets/find:
    get:
      responses:
        '200':
          description: list
          content:
            application/json:
              schema:
                type: array
                items:
                  $ref: '#/components/schemas/Pet'
components:
  schemas:
    Pet:
      type: object
      properties:
        name:
          type: string
`;

  it('hydrates a request body $ref when the modeling extension is missing', () => {
    const doc = parseModelingRequestBodiesFromOpenApiYaml(petstoreYaml);
    expect(doc.schemas['POST:/pet/{petId}']).toMatchObject({
      sourceMode: 'ref',
      schemaRef: '#/components/schemas/Pet',
    });
  });

  it('hydrates an inline request body object from properties', () => {
    const doc = parseModelingRequestBodiesFromOpenApiYaml(petstoreYaml);
    const inline = doc.schemas['POST:/users'];
    expect(inline?.sourceMode).toBe('inline');
    expect(inline?.fields.map((field) => field.name)).toEqual(['email']);
  });

  it('hydrates a success response $ref when the modeling extension is missing', () => {
    const doc = parseModelingResponsesFromOpenApiYaml(petstoreYaml);
    expect(doc.schemas['POST:/pet/{petId}']).toMatchObject({
      sourceMode: 'ref',
      schemaRef: '#/components/schemas/Pet',
    });
  });

  it('hydrates an array of objects as an array schema', () => {
    const doc = parseModelingResponsesFromOpenApiYaml(petstoreYaml);
    expect(doc.schemas['GET:/pets/find']).toMatchObject({
      sourceMode: 'inline',
      type: 'array',
    });
    expect(doc.schemas['GET:/pets/find']?.fields[0]).toMatchObject({
      name: 'items',
      type: 'model',
      schemaRef: '#/components/schemas/Pet',
    });
  });

  it('uses the native schema instead of a conflicting saved form projection', () => {
    const yaml = `${petstoreYaml}
x-apiora-modeling-request-bodies:
  apioraModelingEndpointSchemasVersion: 1
  schemas:
    POST:/pet/{petId}:
      sourceMode: inline
      schemaRef: ""
      type: object
      fields:
        - id: f1
          name: nickname
          type: string
          required: false
      exemple: ""
`;
    const doc = parseModelingRequestBodiesFromOpenApiYaml(yaml);
    expect(doc.schemas['POST:/pet/{petId}']).toMatchObject({
      sourceMode: 'ref',
      schemaRef: '#/components/schemas/Pet',
    });
    expect(doc.schemas['POST:/pet/{petId}']?.fields).toEqual([]);
  });

  it('replaces an empty saved request body with the OpenAPI $ref', () => {
    const yaml = `${petstoreYaml}
x-apiora-modeling-request-bodies:
  apioraModelingEndpointSchemasVersion: 1
  schemas:
    POST:/pet/{petId}:
      sourceMode: inline
      schemaRef: ""
      type: object
      fields: []
      exemple: ""
`;
    const doc = parseModelingRequestBodiesFromOpenApiYaml(yaml);
    expect(doc.schemas['POST:/pet/{petId}']).toMatchObject({
      sourceMode: 'ref',
      schemaRef: '#/components/schemas/Pet',
    });
  });
});
