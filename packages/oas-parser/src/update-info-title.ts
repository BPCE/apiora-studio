import { parse, stringify } from 'yaml';

export const updateOpenApiInfoTitleInYaml = (
  yamlContent: string,
  title: string,
): string => {
  const doc = parse(yamlContent);
  if (!doc || typeof doc !== 'object') {
    throw new Error('Invalid OpenAPI YAML document');
  }

  const record = doc as Record<string, unknown>;
  const info =
    record.info && typeof record.info === 'object'
      ? (record.info as Record<string, unknown>)
      : {};
  // Replacement with the same title must preserve comments, aliases and scalar spelling.
  if (info.title === title) return yamlContent;

  info.title = title;
  record.info = info;

  return stringify(record);
};
