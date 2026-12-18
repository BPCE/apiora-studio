import type { Page } from '@playwright/test';

export const AUTH_TOKEN_STORAGE_KEY = 'apiora.workspace.token';

/** Minimal JWT accepted by AuthService (presence only) and workspace label parsing. */
export function buildFakeWorkspaceToken(): string {
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value))
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');

  return `${encode({ alg: 'none', typ: 'JWT' })}.${encode({
    name: 'E2E Workspace',
    role: 'workspace',
    slug: 'e2e-workspace',
  })}.sig`;
}

export async function seedWorkspaceAuth(page: Page): Promise<void> {
  const token = buildFakeWorkspaceToken();
  await page.addInitScript(
    ({ key, value }) => {
      if (location.href === 'about:blank') return;
      sessionStorage.setItem(key, value);
    },
    { key: AUTH_TOKEN_STORAGE_KEY, value: token },
  );
}
