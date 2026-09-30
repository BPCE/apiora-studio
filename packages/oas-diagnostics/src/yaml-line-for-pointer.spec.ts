import { describe, expect, it } from 'vitest';

import { attachYamlPositions } from './attach-positions';
import { yamlLineForPointer } from './yaml-line-for-pointer';

const SAMPLE = `openapi: 3.0.3
info:
  title: Orders
  version: 1.0.0
paths:
  /orders:
    get:
      responses:
        "400":
          description: bad
          content:
            application/problem+json:
              schema:
                $ref: "#/components/schemas/Problem"
    post:
      requestBody:
        content:
          application/json:
            schema:
              properties:
                status:
                  type: string
                  enum: [pending, done]
components:
  schemas:
    Problem:
      type: object
      properties:
        status:
          type: integer
`;

describe('yamlLineForPointer', () => {
  it('follows $ref into components for deep schema properties', () => {
    expect(
      yamlLineForPointer(
        SAMPLE,
        '#/paths/~1orders/get/responses/400/content/application~1problem+json/schema/properties/status',
      ),
    ).toBe(28);
  });

  it('lands on the enum key for inline sequence indexes', () => {
    expect(
      yamlLineForPointer(
        SAMPLE,
        '#/paths/~1orders/post/requestBody/content/application~1json/schema/properties/status/enum/0',
      ),
    ).toBe(22);
  });

  it('returns the deepest parent when a tail segment cannot be resolved', () => {
    expect(
      yamlLineForPointer(
        SAMPLE,
        '#/paths/~1orders/get/responses/400/content/application~1problem+json/schema/properties/missing',
      ),
    ).toBe(27);
  });
});

describe('attachYamlPositions', () => {
  it('replaces document-root Spectral lines with pointer-resolved lines via $ref', () => {
    const [diagnostic] = attachYamlPositions(
      [
        {
          severity: 'error',
          code: 'datatypes-missing-integer-format',
          path: '#/paths/~1orders/get/responses/400/content/application~1problem+json/schema/properties/status',
          message: 'Format must be specified for an integer property.',
          line: 1,
          column: 1,
        },
      ],
      SAMPLE,
    );

    expect(diagnostic?.line).toBe(29);
    expect(diagnostic?.column).toBe(1);
  });

  it('keeps a precise non-root Spectral line', () => {
    const [diagnostic] = attachYamlPositions(
      [
        {
          severity: 'warn',
          code: 'datatypes-upper-case-enums',
          path: '#/paths/~1orders/post/requestBody/content/application~1json/schema/properties/status/enum/0',
          message: 'Enums should be UPPERCASE',
          line: 42,
          column: 11,
        },
      ],
      SAMPLE,
    );

    expect(diagnostic?.line).toBe(42);
    expect(diagnostic?.column).toBe(11);
  });
});
