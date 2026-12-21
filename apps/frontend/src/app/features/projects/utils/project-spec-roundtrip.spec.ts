import { randomUUID } from 'node:crypto';
import {
  CheckOasRequestSchema,
  countOpenApiContentLines,
  ImportProjectRequestSchema,
  PutProjectSpecRequestSchema,
  ProjectSpecResponseSchema,
  isOasCheckContentTooLarge,
  isOpenApiStudioContentTooLarge,
} from '@apiora/contracts';
import { normalizeOpenApiImportToYaml } from '@apiora/studio-spec';
import { parse, parseDocument } from 'yaml';
import { describe, expect, it } from 'vitest';

import { ProjectSpecSessionService } from '../services/project-spec-session.service';
import { resolveSessionPersistYaml } from './project-spec-persist.util';
import {
  applyCodeEditorYaml,
  hydrateSessionFromServer,
  resolveEditorYaml,
  resolveHydrateContent,
} from './project-spec-session.engine';

const PROJECT_ID = randomUUID();
const HEADER = 'openapi: 3.1.0\ninfo: { title: Catalog, version: 1.0.0 }\npaths: {}';

function checkAdmission(content: string, lines: number): void {
  const allowed = lines <= 20_000 && content.length <= 500_000;
  expect(countOpenApiContentLines(content)).toBe(lines);
  expect(isOpenApiStudioContentTooLarge(content)).toBe(!allowed);
  expect(isOasCheckContentTooLarge(content)).toBe(!allowed);
  expect(ImportProjectRequestSchema.safeParse({ content }).success).toBe(allowed);
  expect(ImportProjectRequestSchema.safeParse({ content, projectId: PROJECT_ID }).success).toBe(
    allowed,
  );
  expect(PutProjectSpecRequestSchema.safeParse({ content }).success).toBe(allowed);
  expect(ProjectSpecResponseSchema.parse({ format: 'yaml', content }).content).toBe(content);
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

it.each(['|+', '>+'])(
  'hydrates the exact local %s revision despite whitespace-only changes',
  (indicator) => {
    const remote = HEADER + '\nx-note: ' + indicator + '\n  text\n';
    for (const draft of [remote + '\n', remote.slice(0, -1) + '  \n']) {
      const session = new ProjectSpecSessionService();
      hydrateSessionFromServer(session, PROJECT_ID, draft);
      expect(parse(draft)).not.toEqual(parse(remote));
      expect(resolveHydrateContent(PROJECT_ID, remote, session)).toBe(draft);
    }
  },
);

it.each([499_999, 500_000, 500_001])(
  'checks all %i units before and after YAML serialization',
  (size) => {
    const source = (HEADER + '\nx-note: ').padEnd(size, 'a');
    const serialized = parseDocument(source).toString({ lineWidth: 0 });
    expect(serialized).toBe(source + '\n');
    checkAdmission(source, 4);
    checkAdmission(serialized, 4);
    const session = new ProjectSpecSessionService();
    applyCodeEditorYaml(session, PROJECT_ID, serialized, serialized);
    expect(resolveSessionPersistYaml(session, PROJECT_ID, source)).toBe(serialized);
    expect(resolveEditorYaml(session, PROJECT_ID, source)).toBe(serialized);
    // A user can shorten an oversized draft and retry without discarding the revision.
    if (serialized.length > 500_000) {
      const corrected = HEADER + '\nx-note: shorter\n';
      applyCodeEditorYaml(session, PROJECT_ID, corrected, corrected);
      checkAdmission(resolveEditorYaml(session, PROJECT_ID, serialized), 4);
    }
  },
);

describe('editor persistence with private Studio metadata', () => {
  it('keeps diagnostics aligned when comments follow the last public property', () => {
    const source = '# first\n' + HEADER + '\n# last\n';
    const session = new ProjectSpecSessionService();
    applyCodeEditorYaml(session, PROJECT_ID, source, HEADER + '\nx-apiora-needs: {whos: Teams}\n');
    expect(resolveSessionPersistYaml(session, PROJECT_ID, '').startsWith(source)).toBe(true);
  });

  it.each([
    HEADER + '\n# comment\nx-note: |+\n  final  ',
    HEADER + '\nx-note: >+\n  final  \n\n',
    HEADER.replaceAll('\n', '\r\n') + '\r\n# retain\r\n',
    '---\n' + HEADER + '\n...\n',
    '{openapi: 3.1.0, info: {title: Demo, version: 1.0.0}, paths: {}}',
  ])('restores the original bytes after a fresh session for %s', (source) => {
    const session = new ProjectSpecSessionService();
    applyCodeEditorYaml(session, PROJECT_ID, source, HEADER + '\nx-apiora-needs: {whos: Teams}\n');
    const saved = resolveSessionPersistYaml(session, PROJECT_ID, '');
    expect(parse(saved)).toEqual({ ...parse(source), 'x-apiora-needs': { whos: 'Teams' } });
    const reopened = new ProjectSpecSessionService();
    hydrateSessionFromServer(reopened, PROJECT_ID, saved);
    expect(resolveEditorYaml(reopened, PROJECT_ID, '')).toBe(source);
  });
});

describe.each([19_999, 20_000, 20_001])('combined limits at %i lines', (lines) => {
  it.each([499_999, 500_000, 500_001])(
    'checks %i UTF-16 units including the BOM and final CRLF',
    (size) => {
      const source =
        '\uFEFF' +
        HEADER.replaceAll('\n', '\r\n') +
        '\r\nx-node: &node { $ref: "#/x-node" }\r\nx-copy: *node' +
        '\r\n# 🚀'.repeat(lines - 5);
      const content = source.padEnd(size - 2, '界') + '\r\n';
      expect(content.length).toBe(size);
      checkAdmission(content, lines);
    },
  );
});
