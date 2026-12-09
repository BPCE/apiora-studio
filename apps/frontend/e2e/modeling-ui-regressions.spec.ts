import { mkdirSync, readFileSync } from 'node:fs';
import { parse, stringify } from 'yaml';
import type { Page } from '@playwright/test';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { seedWorkspaceAuth } from './fixtures/auth';
import { installViewProbe } from './fixtures/modeling-view-probe';
import type { BrowserProbe } from './fixtures/modeling-view-probe';
import { installMockedProjectApi, openProjectStep } from './fixtures/project';

const SOURCE = `openapi: 3.1.0
info: { title: Modeling UX API, version: 1.0.0 }
paths: {}
components:
  schemas:
    Customer:
      type: object
      properties:
        items: { type: string, description: Business property }
        marketPlaceDateTime:
          type: array
          minItems: 1
          x-owner: Payments
          items: { $ref: '#/components/schemas/Product' }
        tags: { type: array, items: { type: string, minLength: 2 } }
        matrix: { type: array, items: { type: array, items: { type: number } } }
        addresses:
          type: array
          items:
            type: object
            properties:
              street: { type: string }
              city: { type: string }
              postalCodeWithAnExceptionallyLongBusinessName: { type: string }
        choices: { type: array, items: { oneOf: [ { type: string }, { type: number } ] } }
    Product: { type: object, properties: { id: { type: string } } }
`;

const rootRows = 'app-modeling-fields-tree > .fields-tree > app-modeling-field-row';
const capture = process.env['MODELING_UI_CAPTURE'] ?? 'after';
const directory =
  process.env['MODELING_UI_EVIDENCE_ROOT'] ??
  resolve(process.cwd(), '../../docs/validation/assets/modeling-ui-regressions', capture);

async function resizeNativeSchemaPanel(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width: width >= 900 ? 1920 : 1536, height: 864 });
  const outer = page.getByRole('separator', { name: 'Resize panels', exact: true });
  const container = await page.locator('apiora-split-panel.project-modeling').boundingBox();
  const gutter = await outer.boundingBox();
  if (!container || !gutter) throw new Error('Missing outer panel geometry');
  await page.mouse.move(gutter.x + gutter.width / 2, gutter.y + gutter.height / 2);
  await page.mouse.down();
  await page.mouse.move(container.x + width + 320, gutter.y + gutter.height / 2, { steps: 15 });
  await page.mouse.up();
  await page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );
  const tree = page.locator('app-modeling-fields-tree').first();
  const divider = page.getByRole('separator', {
    name: 'Resize explorer and schema editor',
    exact: true,
  });
  const panel = await tree.boundingBox();
  const handle = await divider.boundingBox();
  if (!panel || !handle) throw new Error('Missing native panel geometry');
  const x = handle.x + handle.width / 2;
  const y = handle.y + handle.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  const layout = await page.locator('.project-modeling__split').boundingBox();
  const explorer = await page.locator('.project-modeling__explorer-aside').boundingBox();
  if (!layout || !explorer) throw new Error('Missing native explorer bounds');
  await page.mouse.move(layout.x + explorer.width + panel.width - width, y, { steps: 15 });
  await page.mouse.up();
  await expect
    .poll(async () => {
      const bounds = await tree.boundingBox();
      if (!bounds) throw new Error('Missing schema bounds after native resize');
      return Math.abs(bounds.width - width);
    })
    .toBeLessThanOrEqual(1);
}

test('native panel visual matrix in both themes without injected sizing rules', async ({
  page,
}) => {
  mkdirSync(directory, { recursive: true });
  await seedWorkspaceAuth(page);
  await installMockedProjectApi(page, SOURCE);
  await openProjectStep(page, 'modeling');
  await expect(page.locator(rootRows).first()).toBeVisible();
  await expect(page.locator('.swagger-ui .info')).toBeVisible();
  for (const dark of [false, true]) {
    if (dark) await page.getByRole('button', { name: 'Toggle light or dark theme' }).click();
    for (const width of [300, 450, 600, 900]) {
      await resizeNativeSchemaPanel(page, width);
      await expect(page.locator('.swagger-ui .info')).toBeVisible();
      await page.screenshot({
        path: resolve(directory, `${dark ? 'dark' : 'light'}-native-${width}.png`),
      });
    }
    await propertyRow(page, 'tags')
      .getByRole('button', { name: 'Array details', exact: true })
      .click();
    await page.screenshot({
      path: resolve(directory, `${dark ? 'dark' : 'light'}-native-array-modal.png`),
    });
    await page.getByRole('button', { name: 'Array items configuration', exact: true }).click();
    await page.screenshot({
      path: resolve(directory, `${dark ? 'dark' : 'light'}-native-items-section.png`),
    });
    await page.keyboard.press('Escape');
  }
});

function fixtureFor(version: string): string {
  const doc = parse(SOURCE);
  if (version === '2.0') {
    doc.swagger = version;
    delete doc.openapi;
    doc.definitions = doc.components.schemas;
    delete doc.components;
    doc.definitions.Customer.properties.choices.items = {
      allOf: [{ type: 'object', properties: { code: { type: 'string' } } }],
    };
  } else doc.openapi = version;
  return stringify(doc).replaceAll(
    '#/components/schemas/',
    version === '2.0' ? '#/definitions/' : '#/components/schemas/',
  );
}
const propertyRow = (page: Page, name: string) =>
  page.locator(rootRows).filter({ has: page.locator(`input.field-row__name[title="${name}"]`) });

async function editorYaml(page: Page): Promise<string> {
  return page.evaluate(() => {
    const browser = window as unknown as {
      ace: { edit: (element: Element) => { getValue: () => string } };
    };
    const element = document.querySelector('.ace_editor');
    if (!element) throw new Error('Code Editor is missing');
    return browser.ace.edit(element).getValue();
  });
}

for (const version of ['2.0', '3.0.3', '3.1.0']) {
  test(`unified array editing is atomic and keeps independent native metadata for OAS ${version}`, async ({
    page,
  }) => {
    const source = fixtureFor(version);
    const before = parse(source);
    const api = await installMockedProjectApi(page, source);
    await seedWorkspaceAuth(page);
    await openProjectStep(page, 'modeling');
    const puts: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'PUT' && request.url().endsWith('/spec'))
        puts.push(request.postDataJSON().content);
    });
    const tags = propertyRow(page, 'tags');
    await expect(tags.getByRole('button', { name: 'Array details', exact: true })).toHaveCount(1);
    await expect(
      tags.getByRole('button', { name: 'Array items details', exact: true }),
    ).toHaveCount(0);
    await tags.getByRole('button', { name: 'Array details', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await page.locator('#detail-minItems').fill('2');
    await page.getByText('uniqueItems', { exact: true }).click();
    await page.locator('#detail-description').fill('Array metadata');
    await page.getByRole('button', { name: 'Array items configuration', exact: true }).click();
    await expect(page.getByText('Required', { exact: true })).toHaveCount(0);
    await expect(page.getByLabel('Nullable', { exact: true })).toHaveCount(
      version === '3.0.3' ? 1 : 0,
    );
    await page.locator('#detail-min-length').fill('3');
    await page.locator('#detail-description').fill('Item metadata');
    await page.locator('#detail-default').fill('alpha');
    await page.locator('#detail-example').fill('beta');
    await page.locator('#detail-enum').fill('alpha\nbeta');
    expect(puts).toHaveLength(0);
    expect(api.getSpecContent()).toBe(source);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => puts.length).toBe(1);
    const expected = version === '2.0' ? before.definitions : before.components.schemas;
    expected.Customer.properties.tags = {
      type: 'array',
      minItems: 2,
      uniqueItems: true,
      description: 'Array metadata',
      items: {
        type: 'string',
        minLength: 3,
        description: 'Item metadata',
        default: 'alpha',
        example: 'beta',
        enum: ['alpha', 'beta'],
      },
    };
    expect(parse(api.getSpecContent())).toEqual(before);
    await page.getByRole('button', { name: 'Code Editor', exact: true }).click();
    await expect(page.locator('.ace_editor')).toBeVisible();
    await expect.poll(async () => parse(await editorYaml(page))).toEqual(before);
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    const file = await (await download).path();
    if (!file) throw new Error('Missing export');
    expect(parse(readFileSync(file, 'utf8'))).toEqual(before);
    await page.reload();
    await page.getByRole('button', { name: 'API Modeling', exact: true }).click();
    await expect(
      propertyRow(page, 'tags').locator('.field-row__type-trigger'),
    ).toHaveAccessibleName('array[string]');
    expect(puts).toHaveLength(1);
  });
}

for (const version of ['2.0', '3.0.3', '3.1.0']) {
  test(`selecting an item model requires a valid reference and keeps unrelated metadata for OAS ${version}`, async ({
    page,
  }) => {
    const source = fixtureFor(version);
    const expected = parse(source);
    const schemas = version === '2.0' ? expected.definitions : expected.components.schemas;
    const api = await installMockedProjectApi(page, source);
    await seedWorkspaceAuth(page);
    await openProjectStep(page, 'modeling');
    const row = propertyRow(page, 'tags');
    await row
      .getByRole('button', { name: 'Change type of items at depth 1: string', exact: true })
      .click();
    await page.getByRole('menuitem', { name: 'model', exact: true }).click();
    expect(parse(api.getSpecContent())).toEqual(expected);
    await page.keyboard.press('Escape');
    expect(parse(api.getSpecContent())).toEqual(expected);
    await row
      .getByRole('button', { name: 'Change type of items at depth 1: string', exact: true })
      .click();
    await page.getByRole('menuitem', { name: 'model', exact: true }).click();
    const ref = version === '2.0' ? '#/definitions/Product' : '#/components/schemas/Product';
    await page
      .getByRole('option')
      .filter({ hasText: /^Product/ })
      .click();
    expect(parse(api.getSpecContent())).toEqual(expected);
    await page.getByRole('button', { name: 'Use this $ref', exact: true }).click();
    schemas.Customer.properties.tags.items = { $ref: ref };
    await expect.poll(() => parse(api.getSpecContent())).toEqual(expected);
    await expect(row.locator('.field-row__type-trigger')).toHaveAccessibleName('array[Product]');
  });
}

test('item type controls are contextual and existing references retain the model name', async ({
  page,
}) => {
  const api = await installMockedProjectApi(page, SOURCE);
  await seedWorkspaceAuth(page);
  await openProjectStep(page, 'modeling');
  const row = propertyRow(page, 'marketPlaceDateTime');
  await expect(row.locator('.field-row__type-trigger')).toHaveAccessibleName('array[Product]');
  await row.getByRole('button', { name: 'Array details', exact: true }).click();
  await page.getByRole('button', { name: 'Array items configuration', exact: true }).click();
  await expect(page.locator('#detail-schema-ref')).toHaveValue('#/components/schemas/Product');
  await expect(page.locator('#detail-min-length')).toHaveCount(0);
  await page.locator('#detail-field-type').selectOption('number');
  await expect(page.locator('#detail-minimum')).toBeVisible();
  await expect(page.locator('#detail-min-length')).toHaveCount(0);
  await expect(page.getByLabel('exclusiveMin', { exact: true })).toHaveCount(0);
  await page.locator('#detail-minimum').fill('5');
  await page.keyboard.press('Escape');
  expect(api.getSpecContent()).toBe(SOURCE);
  await expect(row.locator('.field-row__type-trigger')).toHaveAccessibleName('array[Product]');
  await propertyRow(page, 'matrix')
    .getByRole('button', { name: 'Array details', exact: true })
    .click();
  await page.getByRole('button', { name: 'Array items configuration', exact: true }).click();
  await page.getByRole('button', { name: 'Edit nested items', exact: true }).click();
  await expect(page.locator('#detail-field-type')).toHaveValue('number');
  await page.keyboard.press('Escape');
  expect(api.getSpecContent()).toBe(SOURCE);
});

test('structural items stay protected while their children and business items remain editable', async ({
  page,
}) => {
  const api = await installMockedProjectApi(page, SOURCE);
  await seedWorkspaceAuth(page);
  await openProjectStep(page, 'modeling');
  for (const name of ['tags', 'marketPlaceDateTime', 'matrix']) {
    const row = propertyRow(page, name);
    await expect(row.locator('app-modeling-field-row')).toHaveCount(0);
    await expect(row.locator('.field-row__caret')).toHaveCount(0);
  }
  await expect(
    propertyRow(page, 'matrix').locator('.field-row__type-trigger'),
  ).toHaveAccessibleName('array[array[number]]');
  const structural = propertyRow(page, 'addresses').locator('app-modeling-field-row').first();
  const line = structural.locator('.field-row__line').first();
  await expect(line.locator('.field-row__structural-name')).toHaveCount(0);
  await expect(
    line.locator('input,.field-row__drag,.field-row__type-trigger,[aria-label="Delete field"]'),
  ).toHaveCount(0);
  await structural.locator('input[title="street"]').fill('streetName');
  await expect
    .poll(
      () =>
        parse(api.getSpecContent()).components.schemas.Customer.properties.addresses.items
          .properties.streetName?.type,
    )
    .toBe('string');
  const business = propertyRow(page, 'items');
  await expect(business.locator('.field-row__drag')).toHaveCount(1);
  await business.locator('.field-row__drag').press('Alt+ArrowDown');
  await business.locator('input.field-row__name').fill('businessItems');
  await expect
    .poll(
      () => parse(api.getSpecContent()).components.schemas.Customer.properties.businessItems?.type,
    )
    .toBe('string');
  expect(
    parse(api.getSpecContent()).components.schemas.Customer.properties.addresses.items.properties
      .city.type,
  ).toBe('string');
});

test('modal drafts, expansion and real separator resizing do not parse, mutate, save or refresh Swagger', async ({
  page,
}) => {
  const api = await installMockedProjectApi(page, SOURCE);
  await seedWorkspaceAuth(page);
  await page.setViewportSize({ width: 1800, height: 1000 });
  await openProjectStep(page, 'modeling');
  await installViewProbe(page);
  let puts = 0;
  page.on('request', (request) => {
    if (request.method() === 'PUT' && request.url().endsWith('/spec')) puts++;
  });
  await propertyRow(page, 'tags')
    .getByRole('button', { name: 'Array details', exact: true })
    .click();
  await page.locator('#detail-minItems').fill('9');
  await page.getByRole('button', { name: 'Array items configuration', exact: true }).click();
  await page.locator('#detail-min-length').fill('99');
  await page.keyboard.press('Escape');
  await propertyRow(page, 'addresses').locator('.field-row__caret').first().click();
  await propertyRow(page, 'addresses').locator('.field-row__caret').first().click();
  const separator = page.getByRole('separator', { name: 'Resize explorer and schema editor' });
  const box = await separator.boundingBox();
  if (!box) throw new Error('Missing explorer separator');
  await page.mouse.move(box.x + box.width / 2, box.y + 30);
  await page.mouse.down();
  await page.mouse.move(box.x + 100, box.y + 30, { steps: 10 });
  await page.mouse.up();
  await page.getByRole('separator', { name: 'Resize panels', exact: true }).press('ArrowRight');
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => (window as unknown as BrowserProbe).modelingUiProbe)).toEqual({
    parses: 0,
    writes: 0,
    renders: 0,
    builds: 0,
    commits: 0,
  });
  expect(puts).toBe(0);
  expect(api.getSpecContent()).toBe(SOURCE);
});

test('row controls and labels fit real 300/450/600/900px native schema panels', async ({
  page,
}) => {
  await seedWorkspaceAuth(page);
  await installMockedProjectApi(page, SOURCE);
  await openProjectStep(page, 'modeling');
  await expect(page.locator(rootRows).first()).toBeVisible();
  for (const width of [300, 450, 600, 900]) {
    await resizeNativeSchemaPanel(page, width);
    const tree = page.locator('app-modeling-fields-tree').first();
    const bounds = await tree.boundingBox();
    if (!bounds) throw new Error('Missing tree bounds');
    expect(Math.abs(bounds.width - width)).toBeLessThanOrEqual(1);
    expect(await tree.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(
      true,
    );
    const row = propertyRow(page, 'marketPlaceDateTime');
    for (const control of [
      row.getByRole('button', { name: 'Array details', exact: true }),
      row.getByRole('checkbox', { name: 'Required', exact: true }),
      row.getByRole('checkbox', { name: 'Read only', exact: true }),
      row.getByRole('button', { name: 'Delete field', exact: true }),
    ]) {
      await expect(control).toBeVisible();
      const box = await control.boundingBox();
      if (!box) throw new Error('Missing control bounds');
      expect(box.x).toBeGreaterThanOrEqual(bounds.x);
      expect(box.x + box.width).toBeLessThanOrEqual(bounds.x + bounds.width + 1);
    }

    if (width >= 450) {
      for (const label of await row.locator('.field-row__check span').all())
        await expect(label).toBeVisible();
      const actions = await row.locator('.field-row__actions').first().boundingBox();
      if (!actions) throw new Error('Missing action group');
      expect(actions.x + actions.width).toBeGreaterThan(bounds.x + bounds.width - 12);
    }
  }
});

test('the existing modal body scroll keeps the final string constraint above its footer', async ({
  page,
}) => {
  await seedWorkspaceAuth(page);
  await installMockedProjectApi(page, SOURCE);
  await page.setViewportSize({ width: 1100, height: 600 });
  await openProjectStep(page, 'modeling');
  await propertyRow(page, 'tags')
    .getByRole('button', { name: 'Array details', exact: true })
    .click();
  await page.getByRole('button', { name: 'Array items configuration', exact: true }).click();
  const pattern = page.locator('#detail-pattern');
  await pattern.scrollIntoViewIfNeeded();
  await pattern.fill('^[a-z]+$');
  const control = await pattern.boundingBox();
  const footer = await page.locator('apiora-modal-footer').boundingBox();
  if (!control || !footer) throw new Error('Modal bounds missing');
  expect(control.y + control.height).toBeLessThanOrEqual(footer.y + 1);
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeInViewport();
  await page.keyboard.press('Escape');
});
