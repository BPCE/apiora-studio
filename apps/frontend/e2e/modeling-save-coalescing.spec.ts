import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { parse } from 'yaml';
import { seedWorkspaceAuth } from './fixtures/auth';
import { E2E_PROJECT_ID, installMockedProjectApi, openProjectStep } from './fixtures/project';

const SOURCE = `openapi: 3.1.0
info: { title: Customer API, version: 1.0.0 }
paths: {}
components:
  schemas:
    Customer:
      type: object
      properties:
        id: { type: string } # Stable annotation
        name: { type: string }
    Denied: false
`;
const roots = (page: Page) =>
  page.locator('app-modeling-fields-tree > .fields-tree > app-modeling-field-row');

async function changeDescription(page: Page, description: string) {
  await roots(page).first().locator('[title="Field details"]').click();
  await page.locator('#detail-description').fill(description);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
}

test.beforeEach(async ({ page }) => seedWorkspaceAuth(page));

test('an inverse inside the quiet window restores the initial document without saving', async ({
  page,
}) => {
  const api = await installMockedProjectApi(page, SOURCE);
  let saves = 0;
  page.on('request', (request) => {
    if (request.method() === 'PUT' && request.url().endsWith('/spec')) saves++;
  });
  await openProjectStep(page, 'modeling');
  const name = roots(page).nth(1).locator('.field-row__drag');
  await name.press('Alt+ArrowUp');
  await expect(roots(page).first().locator('input.field-row__name')).toHaveValue('name');
  await roots(page).first().locator('.field-row__drag').press('Alt+ArrowDown');
  await expect(roots(page).first().locator('input.field-row__name')).toHaveValue('id');
  await page.waitForTimeout(1000);
  expect(saves).toBe(0);
  expect(api.getSpecContent()).toBe(SOURCE);
});

test('export flushes a pending save and downloads the latest local contract', async ({ page }) => {
  const api = await installMockedProjectApi(page, SOURCE);
  await openProjectStep(page, 'modeling');
  await changeDescription(page, 'Latest exported draft');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const path = await (await download).path();
  if (!path) throw new Error('Missing contract download');
  const exported = parse(readFileSync(path, 'utf8'));
  expect(exported.components.schemas.Customer.properties.id.description).toBe(
    'Latest exported draft',
  );
  expect(exported.components.schemas.Denied).toBe(false);
  await expect
    .poll(() => parse(api.getSpecContent()).components.schemas.Customer.properties.id.description)
    .toBe('Latest exported draft');
  expect(api.getSpecContent()).toContain('# Stable annotation');
});

test('navigation flushes the pending draft before leaving Modeling', async ({ page }) => {
  const api = await installMockedProjectApi(page, SOURCE);
  await openProjectStep(page, 'modeling');
  await changeDescription(page, 'Saved before navigation');
  await page.locator(`a[href="/workspace/projects/${E2E_PROJECT_ID}/info"]`).first().click();
  await expect(page).toHaveURL(new RegExp(`/projects/${E2E_PROJECT_ID}/info$`));
  expect(parse(api.getSpecContent()).components.schemas.Customer.properties.id.description).toBe(
    'Saved before navigation',
  );
});

test('a 412 preserves the local draft and allows cancelling navigation', async ({ page }) => {
  const api = await installMockedProjectApi(page, SOURCE);
  await openProjectStep(page, 'modeling');
  await page.route('**/v1/projects/*/spec', async (route) => {
    if (route.request().method() !== 'PUT') return route.fallback();
    return route.fulfill({
      status: 412,
      contentType: 'application/json',
      body: JSON.stringify({ message: 'Revision conflict' }),
    });
  });
  await changeDescription(page, 'Preserved conflicted draft');
  // Dismiss immediately, even when the browser blocks the navigation click.
  const [message] = await Promise.all([
    page.waitForEvent('dialog').then(async (warning) => {
      const text = warning.message();
      await warning.dismiss();
      return text;
    }),
    page.locator(`a[href="/workspace/projects/${E2E_PROJECT_ID}/info"]`).first().click(),
  ]);
  expect(message).toContain('latest changes are not saved');
  await expect(page).toHaveURL(new RegExp(`/projects/${E2E_PROJECT_ID}/modeling$`));
  expect(api.getSpecContent()).toBe(SOURCE);
  await page.getByRole('button', { name: 'Code Editor', exact: true }).click();
  await expect(page.locator('.ace_editor')).toContainText('Preserved conflicted draft');
});

test('changing project flushes the old draft and replaces the local projection without cross-project writes', async ({
  page,
}) => {
  const otherProjectId = randomUUID();
  const first = await installMockedProjectApi(page, SOURCE);
  const second = await installMockedProjectApi(
    page,
    SOURCE.replaceAll('Customer', 'Account'),
    otherProjectId,
  );
  await openProjectStep(page, 'modeling');
  await changeDescription(page, 'Customer draft');
  await page.evaluate(async (url) => {
    const browser = window as unknown as {
      ng: {
        getComponent: (element: Element) => {
          router: { navigateByUrl: (url: string) => Promise<boolean> };
        };
      };
    };
    const element = document.querySelector('app-project-modeling-page');
    if (!element) throw new Error('Modeling page is missing');
    await browser.ng.getComponent(element).router.navigateByUrl(url);
  }, `/workspace/projects/${otherProjectId}/modeling`);
  await expect(page.locator('.project-modeling__structure-name')).toHaveText('Account');
  await changeDescription(page, 'Account draft');
  await expect
    .poll(() => parse(second.getSpecContent()).components.schemas.Account.properties.id.description)
    .toBe('Account draft');
  expect(parse(first.getSpecContent()).components.schemas.Customer.properties.id.description).toBe(
    'Customer draft',
  );
  expect(parse(second.getSpecContent()).components.schemas.Customer).toBeUndefined();
});
