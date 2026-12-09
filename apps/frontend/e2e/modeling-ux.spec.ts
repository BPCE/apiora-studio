import { readFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';
import { parse, stringify } from 'yaml';

import { seedWorkspaceAuth } from './fixtures/auth';
import { installMockedProjectApi, openProjectStep } from './fixtures/project';
import { selectors } from './fixtures/selectors';

const AUTOSAVE_OBSERVATION_MS = 1_200;

const SCHEMAS = {
  Catalog: {
    type: 'object',
    properties: {
      photoUrls: {
        type: 'array',
        minItems: 2,
        maxItems: 10,
        uniqueItems: true,
        description: 'Photo collection',
        items: { type: 'string', minLength: 3, description: 'Photo URL' },
      },
      tags: { type: 'array', items: { $ref: '#/components/schemas/Tag' } },
      users: { type: 'array', items: { $ref: '#/components/schemas/User' } },
      anonymous: {
        type: 'array',
        items: {
          type: 'object',
          properties: { longNestedPropertyNameForResponsiveLayout: { type: 'string' } },
        },
      },
      choices: { type: 'array', items: { oneOf: [{ type: 'string' }, { type: 'integer' }] } },
    },
  },
  Tag: { type: 'object', properties: { name: { type: 'string' } } },
  User: { type: 'object', properties: { name: { type: 'string' } } },
};

function source(version = '3.0.3'): string {
  return stringify({
    ...(version === '2.0' ? { swagger: version } : { openapi: version }),
    info: { title: 'Catalog API', version: '1.0.0' },
    paths: {},
    ...(version === '2.0'
      ? { definitions: { Customer: SCHEMAS.User, Payment: SCHEMAS.Tag } }
      : { components: { schemas: SCHEMAS } }),
  });
}

function schemas(content: string): Record<string, unknown> {
  const doc = parse(content);
  return doc.swagger ? doc.definitions : doc.components.schemas;
}

test.beforeEach(async ({ page }) => {
  await seedWorkspaceAuth(page);
});

for (const version of ['2.0', '3.0.3', '3.1.0']) {
  test(`new model is first, selected and ready to rename in OAS ${version}`, async ({ page }) => {
    const original = source(version);
    const api = await installMockedProjectApi(page, original);
    let saves = 0;
    page.on('request', (request) => {
      if (request.method() === 'PUT' && request.url().endsWith('/spec')) saves += 1;
    });
    await openProjectStep(page, 'modeling');
    await page.locator('#model-explorer-search').fill('does-not-match');
    await page.getByTitle('Add model', { exact: true }).click();
    const rows = page.locator('.modeling-explorer__model-row');
    const input = rows.first().locator('input.modeling-explorer__model-name');
    await expect(input).toHaveValue('Model1');
    await expect(input).toBeFocused();
    await expect(rows.first()).toHaveClass(/--active/);
    await expect(page.locator('.project-modeling__structure-name')).toHaveText('Model1');
    await expect
      .poll(() => Object.keys(schemas(api.getSpecContent())))
      .toEqual(['Model1', ...Object.keys(schemas(original))]);
    // Observe beyond the existing 600 ms property autosave debounce.
    await page.waitForTimeout(AUTOSAVE_OBSERVATION_MS);
    expect(saves).toBe(1);
    expect(schemas(api.getSpecContent())).toEqual({
      Model1: { type: 'object' },
      ...schemas(original),
    });
    await input.fill('NewCatalog');
    await input.press('Enter');
    await expect.poll(() => Object.keys(schemas(api.getSpecContent()))[0]).toBe('NewCatalog');
    await page.locator(selectors.codeTab).click();
    await expect(page.locator(selectors.aceEditor)).toContainText('NewCatalog');
    await page.reload();
    await expect(rows.first()).toContainText('NewCatalog');
    const downloadPromise = page.waitForEvent('download');
    await page.locator(selectors.exportButton).click();
    const path = await (await downloadPromise).path();
    if (!path) throw new Error('Missing export');
    expect(Object.keys(schemas(readFileSync(path, 'utf8')))).toEqual([
      'NewCatalog',
      ...Object.keys(schemas(original)),
    ]);
  });
}

test('compact arrays retain independent array and item editing and recursive complex items', async ({
  page,
}) => {
  const api = await installMockedProjectApi(page, source());
  await openProjectStep(page, 'modeling');
  const roots = page.locator('app-modeling-fields-tree > .fields-tree > app-modeling-field-row');
  for (const [index, label] of ['array[string]', 'array[Tag]', 'array[User]'].entries()) {
    await expect(roots.nth(index).locator('.field-row__type-trigger')).toHaveAccessibleName(label);
    await expect(roots.nth(index).locator('app-modeling-field-row')).toHaveCount(0);
    await expect(roots.nth(index).locator('.field-row__caret')).toHaveCount(0);
  }
  expect(api.getSpecContent()).toBe(source());
  const array = roots.first();
  await array.getByRole('button', { name: 'Array details', exact: true }).click();
  await expect(page.locator('#detail-minItems')).toHaveValue('2');
  await page.locator('#detail-minItems').fill('4');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await array.getByRole('button', { name: 'Array details', exact: true }).click();
  await page.getByRole('button', { name: 'Array items configuration', exact: true }).click();
  await expect(page.locator('#field-detail-modal-title')).toContainText('Array details');
  await expect(page.locator('#detail-minItems')).toHaveCount(0);
  await expect(page.getByText('Required', { exact: true })).toHaveCount(0);
  await expect(page.locator('#detail-min-length')).toHaveValue('3');
  await page.locator('#detail-min-length').fill('5');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect
    .poll(() => schemas(api.getSpecContent()))
    .toEqual({
      ...SCHEMAS,
      Catalog: {
        ...SCHEMAS.Catalog,
        properties: {
          ...SCHEMAS.Catalog.properties,
          photoUrls: {
            ...SCHEMAS.Catalog.properties.photoUrls,
            minItems: 4,
            items: { ...SCHEMAS.Catalog.properties.photoUrls.items, minLength: 5 },
          },
        },
      },
    });
  for (const index of [3, 4]) {
    const root = roots.nth(index);
    await expect(root.locator('.field-row__caret').first()).toBeVisible();
    const item = root.locator('app-modeling-field-row').first();
    await expect(
      item
        .locator('.field-row__line')
        .first()
        .getByRole('button', { name: 'Delete field', exact: true }),
    ).toHaveCount(0);
  }
});

test('new model scrolls to the top without reordering existing rows', async ({ page }) => {
  const existing = Object.fromEntries(
    Array.from({ length: 60 }, (_, index) => [`Catalog${index + 1}`, SCHEMAS.User]),
  );
  const api = await installMockedProjectApi(
    page,
    stringify({
      openapi: '3.0.3',
      info: { title: 'Catalog API', version: '1.0.0' },
      paths: {},
      components: { schemas: existing },
    }),
  );
  await openProjectStep(page, 'modeling');
  const list = page.locator('.modeling-explorer__list');
  await list.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  expect(await list.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await page.getByTitle('Add model', { exact: true }).click();
  const input = page.locator('input.modeling-explorer__model-name');
  await expect(input).toBeFocused();
  await expect.poll(() => list.evaluate((element) => element.scrollTop)).toBe(0);
  await expect
    .poll(() => Object.keys(schemas(api.getSpecContent())))
    .toEqual(['Model1', ...Object.keys(existing)]);
});

test('nested rows retain readable columns when the central panel is resized', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  const api = await installMockedProjectApi(page, source());
  await openProjectStep(page, 'modeling');
  const roots = page.locator('app-modeling-fields-tree > .fields-tree > app-modeling-field-row');
  const tree = page.locator('app-modeling-fields-tree');
  const splitter = page.getByRole('separator', { name: 'Resize explorer and schema editor' });
  for (const width of [1600, 1100, 800]) {
    await page.setViewportSize({ width, height: 1000 });
    await expect(roots.first()).toBeVisible();
    const handle = await splitter.boundingBox();
    if (!handle) throw new Error('Missing native splitter');
    const x = handle.x + handle.width / 2;
    const y = handle.y + handle.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 90, y, { steps: 6 });
    await page.mouse.up();
    const geometry = await roots.evaluateAll((elements) =>
      elements.map((element) => {
        const line = element.querySelector('.field-row__line');
        if (!line) throw new Error('Missing field line');
        const controls = Array.from(line.children).filter(
          (child) => child.getBoundingClientRect().width > 0,
        );
        return controls.map((child) => {
          const box = child.getBoundingClientRect();
          return { left: box.left, right: box.right, top: box.top, bottom: box.bottom };
        });
      }),
    );
    const bounds = await tree.boundingBox();
    if (!bounds) throw new Error('Missing schema tree bounds');
    for (const row of geometry) {
      for (const control of row) {
        expect(control.left).toBeGreaterThanOrEqual(bounds.x - 1);
        expect(control.right).toBeLessThanOrEqual(bounds.x + bounds.width + 1);
      }
      for (let index = 1; index < row.length; index += 1) {
        const current = row[index]!;
        const previous = row[index - 1]!;
        if (bounds.width >= 300) {
          expect(current.left).toBeGreaterThanOrEqual(previous.right - 1);
        } else {
          // Below the tested normal panel size, whole action groups may wrap without overlap.
          expect(current.left >= previous.right - 1 || current.top >= previous.bottom - 1).toBe(
            true,
          );
        }
        expect(current.right).toBeGreaterThan(bounds.x + bounds.width - 12);
      }
    }
    const longName = tree.locator('input[title="longNestedPropertyNameForResponsiveLayout"]');
    await expect(longName).toHaveValue('longNestedPropertyNameForResponsiveLayout');
    const nameBounds = await longName.boundingBox();
    if (!nameBounds) throw new Error('Missing long-name input');
    expect(nameBounds.width).toBeGreaterThanOrEqual(78);
    await page.screenshot({ path: `/tmp/modeling-ux-${width}.png`, fullPage: true });
  }
  expect(api.getSpecContent()).toBe(source());
});
