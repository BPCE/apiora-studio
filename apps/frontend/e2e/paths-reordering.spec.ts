import { readFileSync } from 'node:fs';

import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { parse } from 'yaml';

import { countOpenApiContentLines, isOpenApiStudioContentTooLarge } from '@apiora/contracts';
import { readRejectedDraft, setAceYaml } from './fixtures/code-editor';
import { seedWorkspaceAuth } from './fixtures/auth';
import { installViewProbe, type BrowserProbe } from './fixtures/modeling-view-probe';
import { installMockedProjectApi, openProjectStep } from './fixtures/project';

function sourceFor(version: string): string {
  return `${version === '2.0' ? 'swagger: "2.0"' : `openapi: ${version}`}
info: { title: Paths ordering, version: 1.0.0 }
x-shared: &shared { description: Success }
paths:
  /customers:
    parameters: [{ name: locale, in: query, ${version === '2.0' ? 'type: string' : 'schema: { type: string }'} }]
    post: # Customer creation comment
      summary: Create customer
      operationId: createCustomer
      tags: [Customers]
      security: [{ oauth: [write] }]
      responses: { '200': *shared }
      x-operation: { untouched: true }
    x-path: { untouched: true }
    get:
      summary: List customers
      operationId: listCustomers
      responses: { '200': *shared }
  /payments:
    put:
      summary: Update payment
      operationId: updatePayment
      responses: { '200': *shared }
    delete:
      summary: Delete payment
      responses: { '204': { description: Deleted } }
  /accounts:
    get:
      summary: List accounts
      responses: { '200': *shared }
${version === '2.0' ? 'definitions:' : 'components:\n  schemas:'}
${version === '2.0' ? '  ' : '    '}Empty: { type: object, properties: {}, description: Keep empty object }
`;
}
function publicDocument(content: string) {
  return Object.fromEntries(
    Object.entries(parse(content)).filter(([key]) => !key.startsWith('x-apiora-')),
  );
}
async function drag(page: Page, handle: Locator, target: Locator, cancel = false) {
  const start = await handle.boundingBox();
  const end = await target.boundingBox();
  if (!start || !end) throw new Error('Rows missing');
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(start.x + start.width / 2, start.y + 12, { steps: 4 });
  await page.mouse.move(end.x + 8, end.y + end.height / 2, { steps: 12 });
  await page.waitForTimeout(150);
  if (cancel) await page.keyboard.press('Escape');
}
for (const version of ['2.0', '3.0.3', '3.1.0']) {
  test(`native Paths groups, methods, cancellation, input editing and cross-page order in ${version}`, async ({
    page,
  }) => {
    await seedWorkspaceAuth(page);
    const source = sourceFor(version);
    const api = await installMockedProjectApi(page, source);
    let saves = 0;
    page.on('request', (request) => {
      if (request.method() === 'PUT' && request.url().endsWith('/spec')) saves++;
    });
    await openProjectStep(page, 'paths');
    const rows = page.locator('tbody tr');
    const handle = (index: number) => rows.nth(index).getByRole('button', { name: /^Reorder/ });
    await expect(rows).toHaveCount(5);
    await expect(rows.nth(0).locator('select')).toHaveValue('POST');
    await installViewProbe(page, 'app-project-paths-page');
    const probe = () => page.evaluate(() => (window as unknown as BrowserProbe).modelingUiProbe);
    const zero = { parses: 0, writes: 0, renders: 0, builds: 0, commits: 0 };
    await drag(page, handle(4), rows.first(), true);
    expect(await probe()).toEqual(zero);
    expect(saves).toBe(0);
    await page.mouse.up();
    await page.waitForTimeout(800);
    expect(await probe()).toEqual(zero);
    expect(saves).toBe(0);
    await handle(0).press('Alt+ArrowUp');
    await page.waitForTimeout(700);
    expect(saves).toBe(0);
    // A real drop moves both operations in the target Path Item as a group.
    await drag(page, handle(2), rows.first());
    expect(await probe()).toEqual(zero);
    expect(saves).toBe(0);
    await page.mouse.up();
    await expect(rows.first().locator('[formControlName="path"]')).toHaveValue('/payments');
    await expect(rows.nth(1).locator('[formControlName="path"]')).toHaveValue('/payments');
    await expect.poll(() => saves).toBe(1);
    expect(Object.keys(parse(api.getSpecContent()).paths)).toEqual([
      '/payments',
      '/customers',
      '/accounts',
    ]);
    expect(publicDocument(api.getSpecContent())).toEqual(publicDocument(source));
    expect(api.getSpecContent()).toContain('# Customer creation comment');
    // Same-path keyboard move changes only the native method ordering.
    await handle(1).press('Alt+ArrowUp');
    await expect(rows.first().locator('select')).toHaveValue('DELETE');
    await expect.poll(() => saves).toBe(2);
    expect(Object.keys(parse(api.getSpecContent()).paths['/payments'])).toEqual(['delete', 'put']);
    expect(publicDocument(api.getSpecContent())).toEqual(publicDocument(source));
    // A rapid inverse restores the acknowledged YAML without another PUT.
    await handle(0).press('Alt+ArrowDown');
    await expect(rows.first().locator('select')).toHaveValue('PUT');
    await handle(1).press('Alt+ArrowUp');
    await expect(rows.first().locator('select')).toHaveValue('DELETE');
    await page.waitForTimeout(900);
    expect(saves).toBe(2);
    // Inputs remain usable and attached to the moved native operation.
    await rows.first().locator('[formControlName="action"]').fill('Remove payment');
    await expect.poll(() => saves).toBe(3);
    await expect
      .poll(() => parse(api.getSpecContent()).paths['/payments'].delete.summary)
      .toBe('Remove payment');
    const saved = parse(api.getSpecContent());
    expect(saved.paths['/payments'].delete.summary).toBe('Remove payment');
    expect(saved.paths['/customers']).toEqual(parse(source).paths['/customers']);
    await page.getByRole('button', { name: 'Code Editor', exact: true }).click();
    await expect(page.locator('.ace_editor')).toBeVisible();
    const downloadEvent = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    const download = await downloadEvent;
    const path = await download.path();
    if (!path) throw new Error('Export missing');
    expect(Object.keys(parse(readFileSync(path, 'utf8')).paths)).toEqual([
      '/payments',
      '/customers',
      '/accounts',
    ]);
    await page.reload();
    await expect(rows.first().locator('select')).toHaveValue('DELETE');
    await page.getByRole('link', { name: 'Modeling', exact: true }).click();
    await page.getByRole('button', { name: 'Responses', exact: true }).click();
    const routes = page.locator('.modeling-route-list__row');
    await expect(routes.first()).toContainText('/payments');
    await expect(routes.first()).toContainText('DELETE');
  });
}

test('ten rapid keyboard moves coalesce into one native save', async ({ page }) => {
  await seedWorkspaceAuth(page);
  const api = await installMockedProjectApi(page, sourceFor('3.1.0'));
  let saves = 0;
  page.on('request', (request) => {
    if (request.method() === 'PUT' && request.url().endsWith('/spec')) saves++;
  });
  await openProjectStep(page, 'paths');
  const rows = page.locator('tbody tr');
  for (let index = 0; index < 9; index++) {
    await rows
      .nth(index % 2 ? 0 : 1)
      .getByRole('button', { name: /^Reorder/ })
      .press(index % 2 ? 'Alt+ArrowDown' : 'Alt+ArrowUp');
    await expect(rows.first().locator('select')).toHaveValue(index % 2 ? 'POST' : 'GET');
  }
  await rows
    .nth(4)
    .getByRole('button', { name: /^Reorder/ })
    .press('Alt+ArrowUp');
  await expect.poll(() => saves).toBe(1);
  await page.waitForTimeout(700);
  expect(saves).toBe(1);
  expect(Object.keys(parse(api.getSpecContent()).paths)).toEqual([
    '/customers',
    '/accounts',
    '/payments',
  ]);
});

test('large contracts retain opaque content and reuse the revision-bound AST', async ({ page }) => {
  await seedWorkspaceAuth(page);
  const measurements: {
    lines: number;
    units: number;
    elapsedMs: number;
    saves: number;
    parses: number;
  }[] = [];
  // The 34-line header and private Studio metadata also count toward admission.
  for (const lines of [1000, 10000, 19_866, 50000]) {
    const legacy = lines === 50_000;
    const suffix = lines === 19_866 ? '-0123456789' : '';
    const source = `${sourceFor('3.1.0')}x-benchmark-data:\n${Array.from({ length: lines }, (_, index) => `  - row-${index}${suffix}`).join('\n')}\n`;
    expect(isOpenApiStudioContentTooLarge(source)).toBe(legacy);
    if (legacy) expect(countOpenApiContentLines(source)).toBe(50_034);
    if (lines === 19_866) {
      expect(countOpenApiContentLines(source)).toBe(19_900);
      expect(source.length).toBeGreaterThan(486_000);
    }
    const api = await installMockedProjectApi(page, source);
    let saves = 0;
    const countSave = (request: { method: () => string; url: () => string }) => {
      if (request.method() === 'PUT' && request.url().endsWith('/spec')) saves++;
    };
    page.on('request', countSave);
    await openProjectStep(page, 'paths');
    const rows = page.locator('tbody tr');
    await expect(rows).toHaveCount(5);
    await installViewProbe(page, 'app-project-paths-page');
    const started = Date.now();
    await rows
      .nth(4)
      .getByRole('button', { name: /^Reorder/ })
      .press('Alt+ArrowUp');
    await expect(rows.nth(2).locator('[formControlName="path"]')).toHaveValue('/accounts');
    const elapsedMs = Date.now() - started;
    if (legacy) await expect(page.getByText(/too large for Apiora/).first()).toBeVisible();
    else {
      await expect.poll(() => api.getSpecRevision()).toBe(2);
      expect(saves).toBe(1);
      expect(Object.keys(parse(api.getSpecContent()).paths)[1]).toBe('/accounts');
    }
    expect(publicDocument(api.getSpecContent())).toEqual(publicDocument(source));
    const parsesBefore = await page.evaluate(
      () => (window as unknown as BrowserProbe).modelingUiProbe.parses,
    );
    await rows
      .nth(2)
      .getByRole('button', { name: /^Reorder/ })
      .press('Alt+ArrowUp');
    await expect(rows.first().locator('[formControlName="path"]')).toHaveValue('/accounts');
    if (!legacy) {
      await expect.poll(() => api.getSpecRevision()).toBe(3);
      expect(saves).toBe(2);
      expect(Object.keys(parse(api.getSpecContent()).paths)[0]).toBe('/accounts');
      expect(publicDocument(api.getSpecContent())).toEqual(publicDocument(source));
    }
    const parses = await page.evaluate(
      () => (window as unknown as BrowserProbe).modelingUiProbe.parses,
    );
    expect(parses).toBe(parsesBefore);
    measurements.push({
      lines: countOpenApiContentLines(source),
      units: source.length,
      elapsedMs,
      saves,
      parses,
    });
    if (legacy) {
      const draft = await readRejectedDraft(page, api, source);
      expect(saves).toBe(0);
      expect(publicDocument(draft)).toEqual(publicDocument(source));
      expect(Object.keys(parse(draft).paths)[0]).toBe('/accounts');
      // A reorder can add a separator. Trim only the tail of the opaque row sequence.
      const reduced = draft.split('\n').slice(0, 19_800).join('\n') + '\n';
      expect(countOpenApiContentLines(reduced)).toBe(19_800);
      await setAceYaml(page, reduced);
      await expect.poll(() => api.getSpecRevision()).toBe(2);
      expect(saves).toBe(1);
      expect(publicDocument(api.getSpecContent())).toEqual(publicDocument(reduced));
      expect(Object.keys(parse(api.getSpecContent()).paths)[0]).toBe('/accounts');
    }
    expect(api.getSpecRevision()).toBe(legacy ? 2 : 3);
    expect(isOpenApiStudioContentTooLarge(api.getSpecContent())).toBe(false);
    page.off('request', countSave);
    await page.unrouteAll({ behavior: 'wait' });
    await page.goto('about:blank');
  }
  console.log('PATHS_ORDER_BENCHMARK', JSON.stringify(measurements));
});
