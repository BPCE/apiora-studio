import { stripApioraStudioExtensionsFromYaml } from '@apiora/studio-spec';
import { expect, test } from '@playwright/test';

import { seedWorkspaceAuth } from './fixtures/auth';
import { installMockedProjectApi, openProjectStep } from './fixtures/project';
import { selectors } from './fixtures/selectors';

const catalog = `openapi: 3.0.3
info: { title: Catalog, version: 1.0.0 }
tags: [{ name: Accounts }]
paths:
  /accounts:
    get:
      operationId: listAccounts
      tags: [Accounts]
      summary: Original summary
      parameters: [{ name: offset, in: query, schema: { type: integer } }]
      security: [{ apiKey: [] }]
      responses:
        '200': { description: Account list }
components:
  securitySchemes:
    apiKey: { type: apiKey, name: X-Key, in: header }
  schemas:
    Account:
      type: object
      properties:
        parent: { $ref: '#/components/schemas/Account' }
`;

test.beforeEach(async ({ page }) => {
  await seedWorkspaceAuth(page);
});

for (const step of ['info', 'needs', 'paths', 'modeling', 'security', 'endpoints'] as const) {
  test('Swagger opens the current contract on ' + step, async ({ page }) => {
    await installMockedProjectApi(page, catalog);
    await openProjectStep(page, step);
    const host = page.locator('.swagger-preview__host');
    await expect(host.locator('.opblock-summary-description')).toHaveText('Original summary');
    await page.getByRole('button', { name: 'Linter', exact: true }).click();
    await expect(host).toHaveCount(0);
    await page.getByRole('button', { name: 'Swagger UI', exact: true }).click();
    await expect(host.locator('.opblock-summary-path')).toHaveAttribute('data-path', '/accounts');
  });
}

test('Swagger keeps the current operation expanded and recovers the latest valid revision', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const api = await installMockedProjectApi(page, catalog);
  await openProjectStep(page, 'info');
  const host = page.locator('.swagger-preview__host');
  await page.locator(selectors.codeTab).click();
  const editor = page.locator(selectors.aceEditor).first();
  await expect(editor).toBeVisible();
  const edit = (...values: string[]) =>
    editor.evaluate((element, texts) => {
      const { ace } = window as unknown as {
        ace: { edit(el: Element): { setValue(value: string, position: number): void } };
      };
      for (const text of texts) ace.edit(element).setValue(text, -1);
    }, values);
  await host.locator('.opblock-summary-control').click();
  await expect(host).toContainText('Account list');
  await expect(host).toContainText('offset');
  await expect(host.locator('.opblock .authorization__btn')).toBeVisible();
  await page.getByRole('button', { name: 'Toggle light or dark theme' }).click();
  const latest = catalog.replace('Original summary', 'Latest summary');
  await edit(catalog.replace('Original summary', 'Intermediate summary'), latest);
  await expect(host.locator('.opblock-summary-description')).toHaveText('Latest summary');
  await expect(host).toContainText('Account list');
  await expect.poll(api.getSpecContent).toContain('Latest summary');
  await edit('openapi: [');
  await expect(page.locator('.openapi-yaml-editor__problem-item').first()).toBeAttached();
  await expect(host).toContainText('Latest summary');
  const regrouped = latest.replaceAll('Accounts', 'Clients').replace('/accounts:', '/clients:');
  await edit(regrouped);
  await expect(host.locator('.opblock-tag')).toContainText('Clients');
  await expect(host.locator('.opblock-summary-path')).toHaveAttribute('data-path', '/clients');
  await expect.poll(api.getSpecContent).toContain('/clients:');
  await edit(regrouped.replace('Latest summary', 'Final summary'));
  await page.getByRole('button', { name: 'Linter', exact: true }).click();
  await expect(host).toHaveCount(0);
  await expect.poll(api.getSpecContent).toContain('Final summary');
  await page.getByRole('button', { name: 'Swagger UI', exact: true }).click();
  await expect(host.locator('.opblock-summary-description')).toHaveText('Final summary');
  const post = `    post:
      tags: [Clients]
      summary: Create client
      requestBody:
        content:
          application/json:
            schema:
              oneOf:
                - { $ref: '#/components/schemas/Client' }
                - { type: string }
      responses:
        '201': { description: Client created }
`;
  const renamed = regrouped.replaceAll('Account', 'Client');
  const summaries = host.locator('.opblock-summary-description');
  await edit(renamed.replace('components:', post + 'components:'));
  await expect(summaries).toHaveText(['Latest summary', 'Create client']);
  await edit(renamed.replace('    get:', post + '    get:'));
  await expect(summaries).toHaveText(['Create client', 'Latest summary']);
  await host.locator('.opblock-post .opblock-summary-control').click();
  await expect(host.locator('.opblock-post')).toContainText('Request body');
  await expect(host.locator('.opblock-post')).toContainText('Client created');
  await edit(renamed);
  await expect(summaries).toHaveText(['Latest summary']);
  await expect.poll(() => stripApioraStudioExtensionsFromYaml(api.getSpecContent())).toBe(renamed);
  expect(errors).toEqual([]);
});
