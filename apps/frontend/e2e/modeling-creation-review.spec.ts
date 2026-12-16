import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { parse, stringify } from 'yaml';
import { seedWorkspaceAuth } from './fixtures/auth';
import { E2E_PROJECT_ID, installMockedProjectApi } from './fixtures/project';

const rootRows = 'app-modeling-fields-tree > .fields-tree > app-modeling-field-row';
const evidence = resolve(
  process.cwd(),
  '../../docs/validation/assets/modeling-ui-regressions/review',
);
const rowFor = (page: Page, name: string) =>
  page.locator(rootRows).filter({ has: page.locator(`input.field-row__name[title="${name}"]`) });

async function chooseModel(page: Page, name: string) {
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await page
    .getByRole('option')
    .filter({ hasText: new RegExp(`^${name}#?`) })
    .click();
  await page.getByRole('button', { name: 'Use this $ref', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

async function dragSeparator(page: Page, name: string, delta: number) {
  const separator = page.getByRole('separator', { name, exact: true });
  await expect(separator).toBeVisible();
  const box = await separator.boundingBox();
  if (!box) throw new Error('Missing native separator');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + delta, y, { steps: 15 });
  await page.mouse.up();
}

async function addProperty(page: Page, name: string): Promise<Locator> {
  const rows = page.locator(rootRows);
  const count = await rows.count();
  await page.getByRole('button', { name: 'Add schema or property', exact: true }).click();
  await expect(rows).toHaveCount(count + 1);
  const input = rows.last().locator('input.field-row__name').first();
  await expect(input).toHaveValue('');
  await expect(input).toBeFocused();
  await input.fill(name);
  return rowFor(page, name);
}

async function installProject(page: Page, source: string) {
  const statePath = process.env['MODELING_UI_REVIEW_STATE'];
  if (!statePath)
    return { ...(await installMockedProjectApi(page, source)), projectId: E2E_PROJECT_ID };
  const state: { api: string; token: string } = JSON.parse(readFileSync(statePath, 'utf8'));
  expect(new URL(state.api).hostname).toBe('127.0.0.1');
  const headers = { authorization: `Bearer ${state.token}` };
  const response = await page.request.post(`${state.api}/v1/projects/import`, {
    headers,
    data: { content: source },
  });
  expect(response.status()).toBe(201);
  const project: { id: string } = await response.json();
  let content = source;
  await page.route('**/v1/**', async (route) => {
    const request = route.request();
    const requested = new URL(request.url());
    const path = requested.pathname.replace(E2E_PROJECT_ID, project.id);
    const result = await route.fetch({
      url: `${state.api}${path}${requested.search}`,
      headers: { ...request.headers(), ...headers },
    });
    if (path.endsWith('/spec') && result.ok() && request.method() === 'PUT')
      content = request.postDataJSON().content;
    await route.fulfill({ response: result });
  });
  return { getSpecContent: () => content, projectId: project.id };
}

for (const version of ['2.0', '3.0.3', '3.1.0']) {
  test(`creates, configures and persists arrays from an empty model in native panels: OAS ${version}`, async ({
    page,
  }) => {
    mkdirSync(evidence, { recursive: true });
    const source = stringify({
      ...(version === '2.0' ? { swagger: version } : { openapi: version }),
      info: {
        title: `Modeling creation review ${version}${process.env['MODELING_UI_REVIEW_STATE'] ? ' ' + randomUUID().slice(0, 8) : ''}`,
        version: '1.0.0',
      },
      paths: {},
      [version === '2.0' ? 'definitions' : 'components']:
        version === '2.0'
          ? { Product: { type: 'object' }, AlternateProduct: { type: 'object' } }
          : { schemas: { Product: { type: 'object' }, AlternateProduct: { type: 'object' } } },
    });
    const schemas = (content: string) =>
      version === '2.0' ? parse(content).definitions : parse(content).components.schemas;
    await seedWorkspaceAuth(page);
    const api = await installProject(page, source);
    await page.setViewportSize({ width: 1536, height: 864 });
    const capture = async (stage: string) =>
      page.screenshot({
        path: resolve(
          evidence,
          `${version}-${process.env['MODELING_UI_REVIEW_STATE'] ? 'live' : 'mock'}-${stage}.png`,
        ),
      });
    await page.goto(`/workspace/projects/${api.projectId}/modeling`);
    await expect(page.locator('.swagger-ui .info')).toBeVisible();
    await page.getByTitle('Add model', { exact: true }).click();
    const modelInput = page.locator('.modeling-explorer__model-row').first().locator('input');
    await modelInput.fill('Catalog');
    await modelInput.press('Enter');
    await expect(page.locator('.project-modeling__structure-name')).toHaveText('Catalog');
    await capture('empty-model');
    await page.getByRole('button', { name: 'Add schema or property', exact: true }).click();
    const input = page.locator(`${rootRows} input.field-row__name`).first();
    await input.focus();
    expect(
      await input.evaluate((element) => element.getBoundingClientRect().width),
    ).toBeGreaterThanOrEqual(78);
    expect(
      await input.evaluate(
        (element) =>
          element.clientWidth >=
          (element as HTMLInputElement).placeholder.length *
            parseFloat(getComputedStyle(element).fontSize) *
            0.61,
      ),
    ).toBe(true);
    await expect(page.locator('.field-row__check span').first()).toBeVisible();
    await expect(page.locator('.field-row__check span').nth(1)).toBeVisible();
    await capture('new-property');
    await input.pressSequentially('marketPlaceDateTime', { delay: 80 });
    await page.waitForTimeout(800);
    await expect(input).toBeFocused();
    await expect(input).toHaveValue('marketPlaceDateTime');
    expect(await input.evaluate((element) => (element as HTMLInputElement).selectionStart)).toBe(
      19,
    );
    await input.press('Home');
    await input.press('ArrowRight');
    await input.press('x');
    await input.press('Backspace');
    expect(await input.evaluate((element) => (element as HTMLInputElement).selectionStart)).toBe(1);
    await capture('rename');
    await input.fill('products');
    const row = rowFor(page, 'products');
    await row.locator('.field-row__type-segment').first().click();
    await expect(page.getByRole('menu')).toBeVisible({ timeout: 5000 });
    await page.getByRole('menuitem', { name: 'array', exact: true }).click();
    await expect(row.locator('.field-row__type-trigger').first()).toHaveAccessibleName(
      'array[string]',
    );
    await capture('primitive-array');
    await row
      .getByRole('button', { name: 'Change type of items at depth 1: string', exact: true })
      .click();
    await page.getByRole('menuitem', { name: 'model', exact: true }).click();
    await chooseModel(page, 'Product');
    await row.getByRole('button', { name: 'Array details', exact: true }).click();
    await page.getByRole('button', { name: 'Array items configuration', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Choose model', exact: true })).toHaveCount(0);
    await capture('unified-modal');
    await page.keyboard.press('Escape');
    const ref = (name: string) =>
      `${version === '2.0' ? '#/definitions/' : '#/components/schemas/'}${name}`;
    await expect(row.locator('.field-row__type-trigger').first()).toHaveAccessibleName(
      'array[Product]',
    );
    await expect
      .poll(() => schemas(api.getSpecContent()).Catalog?.properties?.products)
      .toEqual({ type: 'array', items: { $ref: ref('Product') } });
    await capture('reference-array');
    await row
      .getByRole('button', { name: 'Change type of items at depth 1: Product', exact: true })
      .click();
    await page.getByRole('menuitem', { name: 'model', exact: true }).click();
    await chooseModel(page, 'AlternateProduct');
    await expect(row.locator('.field-row__type-trigger').first()).toHaveAccessibleName(
      'array[AlternateProduct]',
    );
    await row
      .getByRole('button', {
        name: 'Change type of items at depth 1: AlternateProduct',
        exact: true,
      })
      .click();
    await page.getByRole('menuitem', { name: 'object', exact: true }).click();
    await expect(row.locator('.field-row__type-trigger').first()).toHaveAccessibleName(
      'array[object]',
    );
    const structural = row.locator('app-modeling-field-row').first();
    await structural.getByTitle('Add child schema or property', { exact: true }).click();
    await structural.locator('input.field-row__name').fill('sku');
    await expect
      .poll(() => schemas(api.getSpecContent()).Catalog?.properties?.products.items.properties?.sku)
      .toEqual({ type: 'string' });
    await capture('anonymous-object');
    await row
      .getByRole('button', { name: 'Change type of items at depth 1: object', exact: true })
      .click();
    await page.getByRole('menuitem', { name: 'array', exact: true }).click();
    await row
      .getByRole('button', { name: 'Change type of items at depth 2: string', exact: true })
      .click();
    await page.getByRole('menuitem', { name: 'number', exact: true }).click();
    await expect(row.locator('.field-row__type-trigger').first()).toHaveAccessibleName(
      'array[array[number]]',
    );
    await expect
      .poll(() => schemas(api.getSpecContent()).Catalog?.properties?.products?.items?.items?.type)
      .toBe('number');
    await capture('nested-array');
    await addProperty(page, 'items');
    const business = rowFor(page, 'items');
    await business.getByRole('checkbox', { name: 'Required', exact: true }).check();
    await business.getByRole('checkbox', { name: 'Read only', exact: true }).check();
    await expect.poll(() => schemas(api.getSpecContent()).Catalog?.required).toEqual(['items']);
    await expect
      .poll(() => schemas(api.getSpecContent()).Catalog?.properties?.items.readOnly)
      .toBe(true);
    await addProperty(page, 'temporary');
    await rowFor(page, 'temporary')
      .getByRole('button', { name: 'Delete field', exact: true })
      .click();
    await expect(rowFor(page, 'temporary')).toHaveCount(0);
    for (const [name, type] of [
      ['hasStock', 'boolean'],
      ['amount', 'number'],
      ['count', 'integer'],
    ] as const) {
      const created = await addProperty(page, name);
      await created.locator('.field-row__type-segment').first().click();
      await page.getByRole('menuitem', { name: type, exact: true }).click();
      await expect(created.locator('.field-row__type-trigger')).toHaveText(type);
    }
    const from = await rowFor(page, 'count').locator('.field-row__drag').boundingBox();
    const to = await rowFor(page, 'products').locator('.field-row__drag').boundingBox();
    if (!from || !to) throw new Error('Missing property drag handles');
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 15 });
    await page.mouse.up();
    await expect
      .poll(() => Object.keys(schemas(api.getSpecContent()).Catalog.properties)[0])
      .toBe('count');
    await capture('mixed-properties');
    // Both native splitters, with Swagger still visible. No injected sizing rules.
    await dragSeparator(page, 'Resize panels', 300);
    await dragSeparator(page, 'Resize explorer and schema editor', -60);
    await expect(page.locator('.swagger-ui .info')).toBeVisible();
    await capture('wide-native-panels');
    for (const fieldRow of await page.locator(rootRows).all()) {
      const actions = fieldRow.locator('.field-row__actions').first();
      const lineBox = await fieldRow.locator('.field-row__line').first().boundingBox();
      const actionsBox = await actions.boundingBox();
      if (!lineBox || !actionsBox) throw new Error('Missing grouped row geometry');
      expect(actionsBox.x + actionsBox.width).toBeGreaterThan(lineBox.x + lineBox.width - 12);
      const contentBox = await fieldRow.locator('.field-row__content').first().boundingBox();
      if (!contentBox) throw new Error('Missing left group');
      expect(contentBox.x + contentBox.width).toBeLessThanOrEqual(actionsBox.x + 1);
    }
    const line = row.locator('.field-row__line').first();
    const deleteBox = await row
      .getByRole('button', { name: 'Delete field', exact: true })
      .boundingBox();
    const bounds = await line.boundingBox();
    if (!deleteBox || !bounds) throw new Error('Missing row geometry');
    expect(deleteBox.x + deleteBox.width).toBeGreaterThan(bounds.x + bounds.width - 12);
    expect(deleteBox.x + deleteBox.width).toBeLessThanOrEqual(bounds.x + bounds.width);
    await dragSeparator(page, 'Resize panels', -160);
    await capture('narrow-native-panels');
    await page.getByRole('button', { name: 'Code Editor', exact: true }).click();
    await expect(page.locator('.ace_editor')).toBeVisible();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    const path = await (await download).path();
    if (!path) throw new Error('Missing export');
    expect(schemas(readFileSync(path, 'utf8')).Catalog).toEqual(
      schemas(api.getSpecContent()).Catalog,
    );
    await page.reload();
    await page.getByRole('button', { name: 'API Modeling', exact: true }).click();
    await expect(rowFor(page, 'products').locator('.field-row__type-trigger')).toHaveAccessibleName(
      'array[array[number]]',
    );
    expect(schemas(api.getSpecContent()).Product).toEqual({ type: 'object' });
  });
}
