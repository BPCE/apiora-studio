import { readFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';
import { parse } from 'yaml';

import { seedWorkspaceAuth } from './fixtures/auth';
import { installMockedProjectApi, openProjectStep } from './fixtures/project';

const SOURCE = `openapi: 3.0.2
info:
  title: Modeling reproduction
  version: '1.0.0'
paths: {}
components:
  schemas:
    Email:
      description: User email address
      type: string
      format: test
      example: john.smith@example.com
    User:
      type: object
      properties:
        username:
          type: string
        email:
          $ref: '#/components/schemas/Email'
`;

test('valid primitive Email is visible and opening Modeling never saves the reproduction', async ({
  page,
}) => {
  await seedWorkspaceAuth(page);
  const api = await installMockedProjectApi(page, SOURCE);
  let puts = 0;
  page.on('request', (request) => {
    if (request.method() === 'PUT' && request.url().endsWith('/spec')) puts++;
  });
  await openProjectStep(page, 'modeling');
  await expect(
    page.locator('.modeling-explorer__model-row').filter({ hasText: 'User' }),
  ).toBeVisible();
  await expect(
    page.locator('.modeling-explorer__model-row').filter({ hasText: 'Email' }),
  ).toBeVisible();
  await expect(page.getByText(/Unsupported schemas are preserved.*Email/)).toHaveCount(0);
  await page.waitForTimeout(800);
  expect(puts).toBe(0);
  expect(api.getSpecContent()).toBe(SOURCE);
});

function richSource(version: string): string {
  return (
    SOURCE.replace('openapi: 3.0.2', `openapi: ${version}`)
      .replace('    Email:\n', '    Email: # Keep reusable Email comment\n')
      .replace('      format: test\n', '      format: test\n      x-owner: Customers\n') +
    `    EmailAlias:
      $ref: '#/components/schemas/Email'
      description: Reusable alias
    Emails:
      type: array
      items: { $ref: '#/components/schemas/Email' }
      minItems: 1
    Counter:
      type: integer
      format: int32
      enum: [0, 1, 2]
    Price:
      type: number
      format: vendor-money
      minimum: 0
    Enabled:
      type: boolean
      format: vendor-flag
      enum: [true, false]
    Opaque:
      not: { type: string }
`
  );
}

for (const version of ['3.0.2', '3.0.3', '3.1.0']) {
  test(`primitive root custom format, unrelated edit, rename, drag, export and reload in ${version}`, async ({
    page,
  }) => {
    await seedWorkspaceAuth(page);
    const source = richSource(version);
    const api = await installMockedProjectApi(page, source);
    const schema = (name: string) =>
      page
        .locator('.modeling-explorer__model-row')
        .filter({ has: page.getByText(name, { exact: true }) });
    const select = async (name: string) => {
      await schema(name).locator('.modeling-explorer__model-name').click();
    };
    let puts = 0;
    page.on('request', (request) => {
      if (request.method() === 'PUT' && request.url().endsWith('/spec')) puts++;
    });
    await openProjectStep(page, 'modeling');
    await expect(schema('Email')).toBeVisible();
    await expect(schema('EmailAlias')).toBeVisible();
    await expect(page.getByText(/Unsupported schemas are preserved.*Opaque/)).toBeVisible();
    const expected = parse(source);
    await select('Email');
    await expect(page.locator('.project-modeling__model-type-label')).toHaveText('string');
    await page.getByRole('button', { name: 'Schema details', exact: true }).click();
    await expect(page.locator('#detail-format')).toHaveValue('test');
    if (version === '3.0.2')
      await page.screenshot({ path: '/tmp/modeling-primitive-schema-details.png' });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(800);
    expect(puts).toBe(0);
    expect(api.getSpecContent()).toBe(source);
    await page.getByRole('button', { name: 'Schema details', exact: true }).click();
    await page.locator('#detail-format').fill('Vendor:Email-v2');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    expected.components.schemas.Email.format = 'Vendor:Email-v2';
    await expect.poll(() => parse(api.getSpecContent())).toEqual(expected);
    expect(puts).toBe(1);
    await expect(page.locator('.project-modeling__model-type-label')).toHaveText('string');
    await select('User');
    const username = page.locator('input.field-row__name[title="username"]').locator('..');
    await username.getByRole('button', { name: 'Field details', exact: true }).click();
    await page.locator('#detail-description').fill('User login name');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    expected.components.schemas.User.properties.username.description = 'User login name';
    await expect.poll(() => parse(api.getSpecContent())).toEqual(expected);
    expect(puts).toBe(2);
    expect(api.getSpecContent()).toContain('# Keep reusable Email comment');
    await schema('Email').getByRole('button', { name: 'Rename model', exact: true }).click();
    const name = page.locator('.modeling-explorer__model-row input');
    await name.fill('ContactEmail');
    await name.press('Enter');
    expected.components.schemas.ContactEmail = expected.components.schemas.Email;
    delete expected.components.schemas.Email;
    expected.components.schemas.User.properties.email.$ref = '#/components/schemas/ContactEmail';
    expected.components.schemas.EmailAlias.$ref = '#/components/schemas/ContactEmail';
    expected.components.schemas.Emails.items.$ref = '#/components/schemas/ContactEmail';
    await expect.poll(() => parse(api.getSpecContent())).toEqual(expected);
    expect(puts).toBe(3);
    const handle = schema('ContactEmail').getByRole('button', { name: /^Reorder/ });
    const start = await handle.boundingBox();
    const target = await schema('User').boundingBox();
    if (!start || !target) throw new Error('Model drag bounds missing');
    await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
    await page.mouse.down();
    await page.mouse.move(start.x + start.width / 2, start.y + 12, { steps: 4 });
    await page.mouse.move(target.x + 8, target.y + target.height / 2, { steps: 12 });
    expect(puts).toBe(3);
    await page.mouse.up();
    await expect
      .poll(() => Object.keys(parse(api.getSpecContent()).components.schemas).slice(0, 2))
      .toEqual(['User', 'ContactEmail']);
    expect(parse(api.getSpecContent())).toEqual(expected);
    expect(puts).toBe(4);
    const downloaded = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    const file = await (await downloaded).path();
    if (!file) throw new Error('Download missing');
    expect(parse(readFileSync(file, 'utf8'))).toEqual(expected);
    await page.getByRole('button', { name: 'Code Editor', exact: true }).click();
    await expect(page.locator('.ace_editor')).toBeVisible();
    await page.reload();
    await select('ContactEmail');
    await page.getByRole('button', { name: 'Schema details', exact: true }).click();
    await expect(page.locator('#detail-format')).toHaveValue('Vendor:Email-v2');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.waitForTimeout(800);
    expect(puts).toBe(4);
    await select('Enabled');
    await page.getByRole('button', { name: 'Schema details', exact: true }).click();
    await expect(page.locator('#detail-format')).toHaveValue('vendor-flag');
    await page.keyboard.press('Escape');
    await select('EmailAlias');
    await expect(page.locator('.project-modeling__model-type-label')).toHaveText('model');
    expect(api.getSpecContent()).toContain('# Keep reusable Email comment');
    expect(parse(api.getSpecContent())).toEqual(expected);
  });
}
