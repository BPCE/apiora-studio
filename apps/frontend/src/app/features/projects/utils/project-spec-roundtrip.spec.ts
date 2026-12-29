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
  applyFormExport,
  bootstrapSessionAfterPageHydrate,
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

describe('Code Editor admission uses the complete source', () => {
  it.each([19_999, 20_000, 20_001])('does not materialize default forms at %i lines', (lines) => {
    const source = HEADER + '\n# 🚀'.repeat(lines - 3);
    const session = new ProjectSpecSessionService();
    hydrateSessionFromServer(session, PROJECT_ID, source);
    for (const title of ['Orders', 'Billing']) {
      const edit = source.replace('Catalog', title);
      applyCodeEditorYaml(session, PROJECT_ID, edit);
      const full = resolveSessionPersistYaml(session, PROJECT_ID, '');
      expect(full).toBe(edit);
      checkAdmission(full, lines);
      expect(session.hasOversizedDraft(PROJECT_ID)).toBe(lines > 20000);
    }
  });

  it.each([499_999, 500_000, 500_001])('counts hidden metadata within %i units', (size) => {
    const block = "x-apiora-custom: {note: '🚀'} # retained\r\n";
    const visible = (HEADER.replaceAll('\n', '\r\n') + '\r\n#').padEnd(size - block.length, 'a');
    const session = new ProjectSpecSessionService();
    hydrateSessionFromServer(session, PROJECT_ID, block + visible);
    const edit = visible.replace('Catalog', 'Billing');
    applyCodeEditorYaml(session, PROJECT_ID, edit);
    const complete = resolveSessionPersistYaml(session, PROJECT_ID, '');
    expect(complete).toBe(block + edit);
    expect(resolveEditorYaml(session, PROJECT_ID, '')).toBe(edit);
    checkAdmission(complete, 5);
    expect(session.hasOversizedDraft(PROJECT_ID)).toBe(size > 500000);
  });

  it.each(['x-apiora-needs: {}\n', 'x-apiora-custom:\n  note: |-\n    🚀  \n  copy: *key\n'])(
    'keeps existing blocks exactly across repeated edits',
    (block) => {
      const session = new ProjectSpecSessionService();
      const visible = HEADER + '\nx-template: &key {type: string}\nx-copy: *key\n';
      hydrateSessionFromServer(session, PROJECT_ID, visible + block);
      for (const title of ['Orders', 'Billing']) {
        const edit = visible.replace('Catalog', title);
        applyCodeEditorYaml(session, PROJECT_ID, edit);
        expect(resolveSessionPersistYaml(session, PROJECT_ID, '')).toBe(edit + block);
        expect(resolveEditorYaml(session, PROJECT_ID, '')).toBe(edit);
      }
    },
  );
});

it('keeps interleaved metadata in place when editing either side of it', () => {
  const block = "x-apiora-custom: {note: '🚀'} # keep this comment\n";
  const source = HEADER + '\n' + block + 'x-note: |-\n  original  ';
  const session = new ProjectSpecSessionService();
  hydrateSessionFromServer(session, PROJECT_ID, source);
  const title = source.replace('Catalog', 'Billing');
  for (const edit of [title, title.replace('original', 'changed')]) {
    applyCodeEditorYaml(session, PROJECT_ID, edit.replace(block, ''));
    expect(resolveSessionPersistYaml(session, PROJECT_ID, '')).toBe(edit);
  }
});

it('keeps metadata-only form changes across navigation and the next public edit', () => {
  const session = new ProjectSpecSessionService();
  const visible = HEADER + '\n';
  const original = 'x-apiora-needs: {whos: Readers}\n';
  const changed = 'x-apiora-needs: {whos: Editors}\n';
  hydrateSessionFromServer(session, PROJECT_ID, visible + original);
  applyFormExport(session, PROJECT_ID, visible, visible + changed);
  const completed = resolveSessionPersistYaml(session, PROJECT_ID, '');
  expect(completed).toContain(changed);
  expect(completed).not.toContain(original);
  bootstrapSessionAfterPageHydrate(session, PROJECT_ID, completed);
  const edited = visible.replace('Catalog', 'Billing');
  applyCodeEditorYaml(session, PROJECT_ID, edited);
  expect(resolveSessionPersistYaml(session, PROJECT_ID, '')).toBe(edited + changed);
  expect(resolveEditorYaml(session, PROJECT_ID, '')).toBe(edited);
});

describe('private source through independent Code Editor sessions', () => {
  const blocks = [
    "x-apiora-needs: {apioraNeedsVersion: 1, whos: 'Reviewers'}",
    'x-apiora-endpoints: {apioraEndpointsVersion: 1, endpoints: []}',
    'x-apiora-modeling-request-bodies: {apioraModelingEndpointSchemasVersion: 1, schemas: {}}',
    'x-apiora-modeling-responses: {apioraModelingEndpointSchemasVersion: 1, schemas: {}}',
    'x-apiora-modeling-parameters: {apioraModelingParametersVersion: 1, parameters: []}',
  ];

  it.each([0, 2, 5])(
    'reopens exactly %i private blocks and reimports only the exported public contract',
    (count) => {
      const visible = HEADER + '\n';
      const privateSource = blocks
        .slice(0, count)
        .map((line) => line + '\n')
        .join('');
      const session = new ProjectSpecSessionService();
      hydrateSessionFromServer(session, PROJECT_ID, visible + privateSource);
      const edited = visible.replace('Catalog', 'Invoices');
      applyCodeEditorYaml(session, PROJECT_ID, edited);
      const saved = resolveSessionPersistYaml(session, PROJECT_ID, '');
      expect(saved).toBe(edited + privateSource);
      const reopened = new ProjectSpecSessionService();
      hydrateSessionFromServer(reopened, PROJECT_ID, saved);
      const downloaded = resolveEditorYaml(reopened, PROJECT_ID, '');
      expect(downloaded).toBe(edited);
      expect(resolveSessionPersistYaml(reopened, PROJECT_ID, '')).toBe(saved);
      const other = randomUUID();
      hydrateSessionFromServer(reopened, other, downloaded);
      expect(resolveSessionPersistYaml(reopened, other, '')).toBe(edited);
      expect(resolveSessionPersistYaml(reopened, PROJECT_ID, '')).toBe(saved);
    },
  );

  it('replaces public regions around multiple private blocks without losing their values', () => {
    const initial = [
      'openapi: 3.1.0',
      blocks[0],
      'info: {title: Before, version: 1.0.0}',
      blocks[1],
      "x-apiora-custom: {note: '🚀'}",
      'paths: {}',
    ].join('\n');
    const replacement = [
      '# replacement',
      'openapi: 3.1.0',
      'info: {title: After, version: 2.0.0}',
      'x-public: &base {type: string}',
      'x-copy: *base',
      'paths: {}',
      'x-note: |-',
      '  preserve  ',
      '',
    ].join('\n');
    const session = new ProjectSpecSessionService();
    hydrateSessionFromServer(session, PROJECT_ID, initial);
    applyCodeEditorYaml(session, PROJECT_ID, replacement);
    const saved = resolveSessionPersistYaml(session, PROJECT_ID, '');
    expect(parse(saved)).toEqual({
      ...parse(replacement),
      ...parse(blocks.slice(0, 2).join('\n')),
      'x-apiora-custom': { note: '🚀' },
    });
    const reopened = new ProjectSpecSessionService();
    hydrateSessionFromServer(reopened, PROJECT_ID, saved);
    expect(resolveEditorYaml(reopened, PROJECT_ID, '')).toBe(replacement);
  });
});

describe('public edits preserve private YAML alias values', () => {
  const catalog = 'openapi: 3.1.0\ninfo:\n  title: Catalog\n  version: 1.0.0\npaths: {}\n\n';
  const template = 'x-template: &shared\n  type: string\n\n';
  const privateBlock = 'x-apiora-custom:\n  configuration: *shared\n';

  function edit(source: string, visible: string): string {
    const session = new ProjectSpecSessionService();
    hydrateSessionFromServer(session, PROJECT_ID, source);
    applyCodeEditorYaml(session, PROJECT_ID, visible);
    const saved = resolveSessionPersistYaml(session, PROJECT_ID, '');
    const reopened = new ProjectSpecSessionService();
    hydrateSessionFromServer(reopened, PROJECT_ID, saved);
    expect(resolveEditorYaml(reopened, PROJECT_ID, '')).toBe(visible);
    return saved;
  }

  it.each([
    ['removed', ''],
    ['renamed', template.replace('&shared', '&other')],
    ['changed', template.replace('string', 'integer')],
    ['shadowed', template + 'x-shadow: &shared {type: boolean}\n'],
  ])('retains the original configuration when the anchor is %s', (_, replacement) => {
    const saved = edit(catalog + template + privateBlock, catalog + replacement);
    expect(parse(saved)['x-apiora-custom']).toEqual({ configuration: { type: 'string' } });
  });

  it.each(["'x-apiora-custom'", '"x-\\u0061piora-custom"'])(
    'recognizes %s by its decoded key',
    (key) => {
      const source = catalog + template + privateBlock.replace('x-apiora-custom', key);
      const session = new ProjectSpecSessionService();
      hydrateSessionFromServer(session, PROJECT_ID, source);
      expect(resolveEditorYaml(session, PROJECT_ID, '')).toBe(catalog + template);
      expect(parse(edit(source, catalog))).toEqual({
        ...parse(catalog),
        'x-apiora-custom': { configuration: { type: 'string' } },
      });
    },
  );

  it('keeps both private values when rewriting around interleaved blocks', () => {
    const source =
      catalog + template + privateBlock + 'x-end: 1\nx-apiora-needs: {copy: *shared}\n';
    const visible = catalog.replace('Catalog', 'Products') + 'x-end: 2\n';
    expect(parse(edit(source, visible))).toEqual({
      ...parse(visible),
      'x-apiora-custom': { configuration: { type: 'string' } },
      'x-apiora-needs': { copy: { type: 'string' } },
    });
  });

  it('preserves the merge source independently of a changed public template', () => {
    const source = catalog + template + 'x-apiora-custom:\n  <<: *shared\n  note: ok\n';
    const saved = edit(source, catalog + template.replace('string', 'integer'));
    for (const merge of [false, true])
      expect(parse(saved, { merge })['x-apiora-custom']).toEqual(
        parse(source, { merge })['x-apiora-custom'],
      );
  });

  it('keeps the original binding across a later shadow and interleaved private aliases', () => {
    const source =
      catalog +
      template +
      privateBlock +
      'x-later: &shared {type: integer}\nx-apiora-needs: {copy: *shared}\n';
    const visible = catalog + 'x-later: &shared {type: integer}\n';
    const saved = parse(edit(source, visible));
    expect(saved['x-apiora-custom']).toEqual({ configuration: { type: 'string' } });
    expect(saved['x-apiora-needs']).toEqual({ copy: { type: 'integer' } });
  });

  it.each([20000, 20001])('counts materialized private aliases at %i lines', (lines) => {
    const source = catalog + template + privateBlock;
    const complete = edit(source, catalog);
    const padding = '# pad\n'.repeat(lines - countOpenApiContentLines(complete));
    const saved = edit(source, catalog + padding);
    expect(parse(saved)['x-apiora-custom']).toEqual({ configuration: { type: 'string' } });
    checkAdmission(saved, lines);
  });

  it('retains the existing whole-source projection for a public alias of a private anchor', () => {
    const source = catalog + 'x-apiora-custom: &private {type: string}\nx-public: *private\n';
    const changed = source.replace('Catalog', 'Products');
    expect(edit(source, changed)).toBe(changed);
  });
});
