import { readFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';
import { parse, stringify } from 'yaml';

import { seedWorkspaceAuth } from './fixtures/auth';
import { installMockedProjectApi, openProjectStep } from './fixtures/project';
import { selectors } from './fixtures/selectors';

for (const version of ['2.0', '3.0.3', '3.1.0']) {
  test(`supported edits preserve unrepresented schemas in OAS ${version}`, async ({ page }) => {
    await seedWorkspaceAuth(page);
    const properties = {
      label: { type: 'string' },
      inferred: { properties: { code: { type: 'string' } }, 'x-owner': 'Payments' },
      ...(version === '3.1.0'
        ? {
            denied: false,
            allowed: true,
            union: { type: ['string', 'null'] },
            numeric: { type: 'number', exclusiveMinimum: 0 },
            annotation: {
              type: 'string',
              default: null,
              example: null,
              const: 'SEPA',
              unevaluatedProperties: false,
            },
          }
        : {}),
    };
    const catalog = {
      Envelope: { type: 'object', properties },
      Opaque: version === '3.1.0' ? false : { type: 'string', enum: ['SEPA'] },
    };
    const fixture = {
      ...(version === '2.0'
        ? { swagger: version, definitions: catalog }
        : { openapi: version, components: { schemas: catalog } }),
      info: { title: 'Integrity API', version: '1.0.0' },
      paths: {},
    };
    const yaml = stringify(fixture);
    const schemas = (content: string) => {
      const doc = parse(content);
      return doc.swagger ? doc.definitions : doc.components.schemas;
    };
    const api = await installMockedProjectApi(page, yaml);
    await openProjectStep(page, 'modeling');
    const roots = page.locator('app-modeling-fields-tree > .fields-tree > app-modeling-field-row');
    await roots.first().locator('[title="Field details"]').click();
    await page.locator('#detail-description').fill('Only the label changes');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    const expected = {
      ...catalog,
      Envelope: {
        ...catalog.Envelope,
        properties: {
          ...properties,
          label: { type: 'string', description: 'Only the label changes' },
        },
      },
    };
    await expect.poll(() => schemas(api.getSpecContent())).toEqual(expected);
    await roots
      .first()
      .getByRole('button', { name: /^Reorder/ })
      .press('Alt+ArrowDown');
    await expect
      .poll(() => Object.keys(schemas(api.getSpecContent()).Envelope.properties)[0])
      .toBe('inferred');
    expect(schemas(api.getSpecContent())).toEqual(expected);
    if (version === '3.1.0') {
      const denied = roots.filter({ hasText: 'denied' });
      await expect(denied).toContainText('Unsupported schema (Code Editor)');
      await expect(denied.locator('input.field-row__name')).toHaveCount(0);
      await expect(denied.getByRole('button', { name: 'Delete field' })).toHaveCount(0);
    }
    await page.locator(selectors.codeTab).click();
    await expect(page.locator(selectors.aceEditor)).toContainText('Only the label changes');
    await page.reload();
    const downloadPromise = page.waitForEvent('download');
    await page.locator(selectors.exportButton).click();
    const path = await (await downloadPromise).path();
    if (!path) throw new Error('Missing export');
    expect(schemas(readFileSync(path, 'utf8'))).toEqual(expected);
  });
}

test('cyclic YAML is preserved in a read-only Modeling state without saving', async ({ page }) => {
  await seedWorkspaceAuth(page);
  const source =
    'openapi: 3.1.0\ninfo: { title: Recursive API, version: 1.0.0 }\npaths: {}\ncomponents:\n  schemas:\n    Node: &node\n      type: object\n      properties: { self: *node }\n';
  const api = await installMockedProjectApi(page, source);
  let puts = 0;
  page.on('request', (request) => {
    if (request.method() === 'PUT' && request.url().endsWith('/spec')) puts += 1;
  });
  await openProjectStep(page, 'modeling');
  await expect(page.getByRole('alert')).toContainText('This YAML graph cannot be edited safely');
  await expect(page.getByTitle('Add model', { exact: true })).toBeDisabled();
  await page.locator(selectors.codeTab).click();
  await expect(page.locator(selectors.aceEditor)).toContainText('&node');
  const promise = page.waitForEvent('download');
  await page.locator(selectors.exportButton).click();
  const file = await (await promise).path();
  if (!file) throw new Error('Missing export');
  expect(readFileSync(file, 'utf8').trim()).toBe(source.trim());
  expect(api.getSpecContent()).toBe(source);
  expect(puts).toBe(0);
});

test('editing a neighbor preserves shared anchors while their models remain read-only', async ({
  page,
}) => {
  await seedWorkspaceAuth(page);
  const source = `openapi: 3.1.0
info: { title: Shared API, version: 1.0.0 }
paths: {}
components:
  schemas:
    Address: &address
      type: object
      properties: { city: { type: string } }
    Home: *address
    Work: *address
    Customer:
      type: object
      properties: { label: { type: string } }
`;
  const api = await installMockedProjectApi(page, source);
  await openProjectStep(page, 'modeling');
  await expect(page.locator('.modeling-explorer__model-row')).toHaveCount(1);
  await expect(page.locator('.modeling-explorer')).toContainText(
    'Edit in Code Editor: Address, Home, Work',
  );
  await page.locator('input.field-row__name').fill('displayName');
  await expect
    .poll(() => parse(api.getSpecContent()).components.schemas.Customer.properties)
    .toEqual({ displayName: { type: 'string' } });
  const saved = api.getSpecContent();
  expect(saved).toContain('&address');
  expect(saved).toContain('Home: *address');
  expect(saved).toContain('Work: *address');
  const after = parse(saved).components.schemas;
  expect(after.Address).toEqual(parse(source).components.schemas.Address);
  expect(after.Address).toBe(after.Home);
  expect(after.Home).toBe(after.Work);
});

test('deleting a referenced model is refused without coercing consumers or saving', async ({
  page,
}) => {
  await seedWorkspaceAuth(page);
  const fixture = stringify({
    openapi: '3.1.0',
    info: { title: 'Reference API', version: '1.0.0' },
    paths: {},
    components: {
      schemas: {
        Customer: { type: 'object', properties: { id: { type: 'string' } } },
        Consumer: {
          type: 'object',
          properties: { customer: { $ref: '#/components/schemas/Customer' } },
        },
      },
    },
  });
  const api = await installMockedProjectApi(page, fixture);
  let puts = 0;
  page.on('request', (request) => {
    if (request.method() === 'PUT' && request.url().endsWith('/spec')) puts += 1;
  });
  await openProjectStep(page, 'modeling');
  await page
    .locator('.modeling-explorer__model-row')
    .filter({ hasText: 'Customer' })
    .locator('.modeling-explorer__delete')
    .click();
  await page.getByRole('button', { name: 'Delete model', exact: true }).click();
  await expect(
    page.getByText('This model is referenced by the contract.', { exact: false }),
  ).toBeVisible();
  await expect(page.locator('.modeling-explorer__model-row')).toHaveCount(2);
  expect(api.getSpecContent()).toBe(fixture);
  expect(puts).toBe(0);
});

test('inline request edits survive rehydration without changing response booleans or payload annotations', async ({
  page,
}) => {
  await seedWorkspaceAuth(page);
  const label: { type: string; description?: string } = { type: 'string' };
  const schema = {
    properties: { label, denied: false },
    additionalProperties: false,
    example: { deprecated: false },
    'x-retention-date': '2026-01-02',
  };
  const fixture = {
    openapi: '3.1.0',
    info: { title: 'Inline API', version: '1.0.0' },
    paths: {
      '/customers': {
        post: {
          requestBody: { content: { 'application/json': { schema } } },
          responses: {
            '200': { description: 'OK', content: { 'application/json': { schema: false } } },
          },
        },
      },
    },
    components: { schemas: {} },
  };
  const api = await installMockedProjectApi(page, stringify(fixture));
  await openProjectStep(page, 'modeling');
  const openRequest = async () => {
    await page.locator('.modeling-explorer__folder-title').filter({ hasText: 'Requests' }).click();
    await page.locator('.modeling-route-list__row').filter({ hasText: '/customers' }).click();
  };
  await openRequest();
  const first = page
    .locator('app-modeling-fields-tree > .fields-tree > app-modeling-field-row')
    .first();
  await first.locator('[title="Field details"]').click();
  await page.locator('#detail-description').fill('Edited inline');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const publicContent = () =>
    Object.fromEntries(
      Object.entries(parse(api.getSpecContent())).filter(([key]) => !key.startsWith('x-apiora-')),
    );
  const expected = structuredClone(fixture);
  expected.paths['/customers'].post.requestBody.content[
    'application/json'
  ].schema.properties.label = { type: 'string', description: 'Edited inline' };
  await expect.poll(publicContent).toEqual(expected);
  await page.reload();
  await openRequest();
  await first.locator('[title="Field details"]').click();
  await expect(page.locator('#detail-description')).toHaveValue('Edited inline');
  await page.locator('#detail-description').fill('Edited again after reload');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  expected.paths['/customers'].post.requestBody.content[
    'application/json'
  ].schema.properties.label.description = 'Edited again after reload';
  await expect.poll(publicContent).toEqual(expected);
  await page.locator('.modeling-explorer__folder-title').filter({ hasText: 'Responses' }).click();
  await page
    .locator('.modeling-explorer__zone')
    .filter({ hasText: 'Responses' })
    .locator('.modeling-route-list__row')
    .filter({ hasText: '/customers' })
    .click();
  await expect(page.locator('.project-modeling__model-type-label')).toHaveText(
    'Unsupported schema (Code Editor)',
  );
  await expect(page.locator('.project-modeling__model-type-label')).toBeDisabled();
});

test('a rename followed by another edit preserves updated references and opaque payload data', async ({
  page,
}) => {
  await seedWorkspaceAuth(page);
  const fixture = stringify({
    openapi: '3.1.0',
    info: { title: 'Rename API', version: '1.0.0' },
    paths: {},
    components: {
      schemas: {
        Customer: {
          type: 'object',
          properties: { self: { $ref: '#/components/schemas/Customer' } },
        },
        Consumer: {
          type: 'object',
          properties: { label: { type: 'string' } },
          if: { $ref: '#/components/schemas/Customer' },
          example: { $ref: '#/components/schemas/Customer' },
          customKeyword: { $ref: '#/components/schemas/Customer' },
        },
      },
    },
  });
  const api = await installMockedProjectApi(page, fixture);
  await openProjectStep(page, 'modeling');
  const rows = page.locator('.modeling-explorer__model-row');
  await rows.filter({ hasText: 'Customer' }).getByTitle('Rename model').click();
  const name = page.locator('input.modeling-explorer__model-name');
  await name.fill('Account');
  await name.press('Enter');
  await expect
    .poll(() => parse(api.getSpecContent()).components.schemas.Account?.properties.self.$ref)
    .toBe('#/components/schemas/Account');
  await rows.filter({ hasText: 'Consumer' }).locator('.modeling-explorer__model-name').click();
  await page.locator('[title="Field details"]').first().click();
  await page.locator('#detail-description').fill('Edited after rename');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect
    .poll(
      () => parse(api.getSpecContent()).components.schemas.Consumer.properties.label.description,
    )
    .toBe('Edited after rename');
  const schemas = parse(api.getSpecContent()).components.schemas;
  expect(schemas.Consumer.if.$ref).toBe('#/components/schemas/Account');
  expect(schemas.Consumer.example.$ref).toBe('#/components/schemas/Customer');
  expect(schemas.Consumer.customKeyword.$ref).toBe('#/components/schemas/Customer');
  expect(schemas.Account.properties.self.$ref).toBe('#/components/schemas/Account');
});
