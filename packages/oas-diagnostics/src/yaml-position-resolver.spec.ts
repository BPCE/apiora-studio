import { describe, expect, it, vi } from 'vitest';
import * as yaml from 'yaml';
import type { OpenApiDiagnostic } from './types';
import { attachYamlPositions } from './attach-positions';
import { createYamlPositionResolver } from './yaml-position-resolver';

vi.mock('yaml', async (importOriginal) => {
  const actual = await importOriginal<typeof yaml>();
  return { ...actual, parseDocument: vi.fn(actual.parseDocument) };
});

const SOURCE = 'info:\n  title: Demo\n';
const diagnostic = (line = 1): OpenApiDiagnostic => ({
  code: 'missing-version',
  message: 'A version is required.',
  severity: 'error',
  path: '#/info/version',
  line,
  column: 7,
});

describe('operation-bound YAML positions', () => {
  it('parses at most once for a batch and falls back to the existing parent', () => {
    vi.mocked(yaml.parseDocument).mockClear();
    const positioned = attachYamlPositions(
      Array.from({ length: 200 }, () => diagnostic()),
      SOURCE,
    );
    expect(positioned.every((item) => item.line === 1 && item.column === 7)).toBe(true);
    expect(yaml.parseDocument).toHaveBeenCalledTimes(1);
  });

  it('does not parse empty batches or diagnostics with precise Spectral ranges', () => {
    vi.mocked(yaml.parseDocument).mockClear();
    expect(attachYamlPositions([], SOURCE)).toEqual([]);
    const precise = diagnostic(8);
    expect(attachYamlPositions([precise], SOURCE)[0]).toBe(precise);
    expect(yaml.parseDocument).not.toHaveBeenCalled();
  });

  it('reuses an existing AST without parsing and keeps source indexes isolated', () => {
    const parsed = yaml.parseDocument(SOURCE);
    vi.mocked(yaml.parseDocument).mockClear();
    const first = createYamlPositionResolver(SOURCE, parsed);
    expect(first('#/info/title')).toBe(1);
    expect(yaml.parseDocument).not.toHaveBeenCalled();
    const second = createYamlPositionResolver('# Added line\n' + SOURCE);
    expect(second('#/info/title')).toBe(2);
    expect(first('#/info/title')).toBe(1);
  });
});
