import { dump, load } from 'js-yaml';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Angular Vitest remaps import.meta.url; resolve from the frontend package root.
const fixturePath = join(process.cwd(), 'testing/fixtures/petstore.openapi.yaml');

export const PETSTORE_YAML = readFileSync(fixturePath, 'utf8');

export const MINIMAL_PROJECT_YAML = `openapi: 3.0.0
info:
  title: rere
  version: 1.0.0
paths: {}
components:
  schemas: {}
`;

const HTTP_METHODS = new Set([
  'get',
  'put',
  'post',
  'delete',
  'options',
  'head',
  'patch',
  'trace',
]);

/** Same path/ops as locked, responses stripped (simulates Info-form export). */
export function buildStubbyFormRebuild(
  lockedYaml: string,
  infoOverrides: Record<string, unknown> = {},
): string {
  const doc = load(lockedYaml) as Record<string, unknown>;
  const lockedInfo =
    doc['info'] && typeof doc['info'] === 'object' && !Array.isArray(doc['info'])
      ? ({ ...(doc['info'] as Record<string, unknown>) } as Record<string, unknown>)
      : {};
  doc['info'] = { ...lockedInfo, ...infoOverrides };

  const paths =
    doc['paths'] && typeof doc['paths'] === 'object' && !Array.isArray(doc['paths'])
      ? (doc['paths'] as Record<string, unknown>)
      : {};
  const stubbyPaths: Record<string, unknown> = {};

  for (const [path, item] of Object.entries(paths)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      stubbyPaths[path] = item;
      continue;
    }
    const stubbyItem: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(item as Record<string, unknown>)) {
      if (!HTTP_METHODS.has(key.toLowerCase())) {
        stubbyItem[key] = value;
        continue;
      }
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        stubbyItem[key] = value;
        continue;
      }
      const op = value as Record<string, unknown>;
      const responses =
        op['responses'] && typeof op['responses'] === 'object' && !Array.isArray(op['responses'])
          ? (op['responses'] as Record<string, unknown>)
          : {};
      const stubResponses: Record<string, unknown> = {};
      for (const [status, body] of Object.entries(responses)) {
        const description =
          body && typeof body === 'object' && !Array.isArray(body)
            ? String((body as Record<string, unknown>)['description'] ?? '')
            : '';
        stubResponses[status] = { description };
      }
      stubbyItem[key] = {
        ...(Array.isArray(op['tags']) ? { tags: op['tags'] } : {}),
        ...(op['summary'] != null ? { summary: op['summary'] } : {}),
        responses: stubResponses,
      };
    }
    stubbyPaths[path] = stubbyItem;
  }

  doc['paths'] = stubbyPaths;
  return dump(doc, { lineWidth: -1, noRefs: true });
}

export function yamlSectionAfter(yaml: string, marker: string): string {
  const index = yaml.indexOf(marker);
  return index < 0 ? '' : yaml.slice(index);
}
