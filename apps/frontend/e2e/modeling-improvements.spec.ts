import { readFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';
import { parse, stringify } from 'yaml';

import { countOpenApiContentLines, isOpenApiStudioContentTooLarge } from '@apiora/contracts';
import { readRejectedDraft, setAceYaml } from './fixtures/code-editor';
import { seedWorkspaceAuth } from './fixtures/auth';
import { E2E_PROJECT_ID, installMockedProjectApi, openProjectStep } from './fixtures/project';
import { selectors } from './fixtures/selectors';

const SOURCE = `openapi: 3.0.3
info: { title: rere, version: 1.0.0 }
paths: {}
components:
  schemas:
    Customer:
      type: object
      description: Customer metadata
      properties:
        id: { type: string, format: uuid } # Stable identifier
        name: { type: string, minLength: 1 }
        address:
          type: object
          properties:
            street: { type: string }
            city: { type: string }
        customers:
          type: array
          items: { $ref: '#/components/schemas/Customer' }
        matrix:
          type: array
          items:
            type: array
            items: { type: number }
    Payment:
      allOf:
        - $ref: '#/components/schemas/Customer'
        - oneOf:
            - { type: string, pattern: '^SEPA' }
            - { type: number, minimum: 0 }
  examples:
    Customer: { value: { id: customer-id } }
    Payment: { value: { amount: 25 } }
`;

function schemaOrder(content: string): string[] {
  return Object.keys(parse(content).components.schemas);
}

function propertyOrder(content: string): string[] {
  return Object.keys(parse(content).components.schemas.Customer.properties);
}

test.beforeEach(async ({ page }) => {
  await seedWorkspaceAuth(page);
});

test('keyboard reorder persists models through save, code, reload and export', async ({ page }) => {
  const api = await installMockedProjectApi(page, SOURCE);
  let saves = 0;
  page.on('request', (request) => {
    if (request.method() === 'PUT' && request.url().endsWith(`/projects/${E2E_PROJECT_ID}/spec`))
      saves += 1;
  });
  await openProjectStep(page, 'modeling');
  const models = page.locator('.modeling-explorer__model-row');
  await expect(models).toHaveCount(2);
  expect(saves).toBe(0);
  await models
    .filter({ hasText: 'Payment' })
    .getByRole('button', { name: /^Reorder/ })
    .press('Alt+ArrowUp');
  await expect.poll(() => schemaOrder(api.getSpecContent())).toEqual(['Payment', 'Customer']);
  expect(saves).toBe(1);
  expect(api.getSpecContent()).toContain('# Stable identifier');
  await page.locator(selectors.codeTab).click();
  await expect(page.locator(selectors.aceEditor)).toBeVisible();
  await page.reload();
  await expect(models.first()).toContainText('Payment');
  const downloadPromise = page.waitForEvent('download');
  await page.locator(selectors.exportButton).click();
  const download = await downloadPromise;
  const path = await download.path();
  if (!path) throw new Error('Export was not downloaded');
  const content = readFileSync(path, 'utf8');
  expect(schemaOrder(content)).toEqual(['Payment', 'Customer']);
  expect(parse(content)).toEqual(parse(SOURCE));
  expect(content).toContain('# Stable identifier');
});

test('drag is visual until drop and persists sibling property order once', async ({ page }) => {
  const api = await installMockedProjectApi(page, SOURCE);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  let saves = 0;
  page.on('request', (request) => {
    if (request.method() === 'PUT' && request.url().endsWith('/spec')) saves += 1;
  });
  await openProjectStep(page, 'modeling');
  const rootRows = page.locator('app-modeling-fields-tree > .fields-tree > app-modeling-field-row');
  await expect(rootRows).toHaveCount(5);
  const first = rootRows.nth(0).locator('.field-row__drag').first();
  const second = rootRows.nth(1).locator('.field-row__drag').first();
  const start = await second.boundingBox();
  const end = await first.boundingBox();
  if (!start || !end) throw new Error('Drag handles are not visible');
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2, { steps: 12 });
  expect(saves).toBe(0);
  expect(api.getSpecContent()).toBe(SOURCE);
  await page.mouse.up();
  await expect.poll(() => propertyOrder(api.getSpecContent())[0]).toBe('name');
  expect(saves).toBe(1);
  expect(errors).toEqual([]);
  expect(api.getSpecContent()).toContain('# Stable identifier');
});

test('array labels hide items, nested composition members can be added without naming a property', async ({
  page,
}) => {
  await installMockedProjectApi(page, SOURCE);
  await openProjectStep(page, 'modeling');
  const tree = page.locator('app-modeling-fields-tree');
  await expect(tree.getByRole('group', { name: 'array[Customer]', exact: true })).toHaveCount(1);
  await expect(tree.getByRole('group', { name: 'array[array[number]]', exact: true })).toHaveCount(
    1,
  );
  await expect(tree).not.toContainText('items');
  await page
    .locator('.modeling-explorer__model-row')
    .filter({ hasText: 'Payment' })
    .locator('.modeling-explorer__model-name')
    .click();
  await expect(page.locator('.project-modeling__structure-name')).toHaveText('Payment');
  await expect(tree).toContainText('oneOf');
  const slot = tree.locator('.field-row__schema-type').first();
  await slot.getByRole('button', { name: 'Change type: Customer', exact: true }).click();
  await page
    .locator('.modeling-type-menu')
    .getByRole('menuitem', { name: 'anyOf', exact: true })
    .click();
  await expect(tree.locator('.field-row__schema-type').first()).toHaveText('anyOf');
  await tree.locator('[title="Add child schema or property"]').first().click();
  await expect(tree.locator('input.field-row__name')).toHaveCount(0);
});

test('search disables list reordering and unchanged keyboard moves do not save', async ({
  page,
}) => {
  const api = await installMockedProjectApi(page, SOURCE);
  await openProjectStep(page, 'modeling');
  const customer = page.locator('.modeling-explorer__model-row').filter({ hasText: 'Customer' });
  await customer.getByRole('button', { name: /^Reorder/ }).press('Alt+ArrowUp');
  await page.locator('#model-explorer-search').fill('Payment');
  await expect(page.locator('.modeling-explorer__model-row')).toHaveCount(1);
  await page
    .locator('.modeling-explorer__model-row')
    .getByRole('button', { name: /^Reorder/ })
    .press('Alt+ArrowUp');
  expect(api.getSpecContent()).toBe(SOURCE);
});

test('nested object and composition order survive saving without losing metadata', async ({
  page,
}) => {
  const api = await installMockedProjectApi(page, SOURCE);
  await openProjectStep(page, 'modeling');
  const address = page
    .locator('app-modeling-fields-tree > .fields-tree > app-modeling-field-row')
    .nth(2);
  const city = address.locator('app-modeling-field-row').nth(1);
  await city.locator('.field-row__drag').press('Alt+ArrowUp');
  await expect
    .poll(() =>
      Object.keys(
        parse(api.getSpecContent()).components.schemas.Customer.properties.address.properties,
      ),
    )
    .toEqual(['city', 'street']);
  await page
    .locator('.modeling-explorer__model-row')
    .filter({ hasText: 'Payment' })
    .locator('.modeling-explorer__model-name')
    .click();
  await expect(page.locator('.project-modeling__structure-name')).toHaveText('Payment');
  const slots = page.locator('app-modeling-fields-tree > .fields-tree > app-modeling-field-row');
  await slots.nth(1).locator('.field-row__drag').first().press('Alt+ArrowUp');
  await expect
    .poll(() => parse(api.getSpecContent()).components.schemas.Payment.allOf[0].oneOf?.length)
    .toBe(2);
  expect(api.getSpecContent()).toContain("pattern: '^SEPA'");
});

test('Escape cancels a pending drag without saving', async ({ page }) => {
  const api = await installMockedProjectApi(page, SOURCE);
  await openProjectStep(page, 'modeling');
  const rows = page.locator('.modeling-explorer__model-row');
  const source = await rows
    .nth(1)
    .getByRole('button', { name: /^Reorder/ })
    .boundingBox();
  const target = await rows.nth(0).boundingBox();
  if (!source || !target) throw new Error('Model drag handles are missing');
  await page.mouse.move(source.x + 5, source.y + 5);
  await page.mouse.down();
  await page.mouse.move(target.x + 5, target.y + 5, { steps: 10 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(rows.first()).toContainText('Customer');
  expect(api.getSpecContent()).toBe(SOURCE);
});

test('reusable examples are reordered in components.examples', async ({ page }) => {
  const api = await installMockedProjectApi(page, SOURCE);
  await openProjectStep(page, 'modeling');
  await page.getByRole('button', { name: 'Examples', exact: true }).click();
  const examples = page.locator('app-modeling-component-list').filter({ hasText: 'Payment' });
  await examples
    .locator('.component-row')
    .filter({ hasText: 'Payment' })
    .getByRole('button', { name: /^Reorder/ })
    .press('Alt+ArrowUp');
  await expect
    .poll(() => Object.keys(parse(api.getSpecContent()).components.examples))
    .toEqual(['Payment', 'Customer']);
});

test('benchmark large-contract drops and record save and preview counts', async ({
  browser,
}, testInfo) => {
  // Five cold page loads share one test. Keep interaction checks on their normal deadlines.
  testInfo.setTimeout(180_000);
  const measurements: Record<string, number>[] = [];
  for (const targetLines of [1000, 3000, 10000, 20000, 50000]) {
    const count = Math.ceil((targetLines - 7) / 5);
    const legacy = targetLines === 50_000;
    const comment = targetLines === 20_000 ? ' # ' + 'x'.repeat(35) : '';
    const source = [
      'openapi: 3.0.3',
      'info: { title: rere, version: 1.0.0 }',
      'paths: {}',
      'components:',
      '  schemas:',
      ...Array.from(
        { length: count },
        (_, index) =>
          `    Model${index}:\n      type: object\n      properties:\n        id:\n          type: string${comment}`,
      ),
      '',
    ].join('\n');
    expect(countOpenApiContentLines(source)).toBe(targetLines);
    expect(isOpenApiStudioContentTooLarge(source)).toBe(legacy);
    if (targetLines === 20_000) expect(source.length).toBeGreaterThan(498_000);
    // Give each size a fresh renderer and independent API routes.
    const page = await browser.newPage();
    await seedWorkspaceAuth(page);
    const api = await installMockedProjectApi(page, source);
    let saves = 0;
    const onRequest = (request: { method(): string; url(): string }) => {
      if (request.method() === 'PUT' && request.url().endsWith('/spec')) saves += 1;
    };
    page.on('request', onRequest);
    await openProjectStep(page, 'modeling');
    const rows = page.locator('.modeling-explorer__model-row');
    await rows.nth(1).waitFor({ state: 'visible', timeout: 60_000 });
    // Avoid a full-page ARIA snapshot while Swagger mounts thousands of schemas.
    await page.locator('.swagger-ui .info').waitFor({ state: 'visible', timeout: 60_000 });
    await page.evaluate(() => {
      const probe = { swaggerRenders: 0, handlerMs: 0 };
      const target = window as unknown as {
        ng: { getComponent(element: Element): { render: (spec: unknown) => Promise<void> } };
        modelingProbe: typeof probe;
      };
      const element = document.querySelector('app-swagger-preview');
      if (!element) throw new Error('Swagger preview is missing');
      const component = target.ng.getComponent(element);
      const render = component.render.bind(component);
      component.render = (spec) => {
        probe.swaggerRenders += 1;
        return render(spec);
      };
      target.modelingProbe = probe;
      const measure = (event: KeyboardEvent) => {
        if (!event.altKey || event.key !== 'ArrowUp') return;
        const start = performance.now();
        setTimeout(() => {
          probe.handlerMs = performance.now() - start;
        }, 0);
        document.removeEventListener('keydown', measure, true);
      };
      document.addEventListener('keydown', measure, true);
    });
    await rows
      .nth(1)
      .getByRole('button', { name: /^Reorder/ })
      .press('Alt+ArrowUp');
    if (legacy) {
      await expect(rows.first()).toContainText('Model1');
    } else {
      await expect.poll(() => schemaOrder(api.getSpecContent())[0]).toBe('Model1');
    }
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (window as unknown as { modelingProbe: { swaggerRenders: number } }).modelingProbe
              .swaggerRenders,
        ),
      )
      .toBe(1);
    const probe = await page.evaluate(
      () =>
        (window as unknown as { modelingProbe: { swaggerRenders: number; handlerMs: number } })
          .modelingProbe,
    );
    measurements.push({
      lines: countOpenApiContentLines(source),
      units: source.length,
      saves,
      swaggerRenders: probe.swaggerRenders,
      handlerMs: probe.handlerMs,
    });
    if (legacy) {
      const draft = await readRejectedDraft(page, api, source);
      expect(saves).toBe(0);
      expect(schemaOrder(draft)).toEqual(['Model1', 'Model0', ...schemaOrder(source).slice(2)]);
      // Leave space for private Studio metadata merged on a Code Editor save.
      const reduced = draft.slice(0, draft.indexOf('    Model3979:'));
      expect(countOpenApiContentLines(reduced)).toBe(19_900);
      await setAceYaml(page, reduced);
      await expect.poll(() => api.getSpecRevision()).toBe(2);
      expect(schemaOrder(api.getSpecContent())).toEqual(schemaOrder(reduced));
    }
    expect(saves).toBe(1);
    expect(api.getSpecRevision()).toBe(2);
    expect(isOpenApiStudioContentTooLarge(api.getSpecContent())).toBe(false);
    page.off('request', onRequest);
    await page.close();
  }
  await testInfo.attach('modeling-drop-benchmark.json', {
    body: JSON.stringify(measurements, null, 2),
    contentType: 'application/json',
  });
  console.log('MODELING_DROP_BENCHMARK', JSON.stringify(measurements));
});

test('Swagger 2 model reordering preserves native definitions after reload', async ({ page }) => {
  const source =
    'swagger: "2.0"\ninfo: { title: rere, version: 1.0.0 }\npaths: {}\ndefinitions:\n  Customer: { type: object, properties: { id: { type: string } } }\n  Payment: { type: object, properties: { amount: { type: number } } }\n';
  const api = await installMockedProjectApi(page, source);
  await openProjectStep(page, 'modeling');
  const rows = page.locator('.modeling-explorer__model-row');
  await expect(rows).toHaveCount(2);
  await rows
    .nth(1)
    .getByRole('button', { name: /^Reorder/ })
    .press('Alt+ArrowUp');
  await expect
    .poll(() => Object.keys(parse(api.getSpecContent()).definitions))
    .toEqual(['Payment', 'Customer']);
  expect(parse(api.getSpecContent()).components).toBeUndefined();
  await page.reload();
  await expect(rows.first()).toContainText('Payment');
});

for (const version of ['2.0', '3.0.3', '3.1.0']) {
  test(`property lifecycle preserves neighboring schemas for ${version}`, async ({ page }) => {
    const fixture = parse(SOURCE);
    if (version === '2.0') {
      delete fixture.openapi;
      fixture.swagger = '2.0';
      fixture.definitions = fixture.components.schemas;
      fixture.definitions.Payment = {
        type: 'object',
        properties: { amount: { type: 'number', minimum: 0 } },
      };
      delete fixture.components;
    } else fixture.openapi = version;
    const yaml = stringify(fixture).replaceAll(
      version === '2.0' ? '#/components/schemas/' : '#/definitions/',
      version === '2.0' ? '#/definitions/' : '#/components/schemas/',
    );
    const api = await installMockedProjectApi(page, yaml);
    await openProjectStep(page, 'modeling');
    const rows = page.locator('app-modeling-fields-tree > .fields-tree > app-modeling-field-row');
    await expect(rows).toHaveCount(5);
    const name = rows.nth(1).locator('input.field-row__name').first();
    await name.fill('displayName');
    const catalog = (content: string) => {
      const doc = parse(content);
      return version === '2.0' ? doc.definitions : doc.components.schemas;
    };
    await expect
      .poll(() => catalog(api.getSpecContent()).Customer.properties.displayName?.type)
      .toBe('string');
    expect(catalog(api.getSpecContent()).Payment).toEqual(catalog(yaml).Payment);
    await page.getByRole('button', { name: 'Add schema or property', exact: true }).click();
    await expect(rows).toHaveCount(6);
    await rows.last().locator('input.field-row__name').first().fill('reference');
    await expect
      .poll(() => catalog(api.getSpecContent()).Customer.properties.reference?.type)
      .toBe('string');
    await rows.last().locator('.field-row__icon-btn--danger').first().click();
    await expect
      .poll(() => Object.keys(catalog(api.getSpecContent()).Customer.properties))
      .toEqual(['id', 'displayName', 'address', 'customers', 'matrix']);
    expect(catalog(api.getSpecContent()).Payment).toEqual(catalog(yaml).Payment);
    expect(catalog(api.getSpecContent()).Customer.properties.address).toEqual(
      catalog(yaml).Customer.properties.address,
    );
  });
}

test('closed expansion, stable IDs and selected model survive reordering', async ({ page }) => {
  const api = await installMockedProjectApi(page, SOURCE);
  await openProjectStep(page, 'modeling');
  const rows = page.locator('app-modeling-fields-tree > .fields-tree > app-modeling-field-row');
  await rows.nth(2).locator('.field-row__caret').first().click();
  const readState = () =>
    page.evaluate(() => {
      const runtime = window as unknown as {
        ng: {
          getComponent(element: Element): {
            selectedModelId(): string;
            selectedModel(): {
              id: string;
              fields: { id: string; name: string; expanded: boolean }[];
            };
          };
        };
      };
      const element = document.querySelector('app-project-modeling-page');
      if (!element) throw new Error('Modeling page is missing');
      const component = runtime.ng.getComponent(element);
      return {
        selected: component.selectedModelId(),
        fields: component
          .selectedModel()
          .fields.map((field) => ({ id: field.id, name: field.name, expanded: field.expanded })),
      };
    });
  const before = await readState();
  expect(before.fields.find((field) => field.name === 'address')?.expanded).toBe(false);
  await page
    .locator('.modeling-explorer__model-row')
    .filter({ hasText: 'Payment' })
    .getByRole('button', { name: /^Reorder/ })
    .press('Alt+ArrowUp');
  await expect.poll(() => schemaOrder(api.getSpecContent())).toEqual(['Payment', 'Customer']);
  const after = await readState();
  expect(after.selected).toBe(before.selected);
  expect(after.fields).toEqual(before.fields);
});
