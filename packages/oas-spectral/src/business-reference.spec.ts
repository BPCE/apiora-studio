import { readFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Socket } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { parse, stringify } from 'yaml';
import { filterStudioLintDiagnostics } from '@apiora/oas-diagnostics';
import { prepareRulesetBundle } from './ruleset-bundle';
import type { RulesetRef } from './types';

import {
  lintOpenApiContent,
  lintOpenApiFile,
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

let directory: string;
let bundleRef: RulesetRef;
const network = vi.spyOn(Socket.prototype, 'connect');
beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), 'apiora-business-parity-'));
  network.mockImplementation(() => {
    throw new Error('Network forbidden in Business reference tests');
  });
  const bundle = await prepareRulesetBundle(
    fileURLToPath(new URL('..', import.meta.url)),
    'fixtures/business-bpce/ruleset.yaml',
  );
  const bundlePath = join(directory, `${bundle.hash}.json`);
  await writeFile(bundlePath, bundle.bytes);
  bundleRef = { kind: 'bundle', path: bundlePath, hash: bundle.hash };
});
afterAll(async () => {
  try {
    expect(network).not.toHaveBeenCalled();
  } finally {
    network.mockRestore();
    await rm(directory, { recursive: true, force: true });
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
      const file = join(directory, `${name}.yaml`);
      await writeFile(file, yaml, 'utf8');
      const fromFile = await lintOpenApiFile(file, { attachPositions: false });
      expect(fromFile).toEqual(raw);
      expect(filterStudioLintDiagnostics(fromFile)).toEqual(
        filterStudioLintDiagnostics(raw),
      );
      expect(await lintOpenApiFile(file)).toEqual(
        await lintOpenApiContent(yaml),
      );
      const bundled = await lintOpenApiContent(yaml, {
        attachPositions: false,
        rulesetRef: bundleRef,
      });
      expect(bundled).toEqual(raw);
      expect(filterStudioLintDiagnostics(bundled)).toEqual(
        filterStudioLintDiagnostics(raw),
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
  it('separates byte parity from the missing document URI for external references', async () => {
    const document = parse(validYaml);
    const name = 'customer-parity-resource.yaml';
    const resource = join(directory, name);
    await writeFile(
      resource,
      stringify({ Customer: document.components.schemas.Customer }),
    );
    const relative = validYaml.replace(
      '#/components/schemas/Customer',
      `./${name}#/Customer`,
    );
    const file = join(directory, 'relative.yaml');
    await writeFile(file, relative);
    const relativeContent = await lintOpenApiContent(relative, {
      attachPositions: false,
    });
    expect(await lintOpenApiFile(file, { attachPositions: false })).toEqual(
      relativeContent,
    );
    // Both APIs run Spectral on a string without a source URI: neither resolves relative to this file.
    expect(relativeContent.some(({ code }) => code === 'invalid-ref')).toBe(
      true,
    );
    const absolute = validYaml.replace(
      '#/components/schemas/Customer',
      `${resource}#/Customer`,
    );
    await writeFile(file, absolute);
    const absoluteContent = await lintOpenApiContent(absolute, {
      attachPositions: false,
    });
    expect(await lintOpenApiFile(file, { attachPositions: false })).toEqual(
      absoluteContent,
    );
    expect(
      absoluteContent.filter(({ code }) => code === 'invalid-ref'),
    ).toEqual([]);
    // The legacy resolver treats file:// as a filesystem path, not a file URI.
    const fileUri = validYaml.replace(
      '#/components/schemas/Customer',
      `${pathToFileURL(resource).href}#/Customer`,
    );
    await writeFile(file, fileUri);
    const uriContent = await lintOpenApiContent(fileUri, {
      attachPositions: false,
    });
    expect(await lintOpenApiFile(file, { attachPositions: false })).toEqual(
      uriContent,
    );
    expect(uriContent.some(({ code }) => code === 'invalid-ref')).toBe(true);
  });
});
