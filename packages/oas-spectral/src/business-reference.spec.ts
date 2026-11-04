import { readFileSync } from 'node:fs';
import { Socket } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { parse, stringify } from 'yaml';
import { filterStudioLintDiagnostics } from '@apiora/oas-diagnostics';

import {
  lintOpenApiContent,
  resetSpectralRunnerForTests,
} from './lint-openapi';

const validYaml = readFileSync(
  new URL('../fixtures/business-bpce/valid.yaml', import.meta.url),
  'utf8',
);
const completeNeeds = {
  apioraNeedsVersion: 1,
  whos: 'Customer service agents',
  whats: [
    {
      what: 'Read customer records',
      rows: [
        {
          how: 'Read',
          inputs: 'Identifier',
          outputs: 'Record',
          goal: 'Resolve request',
        },
      ],
    },
  ],
};
const cases = {
  valid: validYaml,
  business: (() => {
    const spec = parse(validYaml);
    spec.info.title = 'Customer API';
    spec.info.version = 'invalid';
    spec.paths['/customers'].get.operationId = '';
    return stringify(spec);
  })(),
  security: (() => {
    const spec = parse(validYaml);
    spec.paths['/customers'].get.security = [
      { oauth2CustomerAccess: ['customerRecords:WRITE'] },
    ];
    return stringify(spec);
  })(),
  documentation: (() => {
    const spec = parse(validYaml);
    spec.info.description = 'This API provides customer records.';
    delete spec.paths['/customers'].get.summary;
    delete spec.paths['/customers'].get.description;
    return stringify(spec);
  })(),
  'apiora-complete': (() => {
    const spec = parse(validYaml);
    spec['x-apiora-needs'] = completeNeeds;
    return stringify(spec);
  })(),
  'apiora-incomplete': (() => {
    const spec = parse(validYaml);
    // Same incomplete journey shape already covered by resolve-ruleset.spec.ts.
    spec['x-apiora-needs'] = structuredClone(completeNeeds);
    spec['x-apiora-needs'].whos = '';
    spec['x-apiora-needs'].whats[0].rows[0].inputs = '';
    return stringify(spec);
  })(),
};

// Same fields as the backend HTTP diagnostics, without incidental YAML positions.
const canonical = (
  diagnostics: Awaited<ReturnType<typeof lintOpenApiContent>>,
) =>
  diagnostics
    .map(({ code, severity, path, message }) => ({
      code,
      severity,
      path,
      message,
    }))
    .sort((a, b) => {
      const left = JSON.stringify(a);
      const right = JSON.stringify(b);
      return left === right ? 0 : left < right ? -1 : 1;
    });

const network = vi.spyOn(Socket.prototype, 'connect');
beforeAll(() => {
  network.mockImplementation(() => {
    throw new Error('Network forbidden in Business reference tests');
  });
});
afterAll(() => {
  try {
    expect(network).not.toHaveBeenCalled();
  } finally {
    network.mockRestore();
  }
});

describe('Business BPCE reference', () => {
  for (const [name, yaml] of Object.entries(cases)) {
    it(`${name}: raw and Studio diagnostics remain stable`, async () => {
      resetSpectralRunnerForTests();
      const raw = await lintOpenApiContent(yaml, { attachPositions: false });
      expect(raw.some(({ code }) => code === 'spectral-ruleset-runtime')).toBe(
        false,
      );
      const studio = filterStudioLintDiagnostics(raw);
      if (name === 'valid') {
        expect(raw.every(({ severity }) => severity === 'info')).toBe(true);
      }
      if (name === 'documentation') {
        expect(
          raw.some(({ code }) => code === 'info-description-valid-content'),
        ).toBe(true);
        expect(
          studio.some(({ code }) => code === 'info-description-valid-content'),
        ).toBe(false);
      }
      if (name === 'apiora-incomplete') {
        expect(
          studio.some(
            ({ code, severity }) =>
              code === 'apiora-needs-whos-required' && severity === 'info',
          ),
        ).toBe(true);
      }
      expect({
        raw: canonical(raw),
        studio: canonical(studio),
      }).toMatchSnapshot();
      // Warm cache, another contract, then this input again; no snapshot regeneration.
      await lintOpenApiContent(
        name === 'business' ? cases.security : cases.business,
        { attachPositions: false },
      );
      expect(
        await lintOpenApiContent(yaml, { attachPositions: false }),
      ).toEqual(raw);
    });
  }
});
