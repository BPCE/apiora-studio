import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

export const LIBRARY = `openapi: 3.0.3
info:
  title: Library API
  version: 1.0.0
  description: Browse books and manage loans.
security:
  - BearerAuth: []
paths:
  /books:
    get:
      summary: List books
      operationId: listBooks
      responses:
        '200':
          description: Books in the catalog
  /loans:
    post:
      summary: Borrow a book
      responses:
        '201':
          description: Loan created
components:
  securitySchemes:
    BearerAuth:
      type: http
      scheme: bearer
      bearerFormat: JWT
`;

// Use scripts/modeling-review-environment.mjs. Only the API origin is redirected.
export async function openSecurityProject(page: Page, source = LIBRARY) {
  const file = process.env['APIORA_REVIEW_STATE'];
  if (!file) throw new Error('An isolated review state file is required');
  const state: { api: string; token: string; dbName: string } = JSON.parse(
    readFileSync(file, 'utf8'),
  );
  expect(state.api).toBe('http://127.0.0.1:3107');
  expect(state.dbName).toMatch(/^modeling_review_[a-f0-9]{32}$/);
  const headers = { authorization: `Bearer ${state.token}` };
  const response = await page.request.post(`${state.api}/v1/projects/import`, {
    headers,
    data: { content: source.replace('title: Library API', `title: Library API ${randomUUID()}`) },
  });
  expect(response.status()).toBeLessThan(300);
  const project: { id: string } = await response.json();
  const path = `/v1/projects/${project.id}/spec`;
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === 'http://localhost:3000') {
      return route.continue({ url: state.api + url.pathname + url.search });
    }
    if (url.hostname === '127.0.0.1' || url.protocol === 'blob:') return route.continue();
    return route.abort();
  });
  await page.addInitScript(
    (token) => sessionStorage.setItem('apiora.workspace.token', token),
    state.token,
  );
  await page.goto(`/workspace/projects/${project.id}/security`);
  await expect(page.locator('#security-scheme-0-name')).toBeVisible();
  return async () => {
    const res = await page.request.get(state.api + path, { headers });
    expect(res.status()).toBe(200);
    const saved: { content: string } = await res.json();
    return saved.content;
  };
}

export function endpoint(page: Page, path: string) {
  return page.locator('.project-security__endpoint-block').filter({
    has: page.getByText(path, { exact: true }),
  });
}
