import { randomUUID } from 'node:crypto';

import type { ProjectLintResponse } from '@apiora/contracts';
import type { Page, Route } from '@playwright/test';
import { expect, test } from '@playwright/test';

import { seedWorkspaceAuth } from './fixtures/auth';
import { E2E_PUBLICATION_ID, installMockedProjectApi, openProjectStep } from './fixtures/project';

const JOB_ID = randomUUID();
const SOURCE = `openapi: 3.0.3
info: { title: Tab indicator, version: 1.0.0 }
paths:
  /customers:
    get:
      summary: List customers
      responses: { '200': { description: Success } }
components:
  schemas:
    Customer:
      type: object
      properties:
        id: { type: string }
`;
function summary(
  status: ProjectLintResponse['status'],
  generation = '1',
  total = 0,
): ProjectLintResponse {
  return {
    status,
    requestedGeneration: generation,
    requestedJobId: JOB_ID,
    publicationId: E2E_PUBLICATION_ID,
    lintedAt: '2026-12-09T12:00:00.000Z',
    stale: status !== 'succeeded',
    quality: status === 'failed' ? 'failed' : 'complete',
    total,
    hasErrors: false,
    summary: { error: 0, warn: total, info: 0, hint: 0 },
    rulesetId: null,
  };
}
async function editCode(page: Page, description: string) {
  await page.getByRole('button', { name: 'Code Editor', exact: true }).click();
  await expect(page.locator('.ace_editor')).toBeVisible();
  await page.locator('.ace_editor').click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.insertText(
    SOURCE.replace('version: 1.0.0 }', `version: 1.0.0, description: ${description} }`),
  );
}
for (const step of ['info', 'needs', 'paths', 'modeling', 'security', 'endpoints'] as const) {
  test(`shared Linter indicator follows actual states across tabs and themes on ${step}`, async ({
    page,
  }) => {
    await seedWorkspaceAuth(page);
    await installMockedProjectApi(page, SOURCE);
    let state = summary('queued', '1', 99);
    let reads = 0;
    await page.route('**/v1/projects/*/lint', async (route) => {
      reads++;
      await route.fulfill({ json: state });
    });
    await openProjectStep(page, step);
    const tabs = page.locator('app-project-preview-tabs');
    const linter = tabs.getByRole('button', { name: 'Linter', exact: true });
    await expect(tabs.getByRole('status', { name: /queued/ })).toBeVisible();
    if (step === 'paths') await page.screenshot({ path: '/tmp/lint-tab-light.png' });
    await expect(linter).not.toContainText('99');
    await expect(tabs.getByRole('button', { name: 'Swagger UI', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    state = summary('running');
    await expect(tabs.getByRole('status', { name: /progress/ })).toBeVisible();
    await tabs.getByRole('button', { name: 'Guidelines', exact: true }).click();
    await expect(tabs.getByRole('status')).toBeVisible();
    await page.getByRole('button', { name: 'Toggle light or dark theme' }).click();
    await expect(tabs.getByRole('status')).toBeVisible();
    await linter.click();
    await expect(tabs.getByRole('status')).toBeVisible();
    if (step === 'paths') await page.screenshot({ path: '/tmp/lint-tab-dark.png' });
    await tabs.getByRole('button', { name: 'Swagger UI', exact: true }).click();
    // The existing page-level tracker must continue after the Linter panel unmounts.
    state = summary('succeeded', '1', 7);
    await expect(linter).toContainText('(7)');
    await expect(tabs.getByRole('status')).toHaveCount(0);
    await page.waitForTimeout(100);
    const settledReads = reads;
    await linter.click();
    await tabs.getByRole('button', { name: 'Guidelines', exact: true }).click();
    await tabs.getByRole('button', { name: 'Swagger UI', exact: true }).click();
    expect(reads).toBe(settledReads);
    state = summary('failed', '2', 99);
    await editCode(page, 'Updated contract');
    await expect(tabs.getByRole('img', { name: /Analysis failed/ })).toBeVisible();
    await expect(tabs.getByRole('status')).toHaveCount(0);
    await expect(linter).not.toContainText('7');
    await expect(linter).not.toContainText('99');
    await page.getByRole('button', { name: 'Toggle light or dark theme' }).click();
    await expect(tabs.getByRole('img', { name: /Analysis failed/ })).toBeVisible();
  });
}

test('an obsolete HTTP response cannot stop the indicator for a newer analysis', async ({
  page,
}) => {
  await seedWorkspaceAuth(page);
  await installMockedProjectApi(page, SOURCE);
  let oldRequest: Route | undefined;
  let generation = '1';
  let status: ProjectLintResponse['status'] = 'queued';
  let reads = 0;
  await page.route('**/v1/projects/*/lint', async (route) => {
    reads++;
    if (reads === 2) {
      oldRequest = route;
      return;
    }
    await route.fulfill({ json: summary(status, generation, status === 'succeeded' ? 3 : 99) });
  });
  await openProjectStep(page, 'paths');
  const tabs = page.locator('app-project-preview-tabs');
  await expect(tabs.getByRole('status')).toBeVisible();
  await expect.poll(() => !!oldRequest).toBe(true);
  generation = '2';
  status = 'running';
  await editCode(page, 'New revision');
  await expect(tabs.getByRole('status', { name: /progress/ })).toBeVisible();
  if (!oldRequest) throw new Error('Old request missing');
  await oldRequest.fulfill({ json: summary('succeeded', '1', 99) });
  await page.waitForTimeout(250);
  await expect(tabs.getByRole('status')).toBeVisible();
  await expect(tabs).not.toContainText('99');
  status = 'succeeded';
  await expect(tabs.getByRole('button', { name: 'Linter', exact: true })).toContainText('(3)');
  await expect(tabs.getByRole('status')).toHaveCount(0);
});
