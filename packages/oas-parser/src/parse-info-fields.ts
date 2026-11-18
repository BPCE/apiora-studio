import { parse } from 'yaml';

export interface OpenApiInfoFields {
  title: string | null;
  version: string | null;
  description: string;
}

export const parseOpenApiInfoFieldsFromYaml = (
  yamlContent: string,
): OpenApiInfoFields => {
  try {
    return parseOpenApiInfoFields(parse(yamlContent));
  } catch {
    return { title: null, version: null, description: '' };
  }
};

export const parseOpenApiInfoFields = (doc: unknown): OpenApiInfoFields => {
  if (!doc || typeof doc !== 'object') {
    return { title: null, version: null, description: '' };
  }

  const record = doc as Record<string, unknown>;
  const info =
    record.info && typeof record.info === 'object'
      ? (record.info as Record<string, unknown>)
      : null;

  if (!info) {
    return { title: null, version: null, description: '' };
  }

  const title =
    typeof info.title === 'string' && info.title.trim()
      ? info.title.trim()
      : null;
  const version =
    typeof info.version === 'string' && info.version.trim()
      ? info.version.trim()
      : null;
  const description =
    typeof info.description === 'string' ? info.description.trim() : '';

  return { title, version, description };
};
