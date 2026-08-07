/** Specs at/above this size (UTF-16 code units ≈ bytes for ASCII YAML) get the "large contract" UX. */
export const LARGE_OPENAPI_IMPORT_CHARS = 100_000;

export function isLargeOpenApiImport(yaml: string): boolean {
  return yaml.length >= LARGE_OPENAPI_IMPORT_CHARS;
}
