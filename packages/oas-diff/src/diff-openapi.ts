import { checkOpenApi } from '@apiora/oas-parser';

import { toCanonicalJson } from './canonicalize';
import { alignLinePairs } from './line-diff';
import { collectSemanticChanges } from './semantic-diff';
import type { DiffOpenApiResult, DiffSummary } from './types';

const parseSpec = (
  content: string,
  label: string,
): { ok: true; document: Record<string, unknown> } | { ok: false; error: string } => {
  if (!content.trim()) {
    return { ok: false, error: `${label} is empty.` };
  }

  const result = checkOpenApi(content, { level: 'syntax' });
  if (!result.ok || !result.document) {
    const message = result.problems[0]?.message ?? 'Invalid OpenAPI document.';
    return { ok: false, error: `${label}: ${message}` };
  }

  return { ok: true, document: result.document };
};

export const diffOpenApi = (olderYaml: string, newerYaml: string): DiffOpenApiResult => {
  const older = parseSpec(olderYaml, 'Spec 1');
  if (!older.ok) {
    return older;
  }

  const newer = parseSpec(newerYaml, 'Spec 2');
  if (!newer.ok) {
    return newer;
  }

  const changes = collectSemanticChanges(older.document, newer.document);
  const summary: DiffSummary = { added: 0, removed: 0, changed: 0 };
  for (const change of changes) {
    if (change.op === 'add') {
      summary.added += 1;
    } else if (change.op === 'remove') {
      summary.removed += 1;
    } else {
      summary.changed += 1;
    }
  }

  return {
    ok: true,
    identical: changes.length === 0,
    summary,
    changes,
    lines: alignLinePairs(toCanonicalJson(older.document), toCanonicalJson(newer.document)),
  };
};
