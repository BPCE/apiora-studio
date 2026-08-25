export const YAML_ACCEPT_TYPES = new Set([
  'text/yaml',
  'application/yaml',
  'application/x-yaml',
]);

const parseAcceptRange = (part: string): { type: string; q: number } | null => {
  const [rawType, ...params] = part.split(';').map((item) => item.trim());
  if (!rawType) {
    return null;
  }

  let q = 1;
  for (const param of params) {
    const [key, value] = param.split('=').map((item) => item.trim());
    if (key === 'q' && value) {
      const parsed = Number(value);
      if (!Number.isNaN(parsed)) {
        q = parsed;
      }
    }
  }

  return { type: rawType.toLowerCase(), q };
};

/** True when Accept prefers raw YAML over the JSON `{ format, content }` envelope. */
export const prefersRawYaml = (acceptHeader: string | undefined): boolean => {
  if (!acceptHeader?.trim()) {
    return false;
  }

  let yamlQ = Number.NEGATIVE_INFINITY;
  let jsonQ = Number.NEGATIVE_INFINITY;

  for (const part of acceptHeader.split(',')) {
    const range = parseAcceptRange(part);
    if (!range) {
      continue;
    }
    if (YAML_ACCEPT_TYPES.has(range.type)) {
      yamlQ = Math.max(yamlQ, range.q);
    }
    if (range.type === 'application/json') {
      jsonQ = Math.max(jsonQ, range.q);
    }
  }

  if (yamlQ < 0) {
    return false;
  }
  if (jsonQ < 0) {
    return true;
  }
  return yamlQ > jsonQ;
};
