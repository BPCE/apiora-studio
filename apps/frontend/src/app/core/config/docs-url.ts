import { environment } from '../../../environments/environment';

/** Fallback when Docker/nginx does not set `DOCS_URL` (never used for local `ng serve`). */
export const DEFAULT_PUBLIC_DOCS_URL = 'https://docs.apiora.studio';

export const DOCS_DEV_COMMAND = 'pnpm docs:dev';

export function isLocalDocsUrl(url: string): boolean {
  return /localhost|127\.0\.0\.1/.test(url);
}

export function resolveDocsUrl(
  configured: string | null | undefined,
  fallback: string = environment.docsUrl || DEFAULT_PUBLIC_DOCS_URL,
): string {
  const trimmed = configured?.trim() ?? '';
  return trimmed || fallback;
}

/** Landing docs links: in-app helper in local, configured site otherwise. */
export function resolveDocsHref(docsUrl: string): string {
  return isLocalDocsUrl(docsUrl) ? '/docs' : docsUrl;
}
