import { describe, expect, it } from 'vitest';
import {
  compareDiagnostics,
  compareLintAnalyses,
  type LintAnalysisEvidence,
} from './compare-lint-analyses';
import type { OpenApiDiagnostic } from './types';

const diagnostic: OpenApiDiagnostic = {
  code: 'business',
  severity: 'error',
  path: '#/info',
  message: 'Required',
};
const legacy: LintAnalysisEvidence = {
  jobId: 'legacy',
  projectId: 'project',
  revision: '1',
  generation: '1',
  snapshotHash: 'a'.repeat(64),
  rulesetVersionId: 'version',
  bundleHash: 'b'.repeat(64),
  policyId: 'studio-v1',
  protocolVersion: 1,
  engineId: 'spectral-legacy-v1',
  status: 'succeeded',
  quality: 'complete',
  raw: [{ ...diagnostic, line: 1, column: 1 }],
  studio: [{ ...diagnostic, line: 1, column: 1 }],
};
const shadow = {
  ...legacy,
  jobId: 'shadow',
  engineId: 'spectral-piscina-v1:' + 'c'.repeat(64),
};

describe('immutable lint comparisons', () => {
  it('accepts identical complete results from the expected engines', () => {
    expect(compareLintAnalyses(legacy, shadow).status).toBe('identical');
  });

  it.each([
    { severity: 'warn' as const },
    { code: 'other' },
    { path: '#/paths' },
    { message: 'Different' },
  ])('detects changes to %j', (change) => {
    expect(
      compareLintAnalyses(legacy, {
        ...shadow,
        raw: [{ ...diagnostic, ...change }],
      }).status,
    ).toBe('different');
  });

  it('compares raw and Studio independently', () => {
    expect(compareLintAnalyses(legacy, { ...shadow, studio: [] }).status).toBe(
      'different',
    );
  });

  it('ignores only order, retains duplicate counts and never mutates inputs', () => {
    const second = { ...diagnostic, code: 'second' };
    const a = [diagnostic, second, diagnostic];
    expect(
      compareDiagnostics(a, [diagnostic, diagnostic, second]).identical,
    ).toBe(true);
    const missing = compareDiagnostics(a, [diagnostic, second]);
    expect(missing.identical).toBe(false);
    expect(missing.onlyLeft).toEqual([diagnostic]);
    expect(a).toEqual([diagnostic, second, diagnostic]);
  });

  it.each([
    { revision: '2' },
    { projectId: 'other' },
    { generation: '2' },
    { snapshotHash: 'd'.repeat(64) },
    { rulesetVersionId: 'other' },
    { bundleHash: 'e'.repeat(64) },
    { policyId: 'other' },
    { protocolVersion: 2 },
    { engineId: 'wrong' },
  ])('refuses incompatible identities %j', (change) => {
    expect(compareLintAnalyses(legacy, { ...shadow, ...change }).status).toBe(
      'not-comparable',
    );
  });

  it.each(['degraded', 'failed'] as const)(
    'separates %s analyses from parity',
    (quality) => {
      expect(
        compareLintAnalyses(legacy, { ...shadow, quality, status: quality })
          .status,
      ).toBe('unhealthy');
      expect(
        compareLintAnalyses({ ...legacy, quality, status: quality }, shadow)
          .status,
      ).toBe('unhealthy');
    },
  );

  it('refuses historical results without quality or raw diagnostics and pending work', () => {
    expect(
      compareLintAnalyses({ ...legacy, quality: null }, shadow).status,
    ).toBe('not-comparable');
    expect(compareLintAnalyses({ ...legacy, raw: null }, shadow).status).toBe(
      'not-comparable',
    );
    expect(
      compareLintAnalyses(legacy, { ...shadow, status: 'queued' }).status,
    ).toBe('not-comparable');
  });

  it('compares positions separately, preserving their association with duplicate diagnostics', () => {
    const a = { ...diagnostic, line: 2, column: 1 },
      b = { ...diagnostic, line: 5, column: 1 };
    expect(compareDiagnostics([a, b], [b, a]).positions.status).toBe(
      'identical',
    );
    const difference = compareDiagnostics([a, b], [a, { ...b, line: 6 }]);
    expect(difference.identical).toBe(true);
    expect(difference.positions.status).toBe('different');
    expect(compareDiagnostics([diagnostic], [a]).positions.status).toBe(
      'unavailable',
    );
    expect(
      compareDiagnostics(
        [a, { ...diagnostic, code: 'no-position' }],
        [a, { ...diagnostic, code: 'no-position' }],
      ).positions,
    ).toMatchObject({ status: 'partial', compared: 1 });
  });

  it.each(['raw', 'studio'] as const)(
    'does not declare full parity when %s positions differ',
    (field) => {
      const result = compareLintAnalyses(legacy, {
        ...shadow,
        [field]: [{ ...diagnostic, line: 2, column: 1 }],
      });
      expect(result.status).toBe('different');
      expect(result).toMatchObject({
        [field]: { identical: true, positions: { status: 'different' } },
      });
    },
  );

  it('does not declare full parity for unavailable or partial positions', () => {
    expect(
      compareLintAnalyses(legacy, { ...shadow, raw: [diagnostic] }),
    ).toMatchObject({
      status: 'not-comparable',
      raw: { identical: true, positions: { status: 'unavailable' } },
    });
    const partial = [
      { ...diagnostic, line: 1, column: 1 },
      { ...diagnostic, code: 'no-position' },
    ];
    expect(
      compareLintAnalyses(
        { ...legacy, raw: partial },
        { ...shadow, raw: partial },
      ),
    ).toMatchObject({
      status: 'not-comparable',
      raw: { identical: true, positions: { status: 'partial' } },
    });
  });

  it('accepts two empty diagnostic sets without requiring nonexistent positions', () => {
    expect(
      compareLintAnalyses(
        { ...legacy, raw: [], studio: [] },
        { ...shadow, raw: [], studio: [] },
      ).status,
    ).toBe('identical');
  });
});
