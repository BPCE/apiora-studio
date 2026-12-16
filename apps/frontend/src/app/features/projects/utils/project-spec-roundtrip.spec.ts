import { randomUUID } from 'node:crypto';
import {
  CheckOasRequestSchema,
  countOpenApiContentLines,
  ImportProjectRequestSchema,
  isOasCheckContentTooLarge,
  isOpenApiStudioContentTooLarge,
} from '@apiora/contracts';
import { normalizeOpenApiImportToYaml } from '@apiora/studio-spec';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';

import { ProjectSpecSessionService } from '../services/project-spec-session.service';
import { resolveSessionPersistYaml } from './project-spec-persist.util';
import {
  applyCodeEditorYaml,
  hydrateSessionFromServer,
  resolveEditorYaml,
} from './project-spec-session.engine';

const PROJECT_ID = randomUUID();
const HEADER = 'openapi: 3.1.0\ninfo: { title: Catalog, version: 1.0.0 }\npaths: {}';

function checkAdmission(content: string, lines: number): void {
  const allowed = lines <= 20_000 && content.length <= 500_000;
  expect(countOpenApiContentLines(content)).toBe(lines);
  expect(isOpenApiStudioContentTooLarge(content)).toBe(!allowed);
  expect(isOasCheckContentTooLarge(content)).toBe(!allowed);
  expect(ImportProjectRequestSchema.safeParse({ content }).success).toBe(allowed);
  expect(CheckOasRequestSchema.safeParse({ content }).success).toBe(allowed);
}

describe.each(['\n', '\r\n'])('contract line endings %j', (eol) => {
  it.each([19_999, 20_000, 20_001])('counts %i lines with or without a terminator', (lines) => {
    const source = '\uFEFF' + HEADER.replaceAll('\n', eol) + (eol + '#').repeat(lines - 3);
    checkAdmission(source, lines);
    checkAdmission(source + eol, lines);
    checkAdmission(source + eol.repeat(3), lines + 2);
  });

  it.each(['|', '|+', '|-', '>', '>+', '>-'])(
    'preserves %s during hydration and pending edits',
    (indicator) => {
      const source = [
        HEADER,
        '# preserve',
        'x-template: &base {name: sample}',
        'x-copy: *base',
        'x-note: ' + indicator,
        '  first',
        '  last  ',
        '',
        '',
        '',
      ]
        .join('\n')
        .replaceAll('\n', eol);
      expect(normalizeOpenApiImportToYaml('\uFEFF' + source)).toEqual({ ok: true, yaml: source });
      const session = new ProjectSpecSessionService();
      hydrateSessionFromServer(session, PROJECT_ID, source);
      expect(resolveEditorYaml(session, PROJECT_ID, '')).toBe(source);
      expect(resolveSessionPersistYaml(session, PROJECT_ID, '')).toBe(source);
      const edited = source.replace('Catalog', 'Products');
      applyCodeEditorYaml(session, PROJECT_ID, edited, edited);
      const exported = resolveEditorYaml(session, PROJECT_ID, source);
      expect(exported).toBe(edited);
      expect(resolveSessionPersistYaml(session, PROJECT_ID, source)).toBe(edited);
      expect(parse(exported)).toEqual(parse(edited));
    },
  );
});

it('counts empty lines and retains the character ceiling including the final LF', () => {
  expect(countOpenApiContentLines('')).toBe(0);
  expect(countOpenApiContentLines('\n\n')).toBe(2);
  checkAdmission('#'.repeat(499_999) + '\n', 1);
  checkAdmission('#'.repeat(500_000) + '\n', 1);
});

it('admits converted JSON without counting a phantom final line', () => {
  const doc = { openapi: '3.1.0', 'x-note': 'last\n\n' };
  const result = normalizeOpenApiImportToYaml(JSON.stringify(doc));
  if (!result.ok) throw new Error(result.error);
  expect(parse(result.yaml)).toEqual(doc);
  checkAdmission(result.yaml, result.yaml.match(/\n/g)?.length ?? 0);
});
