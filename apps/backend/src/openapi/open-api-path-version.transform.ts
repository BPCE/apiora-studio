import type { OpenAPIObject } from '@nestjs/swagger';

/**
 * Rewrites `paths` keys from `/v1/resource` to `/resource` so the URI version
 * is carried by `servers[].url` instead of each path. Runtime routes are unchanged.
 */
export function stripUriVersionPrefixFromOpenApiPaths(
  document: OpenAPIObject,
  uriVersionPrefix: string,
): void {
  if (!document.paths) {
    return;
  }

  const prefix = uriVersionPrefix.startsWith('/')
    ? uriVersionPrefix
    : `/${uriVersionPrefix}`;

  const nextPaths: NonNullable<OpenAPIObject['paths']> = {};

  for (const [pathKey, pathItem] of Object.entries(document.paths)) {
    if (pathKey === prefix || pathKey.startsWith(`${prefix}/`)) {
      const withoutVersion = pathKey.slice(prefix.length);
      const newKey = withoutVersion.length > 0 ? withoutVersion : '/';
      nextPaths[newKey] = pathItem;
    } else {
      nextPaths[pathKey] = pathItem;
    }
  }

  document.paths = nextPaths;
}
