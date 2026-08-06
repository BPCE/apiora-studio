import type { ProjectLintDiagnosticResponse } from '@apiora/contracts';

import { buildLintHaystack, includesToken } from '../core/project-lint-text.util';

export type ProjectInfoLintFieldId =
  | 'api-title'
  | 'api-version'
  | 'api-description'
  | `api-servers-${number}-url`
  | `api-servers-${number}-description`
  | 'api-contact-name'
  | 'api-contact-email'
  | 'api-license-name'
  | 'api-license-url';

const isInfoLintPointer = (path: string): boolean => {
  const normalized = path.trim().toLowerCase();

  if (
    normalized.includes('/components/') ||
    normalized.includes('/paths/') ||
    normalized.includes('x-apiora-needs')
  ) {
    return false;
  }

  return (
    normalized === '#' ||
    normalized.startsWith('#/info') ||
    normalized.startsWith('#/servers') ||
    normalized.startsWith('#/contact') ||
    normalized.startsWith('#/license')
  );
};

export const resolveInfoFormFieldId = (
  diagnostic: Pick<ProjectLintDiagnosticResponse, 'path' | 'code' | 'message'>,
): ProjectInfoLintFieldId | null => {
  const path = diagnostic.path.trim().toLowerCase();
  const message = diagnostic.message.trim().toLowerCase();
  const haystack = buildLintHaystack(diagnostic);

  const serverUrlMatch = path.match(/#\/servers\/(\d+)(?:\/url)?$/);
  if (serverUrlMatch) {
    return `api-servers-${Number(serverUrlMatch[1])}-url`;
  }

  const serverDescriptionMatch = path.match(/#\/servers\/(\d+)\/description$/);
  if (serverDescriptionMatch) {
    return `api-servers-${Number(serverDescriptionMatch[1])}-description`;
  }

  if (!isInfoLintPointer(path)) {
    return null;
  }

  if (path.includes('/servers') || includesToken(haystack, 'servers')) {
    return 'api-servers-0-url';
  }

  if (path.includes('/info/description') || path.endsWith('/description')) {
    return 'api-description';
  }

  if (includesToken(haystack, 'description') && !path.includes('/properties/')) {
    return 'api-description';
  }

  if (path.includes('/contact/email') || includesToken(message, 'email')) {
    return 'api-contact-email';
  }

  if (path.includes('/contact') || includesToken(haystack, 'contact')) {
    return 'api-contact-name';
  }

  if (path.includes('/license/url')) {
    return 'api-license-url';
  }

  if (path.includes('/license') || includesToken(haystack, 'license')) {
    return 'api-license-name';
  }

  if (path.includes('/info/title') || path.endsWith('/title') || /\btitle\b/.test(message)) {
    return 'api-title';
  }

  if (path.includes('/info/version') || path.endsWith('/version') || includesToken(haystack, 'version')) {
    return 'api-version';
  }

  return null;
};
