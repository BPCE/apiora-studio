export const buildInitialOpenApiSpecYaml = (params: {
  title: string;
  specVersion: string;
  documentVersion: string;
}): string => {
  const lines = [
    `openapi: ${params.specVersion}`,
    'info:',
    `  title: ${escapeYamlScalar(params.title)}`,
    `  version: ${params.documentVersion}`,
    'paths: {}',
    '',
  ];
  return lines.join('\n');
};

const escapeYamlScalar = (value: string): string => {
  if (/^[\w\s.-]+$/u.test(value) && !value.includes(':')) {
    return value;
  }
  return JSON.stringify(value);
};
