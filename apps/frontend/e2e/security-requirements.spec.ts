import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { isNode, type Document, parseDocument } from 'yaml';

import { selectors } from './fixtures/selectors';
import { endpoint, LIBRARY, openSecurityProject } from './fixtures/security-project';

test.skip(
  !process.env['APIORA_REVIEW_STATE'],
  'Requires the isolated API, PostgreSQL and S3 fixture',
);

const KEY = { type: 'apiKey', in: 'header', name: 'X-Catalog-Key' };
const BEARER = { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' };
const SCHEMES = ['components', 'securitySchemes'];
const GLOBAL = [{ BearerAuth: [] }];
const OVERRIDE = [{ CatalogKey: [] }];
const BOOKS = ['paths', '/books', 'get', 'security'];
const LOANS = ['paths', '/loans', 'post', 'security'];
const WITH_KEY =
  LIBRARY +
  `    CatalogKey:
      type: apiKey
      in: header
      name: X-Catalog-Key
`;

function documentOf(yaml: string) {
  const doc = parseDocument(yaml);
  expect(doc.errors).toEqual([]);
  return doc;
}

async function exported(page: Page) {
  const pending = page.waitForEvent('download');
  await page.locator(selectors.exportButton).click();
  const download = await pending;
  return documentOf(readFileSync(await download.path(), 'utf8'));
}

function valueAt(doc: Document, path: string[]): unknown {
  const node = doc.getIn(path, true);
  return isNode(node) ? node.toJSON() : undefined;
}

async function reload(page: Page) {
  await page.reload();
  await expect(page.locator('#security-scheme-0-name')).toBeVisible();
}

async function configureKey(page: Page, index: number) {
  await page.locator(`#security-scheme-${index}-type`).selectOption('api-key');
  await page.locator(`#security-scheme-${index}-api-key-in`).selectOption('header');
  await page.locator(`#security-scheme-${index}-api-key-name`).fill(KEY.name);
}

test('creates a header API key through Security and exports it after reload', async ({ page }) => {
  const saved = await openSecurityProject(page);
  await page.getByRole('button', { name: 'Add scheme' }).click();
  await page.locator('#security-scheme-1-name').fill('CatalogKey');
  await configureKey(page, 1);
  await expect
    .poll(async () => documentOf(await saved()).getIn([...SCHEMES, 'CatalogKey', 'name']))
    .toEqual(KEY.name);
  await reload(page);
  await expect(page.locator('#security-scheme-1-name')).toHaveValue('CatalogKey');
  await expect(page.locator('#security-scheme-1-api-key-name')).toHaveValue(KEY.name);
  expect(valueAt(await exported(page), SCHEMES)).toEqual({ BearerAuth: BEARER, CatalogKey: KEY });
});

test('overrides only GET /books through the form and persists the selection', async ({ page }) => {
  const saved = await openSecurityProject(page, WITH_KEY);
  const books = endpoint(page, '/books');
  await books.getByRole('button', { name: 'Add security line' }).click();
  await books.locator('select').first().selectOption('CatalogKey');
  await expect(books.locator('select').first()).toHaveValue('CatalogKey');
  expect(valueAt(await exported(page), BOOKS)).toEqual(OVERRIDE);
  await expect.poll(async () => valueAt(documentOf(await saved()), BOOKS)).toEqual(OVERRIDE);
  await reload(page);
  await expect(books.locator('select').first()).toHaveValue('CatalogKey');
  const doc = await exported(page);
  expect(valueAt(doc, BOOKS)).toEqual(OVERRIDE);
  expect(valueAt(doc, ['security'])).toEqual(GLOBAL);
  expect(doc.hasIn(LOANS)).toBe(false);
});

test('removing the last override restores inheritance and omits the property', async ({ page }) => {
  const source = documentOf(WITH_KEY);
  source.setIn(BOOKS, OVERRIDE);
  const saved = await openSecurityProject(page, source.toString());
  const books = endpoint(page, '/books');
  await expect(books.locator('select').first()).toHaveValue('CatalogKey');
  await books.getByRole('button', { name: 'Remove security line' }).click();
  await expect.poll(async () => documentOf(await saved()).hasIn(BOOKS)).toBe(false);
  await reload(page);
  await expect(books).toContainText('Inherits global security.');
  const doc = await exported(page);
  expect(doc.hasIn(BOOKS)).toBe(false);
  expect(valueAt(doc, ['security'])).toEqual(GLOBAL);
});

test('explicitly disabling security survives reload until inheritance is restored', async ({
  page,
}) => {
  const saved = await openSecurityProject(page);
  const books = endpoint(page, '/books');
  await books.getByRole('button', { name: 'Disable authentication' }).click();
  await expect.poll(async () => valueAt(documentOf(await saved()), BOOKS)).toEqual([]);
  await reload(page);
  await expect(books).toContainText('Authentication disabled for this operation.');
  const doc = await exported(page);
  expect(valueAt(doc, BOOKS)).toEqual([]);
  expect(valueAt(doc, ['security'])).toEqual(GLOBAL);
  await books.getByRole('button', { name: 'Use global security' }).click();
  await expect.poll(async () => documentOf(await saved()).hasIn(BOOKS)).toBe(false);
  expect((await exported(page)).hasIn(BOOKS)).toBe(false);
});

test('synchronizes Code Editor and the form even when the override matches the default', async ({
  page,
}) => {
  const saved = await openSecurityProject(page, WITH_KEY);
  const original = documentOf(await saved());
  original.setIn(BOOKS, OVERRIDE);
  await page.locator(selectors.codeTab).click();
  const editor = page.locator(selectors.aceEditor);
  await expect(editor).toContainText('Library API');
  await editor.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText(original.toString());
  await expect.poll(async () => valueAt(documentOf(await saved()), BOOKS)).toEqual(OVERRIDE);
  await page.getByRole('button', { name: 'API Security' }).click();
  const books = endpoint(page, '/books');
  const scheme = books.locator('select').first();
  await expect(scheme).toHaveValue('CatalogKey');
  await scheme.selectOption('BearerAuth');
  await page.locator(selectors.codeTab).click();
  await expect
    .poll(async () => {
      const yaml = await editor.evaluate((mount) => {
        const { ace } = window as unknown as {
          ace: { edit(node: Element): { getValue(): string } };
        };
        return ace.edit(mount).getValue();
      });
      return valueAt(documentOf(yaml), BOOKS);
    })
    .toEqual(GLOBAL);
  await expect.poll(async () => valueAt(documentOf(await saved()), BOOKS)).toEqual(GLOBAL);
  await reload(page);
  await expect(scheme).toHaveValue('BearerAuth');
  expect(valueAt(await exported(page), BOOKS)).toEqual(GLOBAL);
});

test('switches a newly saved JWT Bearer scheme to a header API key', async ({ page }) => {
  const saved = await openSecurityProject(page);
  await page.getByRole('button', { name: 'Add scheme' }).click();
  await page.locator('#security-scheme-1-name').fill('CatalogKey');
  const path = [...SCHEMES, 'CatalogKey'];
  await expect.poll(async () => valueAt(documentOf(await saved()), path)).toEqual(BEARER);
  await configureKey(page, 1);
  await expect.poll(async () => documentOf(await saved()).getIn([...path, 'name'])).toBe(KEY.name);
  await reload(page);
  await expect(page.locator('#security-scheme-1-type')).toHaveValue('api-key');
  expect(valueAt(await exported(page), path)).toEqual(KEY);
});
test('switches HTTP Bearer to API key without retaining HTTP fields', async ({ page }) => {
  const saved = await openSecurityProject(
    page,
    LIBRARY + '      description: Library access\n      x-owner: Catalog\n',
  );
  await configureKey(page, 0);
  await expect
    .poll(async () => documentOf(await saved()).getIn([...SCHEMES, 'BearerAuth', 'name']))
    .toBe(KEY.name);
  await reload(page);
  await expect(page.locator('#security-scheme-0-type')).toHaveValue('api-key');
  expect(valueAt(await exported(page), [...SCHEMES, 'BearerAuth'])).toEqual({
    ...KEY,
    description: 'Library access',
    'x-owner': 'Catalog',
  });
});
