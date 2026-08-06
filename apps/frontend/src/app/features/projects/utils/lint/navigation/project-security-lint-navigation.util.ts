import type { ProjectLintDiagnosticResponse } from '@apiora/contracts';

import { buildLintHaystack, includesToken } from '../core/project-lint-text.util';
import { decodeJsonPointerSegment } from '../core/project-lint-pointer.util';

export type ProjectSecurityLintFieldSuffix =
  | 'name'
  | 'type'
  | 'settings'
  | 'api-key-in'
  | 'api-key-name'
  | 'oauth-flows'
  | 'oauth-token-url'
  | 'oauth-auth-url'
  | 'oauth-scopes'
  | 'openid-url';

export type ProjectSecurityLintFieldId = `security-scheme-${number}-${ProjectSecurityLintFieldSuffix}`;

const buildHaystack = buildLintHaystack;

const findSchemeIndex = (
  schemeKey: string,
  schemes: ReadonlyArray<{ name: string }>,
): number => {
  const normalizedKey = schemeKey.trim();
  return schemes.findIndex((scheme) => scheme.name.trim() === normalizedKey);
};

const parseSecuritySchemePointer = (
  path: string,
): { schemeKey: string; propertyPath: string[] } | null => {
  const oas3Match = path.match(/#\/components\/securitySchemes\/([^/]+)(?:\/(.*))?/i);
  if (oas3Match) {
    const schemeKey = decodeJsonPointerSegment(oas3Match[1]);
    const propertyPath = (oas3Match[2] ?? '')
      .split('/')
      .filter(Boolean)
      .map(decodeJsonPointerSegment);
    return { schemeKey, propertyPath };
  }

  const legacyMatch = path.match(/#\/securityDefinitions\/([^/]+)(?:\/(.*))?/i);
  if (legacyMatch) {
    const schemeKey = decodeJsonPointerSegment(legacyMatch[1]);
    const propertyPath = (legacyMatch[2] ?? '')
      .split('/')
      .filter(Boolean)
      .map(decodeJsonPointerSegment);
    return { schemeKey, propertyPath };
  }

  return null;
};

const inferSecuritySchemeFieldSuffix = (
  propertyPath: string[],
  diagnostic: Pick<ProjectLintDiagnosticResponse, 'path' | 'code' | 'message'>,
): ProjectSecurityLintFieldSuffix => {
  // Scheme key pointer only (e.g. #/components/securitySchemes/BearerAuth).
  // Resolve to the name field before haystack heuristics: scheme names like
  // "BearerAuth" would otherwise match the "bearer" token and map to type.
  if (propertyPath.length === 0) {
    return 'name';
  }

  const haystack = buildHaystack(diagnostic);
  const leaf = propertyPath.at(-1)?.toLowerCase() ?? '';

  if (leaf === 'type' || leaf === 'scheme' || leaf === 'bearerformat') {
    return 'type';
  }

  if (leaf === 'in') {
    return 'api-key-in';
  }

  if (leaf === 'name') {
    return 'api-key-name';
  }

  if (propertyPath.some((segment) => segment.toLowerCase() === 'flows') || leaf === 'flows') {
    return 'oauth-flows';
  }

  if (leaf === 'tokenurl') {
    return 'oauth-token-url';
  }

  if (leaf === 'authorizationurl') {
    return 'oauth-auth-url';
  }

  if (leaf === 'scopes') {
    return 'oauth-scopes';
  }

  if (leaf === 'openidconnecturl') {
    return 'openid-url';
  }

  if (propertyPath.length === 0) {
    return 'name';
  }

  if (
    includesToken(haystack, 'oauth') ||
    includesToken(haystack, 'bearer') ||
    includesToken(haystack, 'http-bearer') ||
    includesToken(haystack, '/type')
  ) {
    return 'type';
  }

  return 'settings';
};

export const isSecurityLintDiagnostic = (
  diagnostic: Pick<ProjectLintDiagnosticResponse, 'path' | 'code' | 'message'>,
): boolean => {
  const path = diagnostic.path.trim().toLowerCase();
  const code = diagnostic.code.trim().toLowerCase();
  const haystack = buildHaystack(diagnostic);

  return (
    path.includes('/components/securityschemes') ||
    path.includes('/securitydefinitions') ||
    includesToken(haystack, 'securityscheme') ||
    includesToken(haystack, 'security-rules-defined') ||
    includesToken(haystack, 'security schemes') ||
    includesToken(haystack, 'securitydefinitions') ||
    code.startsWith('security-') ||
    code.includes('security-defined')
  );
};

export const resolveSecurityFormFieldId = (
  diagnostic: Pick<ProjectLintDiagnosticResponse, 'path' | 'code' | 'message'>,
  schemes: ReadonlyArray<{ name: string }>,
): ProjectSecurityLintFieldId | null => {
  const pointer = parseSecuritySchemePointer(diagnostic.path.trim());
  if (pointer) {
    const index = findSchemeIndex(pointer.schemeKey, schemes);
    if (index < 0) {
      return null;
    }
    const suffix = inferSecuritySchemeFieldSuffix(pointer.propertyPath, diagnostic);
    return `security-scheme-${index}-${suffix}`;
  }

  if (!isSecurityLintDiagnostic(diagnostic) || schemes.length === 0) {
    return null;
  }

  const haystack = buildHaystack(diagnostic);
  const suffix: ProjectSecurityLintFieldSuffix = includesToken(haystack, 'oauth')
    ? 'type'
    : 'name';

  return `security-scheme-0-${suffix}`;
};
