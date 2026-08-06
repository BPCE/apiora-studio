import { parse } from 'yaml';

export interface OpenApiInfoFields {
  title: string | null;
  version: string | null;
}

export const parseOpenApiInfoFieldsFromYaml = (
  yamlContent: string,
): OpenApiInfoFields => {
  try {
    const doc = parse(yamlContent);
    if (!doc || typeof doc !== 'object') {
      return { title: null, version: null };
    }

    const record = doc as Record<string, unknown>;
    const info =
      record.info && typeof record.info === 'object'
        ? (record.info as Record<string, unknown>)
        : null;

    if (!info) {
      return { title: null, version: null };
    }

    const title =
      typeof info.title === 'string' && info.title.trim()
        ? info.title.trim()
        : null;
    const version =
      typeof info.version === 'string' && info.version.trim()
        ? info.version.trim()
        : null;

    return { title, version };
  } catch {
    return { title: null, version: null };
  }
};
