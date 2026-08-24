import { describe, expect, it } from 'vitest';

import { diffOpenApi } from './index';

const SPEC_V1 = `openapi: 3.0.3
info:
  title: API Clients
  version: 1.0.0
paths:
  /clients:
    get:
      summary: List customers
      responses:
        '200':
          description: Success
`;

const SPEC_V2 = `openapi: 3.0.3
info:
  title: API Clients
  version: 1.1.0
  description: Customer management API
paths:
  /clients:
    get:
      summary: List customers
      responses:
        '200':
          description: Success
        '400':
          description: Bad Request
  /clients/{id}:
    get:
      summary: Customer details
      responses:
        '200':
          description: Success
`;

describe('diffOpenApi', () => {
  it('rejects an empty spec', () => {
    const result = diffOpenApi('', SPEC_V1);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('Spec 1 is empty');
    }
  });

  it('rejects invalid YAML', () => {
    const result = diffOpenApi('openapi: 3.0.3\ninfo:\n  title: [unclosed', SPEC_V1);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/Spec 1:/);
    }
  });

  it('treats key-order differences as identical', () => {
    const shuffled = `openapi: 3.0.3
paths:
  /clients:
    get:
      responses:
        '200':
          description: Success
      summary: List customers
info:
  version: 1.0.0
  title: API Clients
`;
    const result = diffOpenApi(SPEC_V1, shuffled);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.identical).toBe(true);
      expect(result.changes).toEqual([]);
    }
  });

  it('reports added paths, changed version, and added description', () => {
    const result = diffOpenApi(SPEC_V1, SPEC_V2);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.identical).toBe(false);
    expect(result.summary.added).toBeGreaterThan(0);
    expect(result.summary.changed).toBeGreaterThan(0);
    expect(result.changes.some((change) => change.path.includes('version') && change.op === 'replace')).toBe(
      true,
    );
    expect(
      result.changes.some(
        (change) => change.op === 'add' && /clients.*\{id\}/.test(change.path.replace(/~1/g, '/')),
      ),
    ).toBe(true);
    expect(result.lines.some((pair) => pair.right.kind === 'added')).toBe(true);
  });
});
