import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { parse, stringify } from 'yaml';
import { seedWorkspaceAuth } from './fixtures/auth';
import { installMockedProjectApi, openProjectStep } from './fixtures/project';
import { installViewProbe } from './fixtures/modeling-view-probe';
import type { BrowserProbe } from './fixtures/modeling-view-probe';

const roots = 'app-modeling-fields-tree > .fields-tree > app-modeling-field-row';
const evidence = resolve(
  process.cwd(),
  '../../docs/validation/assets/modeling-ui-regressions/inline',
);

for (const version of ['2.0', '3.0.3', '3.1.0']) {
  test(`inline selection targets only the chosen native schema level in OAS ${version}`, async ({
    page,
  }) => {
    mkdirSync(evidence, { recursive: true });
    const ref = (name: string) =>
      `${version === '2.0' ? '#/definitions/' : '#/components/schemas/'}${name}`;
    const schemas = {
      Catalog: {
        type: 'object',
        properties: {
          products: {
            type: 'array',
            minItems: 1,
            maxItems: 8,
            uniqueItems: true,
            description: 'Preserve array metadata',
            'x-owner': 'Payments',
            items: { $ref: ref('Product'), 'x-ref-note': 'Preserve imported annotation' },
          },
          tags: { type: 'array', minItems: 2, items: { type: 'string', format: 'email' } },
          matrix: {
            type: 'array',
            minItems: 3,
            items: { type: 'array', maxItems: 4, items: { $ref: ref('Product') } },
          },
          customer: { $ref: ref('Product'), 'x-reference': 'Keep standalone metadata' },
        },
      },
      Product: { type: 'object', properties: { id: { type: 'string' } } },
      Customer: { type: 'object', properties: { name: { type: 'string' } } },
    };
    const document = {
      ...(version === '2.0' ? { swagger: version } : { openapi: version }),
      info: { title: `Inline modeling ${version}`, version: '1.0.0' },
      paths: {},
      ...(version === '2.0' ? { definitions: schemas } : { components: { schemas } }),
    };
    const source = stringify(document);
    const expected = parse(source);
    const expectedSchemas = version === '2.0' ? expected.definitions : expected.components.schemas;
    const api = await installMockedProjectApi(page, source);
    await seedWorkspaceAuth(page);
    await page.setViewportSize({ width: 1536, height: 864 });
    await openProjectStep(page, 'modeling');
    const row = (name: string) =>
      page.locator(roots).filter({ has: page.locator(`input.field-row__name[title="${name}"]`) });
    const products = row('products');
    await expect(products.locator('.field-row__type-trigger')).toHaveAccessibleName(
      'array[Product]',
    );
    const parent = products.getByRole('button', { name: 'Change type: array', exact: true });
    const model = products.getByRole('button', {
      name: 'Change type of items at depth 1: Product',
      exact: true,
    });
    expect(await parent.evaluate((element) => getComputedStyle(element).color)).not.toBe(
      await model.evaluate((element) => getComputedStyle(element).color),
    );
    expect(await model.evaluate((element) => getComputedStyle(element).color)).toBe(
      await row('customer')
        .getByRole('button', { name: 'Change type: Product', exact: true })
        .evaluate((element) => getComputedStyle(element).color),
    );
    await expect(page.locator('.swagger-ui .info')).toBeVisible();
    await page.screenshot({ path: resolve(evidence, `${version}-segments.png`) });
    await installViewProbe(page);
    let puts = 0;
    page.on('request', (request) => {
      if (request.method() === 'PUT' && request.url().endsWith('/spec')) puts++;
    });
    const probe = () => page.evaluate(() => (window as unknown as BrowserProbe).modelingUiProbe);
    const zero = { parses: 0, writes: 0, renders: 0, builds: 0, commits: 0 };
    await parent.focus();
    await page.keyboard.press('Tab');
    await expect(model).toBeFocused();
    await parent.focus();
    await parent.press('Enter');
    await expect(page.getByRole('menuitem', { name: 'string', exact: true })).toBeFocused();
    await page.keyboard.press('End');
    await expect(
      page.getByRole('menuitem', { name: version === '2.0' ? 'allOf' : 'anyOf', exact: true }),
    ).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(parent).toBeFocused();
    await model.press('Space');
    await expect(page.getByRole('menu')).toBeVisible();
    await page.screenshot({ path: resolve(evidence, `${version}-type-picker.png`) });
    await page.getByRole('menuitem', { name: 'model', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await expect(page.locator('#model-ref-paste')).toHaveValue(ref('Product'));
    await page.screenshot({ path: resolve(evidence, `${version}-model-picker.png`) });
    await page.keyboard.press('Escape');
    await expect(model).toBeFocused();
    await model.click();
    await page.getByRole('menuitem', { name: 'model', exact: true }).click();
    await page
      .getByRole('option')
      .filter({ hasText: /^Product/ })
      .click();
    await page.getByRole('button', { name: 'Use this $ref', exact: true }).click();
    await page.waitForTimeout(1000);
    expect(puts).toBe(0);
    expect(await probe()).toEqual(zero);
    expect(api.getSpecContent()).toBe(source);
    await model.click();
    await page.getByRole('menuitem', { name: 'model', exact: true }).click();
    await page.getByLabel('Search models', { exact: true }).fill('Customer');
    await page
      .getByRole('option')
      .filter({ hasText: /^Customer/ })
      .click();
    await page.getByRole('button', { name: 'Use this $ref', exact: true }).click();
    expectedSchemas.Catalog.properties.products.items.$ref = ref('Customer');
    await expect.poll(() => parse(api.getSpecContent())).toEqual(expected);
    await page.waitForTimeout(700);
    expect(puts).toBe(1);
    expect((await probe()).commits).toBe(1);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('.swagger-ui .info')).toBeVisible();
    await page.screenshot({ path: resolve(evidence, `${version}-changed-reference.png`) });
    // Keyboard selection of a primitive targets items, never the outer array.
    const tags = row('tags');
    await tags
      .getByRole('button', { name: 'Change type of items at depth 1: string<email>', exact: true })
      .press('Enter');
    await expect(page.getByRole('menuitem', { name: 'string', exact: true })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('menuitem', { name: 'integer', exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    expectedSchemas.Catalog.properties.tags.items = { type: 'integer' };
    await expect.poll(() => parse(api.getSpecContent())).toEqual(expected);
    await tags
      .getByRole('button', { name: 'Change type of items at depth 1: integer', exact: true })
      .click();
    await expect(page.getByRole('menuitem', { name: 'oneOf', exact: true })).toHaveCount(
      version === '2.0' ? 0 : 1,
    );
    await page.getByRole('menuitem', { name: 'model', exact: true }).click();
    await page
      .getByRole('option')
      .filter({ hasText: /^Product/ })
      .click();
    await page.getByRole('button', { name: 'Use this $ref', exact: true }).click();
    expectedSchemas.Catalog.properties.tags.items = { $ref: ref('Product') };
    await expect.poll(() => parse(api.getSpecContent())).toEqual(expected);
    await tags
      .getByRole('button', { name: 'Change type of items at depth 1: Product', exact: true })
      .click();
    await page.getByRole('menuitem', { name: 'string', exact: true }).click();
    expectedSchemas.Catalog.properties.tags.items = { type: 'string' };
    await expect.poll(() => parse(api.getSpecContent())).toEqual(expected);
    await row('matrix')
      .getByRole('button', { name: 'Change type of items at depth 2: Product', exact: true })
      .click();
    await page.getByRole('menuitem', { name: 'model', exact: true }).click();
    await page
      .getByRole('option')
      .filter({ hasText: /^Customer/ })
      .click();
    await page.getByRole('button', { name: 'Use this $ref', exact: true }).click();
    expectedSchemas.Catalog.properties.matrix.items.items.$ref = ref('Customer');
    await expect.poll(() => parse(api.getSpecContent())).toEqual(expected);
    await row('customer')
      .getByRole('button', { name: 'Change type: Product', exact: true })
      .click();
    await page.getByRole('menuitem', { name: 'model', exact: true }).click();
    await page
      .getByRole('option')
      .filter({ hasText: /^Customer/ })
      .click();
    await page.getByRole('button', { name: 'Use this $ref', exact: true }).click();
    expectedSchemas.Catalog.properties.customer.$ref = ref('Customer');
    await expect.poll(() => parse(api.getSpecContent())).toEqual(expected);
    await row('customer')
      .getByRole('button', { name: 'Change type: Customer', exact: true })
      .click();
    await page.getByRole('menuitem', { name: 'string', exact: true }).click();
    expectedSchemas.Catalog.properties.customer = {
      type: 'string',
      'x-reference': 'Keep standalone metadata',
    };
    await expect.poll(() => parse(api.getSpecContent())).toEqual(expected);
    const externalRef = 'https://schemas.example.invalid/models.yaml#/Product';
    await page.route('https://schemas.example.invalid/**', (route) =>
      route.fulfill({ json: { Product: { type: 'object' } } }),
    );
    await row('customer').getByRole('button', { name: 'Change type: string', exact: true }).click();
    await page.getByRole('menuitem', { name: 'model', exact: true }).click();
    await page.getByRole('textbox', { name: 'Paste OpenAPI $ref', exact: true }).fill(externalRef);
    await page.getByRole('button', { name: 'Use this $ref', exact: true }).click();
    expectedSchemas.Catalog.properties.customer = {
      $ref: externalRef,
      'x-reference': 'Keep standalone metadata',
    };
    await expect.poll(() => parse(api.getSpecContent())).toEqual(expected);
    // Metadata remains in the single configuration modal.
    await products.getByRole('button', { name: 'Array details', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Choose model', exact: true })).toHaveCount(0);
    await page.locator('#detail-minItems').fill('2');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    expectedSchemas.Catalog.properties.products.minItems = 2;
    await expect.poll(() => parse(api.getSpecContent())).toEqual(expected);
    await row('tags').getByRole('button', { name: 'Change type: array', exact: true }).click();
    await page.getByRole('menuitem', { name: 'object', exact: true }).click();
    expectedSchemas.Catalog.properties.tags = { type: 'object', minItems: 2 };
    await expect.poll(() => parse(api.getSpecContent())).toEqual(expected);
  });
}
