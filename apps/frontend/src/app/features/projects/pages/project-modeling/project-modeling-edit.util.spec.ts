import { randomUUID } from 'node:crypto';

import type { OpenApiDocument } from '@apiora/studio-spec';
import { describe, expect, it } from 'vitest';
import { parse, stringify } from 'yaml';

import { ProjectSpecSessionService } from '../../services/project-spec-session.service';
import { commitModelingEdit } from './project-modeling-edit.util';

const PROJECT_ID = randomUUID();
const SOURCE = `openapi: 3.1.0
info: { title: Customer API, version: 1.0.0 }
paths: {}
components:
  schemas:
    Customer:
      type: object
      properties:
        label: { type: string } # Keep this comment
        untouched: { type: [string, "null"], default: null, const: SEPA }
    Denied: false
`;

function session(): ProjectSpecSessionService {
  const session = new ProjectSpecSessionService();
  const doc: OpenApiDocument = parse(SOURCE);
  session.set(PROJECT_ID, {
    doc,
    exportYaml: SOURCE,
    persistedYaml: SOURCE,
    origin: 'server',
    exportLocked: true,
  });
  return session;
}

describe('targeted Modeling form commits', () => {
  it('patches one metadata field without rebuilding unknown siblings or comments', () => {
    const state = session();
    const candidate = parse(SOURCE);
    candidate.components.schemas.Customer.properties.label.description = 'Updated label';
    candidate.info.title = 'Unrelated projection drift';
    const yaml = stringify(candidate);
    expect(commitModelingEdit(state, PROJECT_ID, yaml, yaml, { kind: 'model' })).toBe(true);
    const entry = state.get(PROJECT_ID);
    expect(entry?.doc.info['title']).toBe('Customer API');
    expect(entry?.persistedYaml).toContain('# Keep this comment');
    expect(entry?.doc).toEqual({ ...parse(SOURCE), components: candidate.components });
    expect(parse(entry?.exportYaml ?? '')).toEqual(entry?.doc);
  });

  it('does not save or bump the session for a visual/no-op projection', () => {
    const state = session();
    const revision = state.getRevision();
    const candidate = parse(SOURCE);
    candidate['x-apiora-modeling-parameters'] = { parameters: [] };
    const yaml = stringify(candidate);
    expect(commitModelingEdit(state, PROJECT_ID, yaml, yaml, { kind: 'model' })).toBe(false);
    expect(state.getRevision()).toBe(revision);
    expect(state.get(PROJECT_ID)?.persistedYaml).toBe(SOURCE);
  });

  it('renames the native key and all literal local references, including unsupported keywords', () => {
    const state = session();
    const candidate = parse(SOURCE);
    candidate.components.schemas.Consumer = {
      if: { $ref: '#/components/schemas/Customer' },
      example: { $ref: '#/components/schemas/Customer' },
      external: { $ref: 'external.yaml#/components/schemas/Customer' },
    };
    const seeded = stringify(candidate);
    state.set(PROJECT_ID, {
      doc: candidate,
      exportYaml: seeded,
      persistedYaml: seeded,
      origin: 'server',
      exportLocked: true,
    });
    candidate.components.schemas.Account = candidate.components.schemas.Customer;
    delete candidate.components.schemas.Customer;
    const yaml = stringify(candidate);
    expect(
      commitModelingEdit(state, PROJECT_ID, yaml, yaml, {
        kind: 'model',
        rename: { from: 'Customer', to: 'Account' },
      }),
    ).toBe(true);
    const doc = parse(state.get(PROJECT_ID)?.exportYaml ?? '');
    expect(doc.components.schemas.Consumer.if.$ref).toBe('#/components/schemas/Account');
    expect(doc.components.schemas.Consumer.example.$ref).toBe('#/components/schemas/Customer');
    expect(doc.components.schemas.Consumer.external.$ref).toBe(
      'external.yaml#/components/schemas/Customer',
    );
  });
});

it('deletes an omitted final schema catalog rather than inventing a null schema map', () => {
  const state = session();
  const candidate = parse(SOURCE);
  candidate.components = {};
  const yaml = stringify(candidate);
  expect(commitModelingEdit(state, PROJECT_ID, yaml, yaml, { kind: 'model' })).toBe(true);
  expect(parse(state.get(PROJECT_ID)?.exportYaml ?? '').components).toEqual({});
});
