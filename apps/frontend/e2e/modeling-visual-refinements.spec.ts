import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { seedWorkspaceAuth } from './fixtures/auth';
import { installMockedProjectApi, openProjectStep } from './fixtures/project';
import { installViewProbe } from './fixtures/modeling-view-probe';
import type { BrowserProbe } from './fixtures/modeling-view-probe';

const SOURCE = `openapi: 3.0.3
info: { title: Visual refinements, version: 1.0.0 }
paths: {}
components:
  schemas:
    Catalog:
      type: object
      properties:
        products: { type: array, items: { $ref: '#/components/schemas/Product' } }
        tags: { type: array, items: { type: string } }
        addresses: { type: array, items: { type: object, properties: { street: { type: string } } } }
        matrix: { type: array, items: { type: array, items: { $ref: '#/components/schemas/Product' } } }
        items: { type: string }
    Product: { type: object }
    Customer: { type: object }
`;

test('isolated colored hover, clean reference arrays and anonymous object hierarchy', async ({
  page,
}) => {
  await seedWorkspaceAuth(page);
  const api = await installMockedProjectApi(page, SOURCE);
  await page.setViewportSize({ width: 1536, height: 864 });
  await openProjectStep(page, 'modeling');
  await installViewProbe(page);
  const rows = page.locator('app-modeling-fields-tree > .fields-tree > app-modeling-field-row');
  const row = (name: string) => rows.filter({ has: page.locator(`input[title="${name}"]`) });
  const directory = resolve(
    process.cwd(),
    '../../docs/validation/assets/modeling-ui-regressions/final-visual',
  );
  mkdirSync(directory, { recursive: true });
  for (const dark of [false, true]) {
    if (dark) await page.getByRole('button', { name: 'Toggle light or dark theme' }).click();
    for (const [name, label] of [
      ['products', 'Change type: array'],
      ['products', 'Change type of items at depth 1: Product'],
      ['addresses', 'Change type of items at depth 1: object'],
      ['tags', 'Change type of items at depth 1: string'],
    ] as const) {
      const button = row(name).getByRole('button', { name: label, exact: true });
      await button.hover();
      const widget = row(name).locator('.field-row__type-trigger').first();
      expect(await widget.evaluate((el) => getComputedStyle(el).textDecorationLine)).toBe('none');
      expect(await button.evaluate((el) => getComputedStyle(el).textDecorationLine)).toBe(
        'underline',
      );
      expect(
        await button.evaluate(
          (el) => getComputedStyle(el).textDecorationColor === getComputedStyle(el).color,
        ),
      ).toBe(true);
      for (const other of await widget.locator('.field-row__type-segment').all()) {
        if ((await other.getAttribute('aria-label')) !== label)
          expect(await other.evaluate((el) => getComputedStyle(el).textDecorationLine)).toBe(
            'none',
          );
      }
      await page.screenshot({
        path: resolve(
          directory,
          `${dark ? 'dark' : 'light'}-${name}-${label.includes('Choose') ? 'model' : 'type'}.png`,
        ),
      });
    }
  }
  await expect(row('products').getByRole('button', { name: /Change reference type/ })).toHaveCount(
    0,
  );
  await expect(row('matrix').getByRole('button', { name: /Change reference type/ })).toHaveCount(0);
  const structural = row('addresses').locator('app-modeling-field-row').first();
  await expect(structural.locator('.field-row__line').first()).not.toContainText('items');
  const parentName = await row('addresses').locator('input[title="addresses"]').boundingBox();
  const type = await structural.locator('.field-row__type-label').first().boundingBox();
  if (!parentName || !type) throw new Error('Missing hierarchy geometry');
  expect(type.x).toBeGreaterThanOrEqual(parentName.x);
  await expect(row('items').locator('input[title="items"]')).toBeVisible();
  expect(api.getSpecContent()).toBe(SOURCE);
  expect(await page.evaluate(() => (window as unknown as BrowserProbe).modelingUiProbe)).toEqual({
    parses: 0,
    writes: 0,
    builds: 0,
    commits: 0,
    renders: 0,
  });
});
