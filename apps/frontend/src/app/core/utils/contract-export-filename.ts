import {
  detectSpecIdentity,
  parseOpenApiInfoFields,
  parseProjectSpecYaml,
} from '@apiora/oas-parser';

/** Derive metadata from the exported document, never from the latest project version. */
export function contractExportFilename(content: string, extension: 'yaml' | 'json'): string {
  const parsed = parseProjectSpecYaml(content);
  if (!parsed.valid) return `openapi.${extension}`;

  const document = parsed.document;
  const info = parseOpenApiInfoFields(document);
  const name =
    (info.title ?? '')
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
      .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'openapi';
  const apiMajor = readMajorVersion(info.version);

  // The detector defaults missing identities; exports must not invent a version.
  const hasIdentity = ['swagger', 'openapi'].some((key) => {
    const value = document[key];
    return (
      (typeof value === 'string' && value.trim() !== '') ||
      (typeof value === 'number' && Number.isFinite(value))
    );
  });
  const oasMajor = hasIdentity ? readMajorVersion(detectSpecIdentity(document).version) : null;

  return (
    [name, apiMajor === null ? null : `v${apiMajor}`, oasMajor === null ? null : `oas${oasMajor}`]
      .filter((part) => part !== null)
      .join('-') + `.${extension}`
  );
}

function readMajorVersion(version: string | null): string | null {
  return (
    version?.match(
      /^(0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){0,2}(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/,
    )?.[1] ?? null
  );
}
