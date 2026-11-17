import { randomUUID } from 'node:crypto';

import { expect, test } from '@playwright/test';
import type { ProjectLintResponse, Ruleset } from '@apiora/contracts';

import { seedWorkspaceAuth } from './fixtures/auth';
import { E2E_PROJECT_ID, installMockedProjectApi, openProjectStep } from './fixtures/project';

const BUSINESS_RULESET_ID = randomUUID();
const BUSINESS_VERSION_ID = randomUUID();
const UNIVERSAL_RULESET_ID = randomUUID();
const PREVIOUS_PUBLICATION_ID = randomUUID();
const CURRENT_PUBLICATION_ID = randomUUID();

test('shows only current diagnostics while switching rulesets and reaching terminal states', async ({
  page,
}) => {
  await seedWorkspaceAuth(page);
  await installMockedProjectApi(page);
  const business: Ruleset = {
    id: BUSINESS_RULESET_ID,
    name: 'Business API',
    slug: 'bpce-business-api',
    description: '',
    source: 'builtin',
    isPlatformDefault: true,
    git: null,
    activeVersionId: BUSINESS_VERSION_ID,
    createdAt: '2026-11-12T00:00:00Z',
    updatedAt: '2026-11-12T00:00:00Z',
  };
  const universal: Ruleset = {
    ...business,
    id: UNIVERSAL_RULESET_ID,
    name: 'Universal',
    slug: 'bpce-universal',
    isPlatformDefault: false,
  };
  const previous: ProjectLintResponse = {
    status: 'succeeded',
    quality: 'complete',
    stale: false,
    lintedAt: '2026-11-12T00:00:00Z',
    hasErrors: true,
    summary: { error: 1, warn: 0, info: 0, hint: 0 },
    rulesetId: business.id,
    publicationId: PREVIOUS_PUBLICATION_ID,
    requestedJobId: null,
    requestedGeneration: '1',
    total: 1,
  };
  let result = previous;
  let message = 'Previous Business diagnostic';
  await page.route(`**/v1/projects/${E2E_PROJECT_ID}/lint/diagnostics*`, (route) =>
    route.fulfill({
      json: {
        publicationId: result.publicationId,
        items: [{ ordinal: 1, code: 'rule', severity: 'error', path: '#/info', message }],
        nextCursor: null,
      },
    }),
  );
  await page.route('**/v1/rulesets', (route) =>
    route.fulfill({ json: { items: [business, universal] } }),
  );
  await page.route(`**/v1/projects/${E2E_PROJECT_ID}/lint`, (route) =>
    route.fulfill({ json: result }),
  );
  await page.route(`**/v1/projects/${E2E_PROJECT_ID}`, async (route) => {
    if (route.request().method() === 'PATCH')
      result = { ...previous, status: 'queued', stale: true };
    await route.fallback();
  });
  await openProjectStep(page, 'info');
  const tab = page.getByRole('button', { name: /Linter/ });
  await tab.click();
  const panel = page.locator('app-project-linter-panel');
  await expect(panel.getByText('Previous Business diagnostic')).toBeVisible();
  await expect(tab).toContainText('(1)');

  await panel.getByRole('button', { name: 'Ruleset: Business API' }).click();
  await panel.getByRole('option', { name: 'Universal', exact: true }).click();
  await expect(panel.getByText(/Analysis queued · \d+ s/)).toBeVisible();
  await expect(panel.locator('apiora-problem-item')).toHaveCount(0);
  await expect(panel.locator('.project-linter-panel__filters')).toHaveCount(0);
  await expect(tab).not.toContainText('(1)');
  await expect(panel.getByRole('button', { name: 'Ruleset: Universal' })).toBeEnabled();
  const spinner = panel.locator('.project-linter-panel__pending');
  await expect(spinner).toBeVisible();
  const panelBox = await panel.boundingBox();
  const spinnerBox = await spinner.boundingBox();
  expect(panelBox).not.toBeNull();
  expect(spinnerBox).not.toBeNull();
  if (panelBox && spinnerBox)
    expect(
      Math.abs(spinnerBox.x + spinnerBox.width / 2 - (panelBox.x + panelBox.width / 2)),
    ).toBeLessThan(2);

  result = { ...result, status: 'running' };
  await expect(panel.getByText(/Analysis in progress · \d+ s/)).toBeVisible();
  await expect(panel.locator('apiora-problem-item')).toHaveCount(0);
  message = 'Current Universal diagnostic';
  result = {
    ...previous,
    rulesetId: universal.id,
    publicationId: CURRENT_PUBLICATION_ID,
  };
  await expect(panel.getByText('Current Universal diagnostic')).toBeVisible();
  await expect(panel.getByText('Previous Business diagnostic')).toHaveCount(0);
  await expect(spinner).toHaveCount(0);
  await expect(tab).toContainText('(1)');

  for (const status of ['failed', 'degraded'] as const) {
    const target = status === 'failed' ? business : universal;
    await panel.getByRole('button', { name: /^Ruleset:/ }).click();
    await panel.getByRole('option', { name: target.name, exact: true }).click();
    await expect(spinner).toBeVisible();
    result = { ...previous, status, quality: status, stale: true };
    await expect(spinner).toHaveCount(0);
    await expect(panel.locator('apiora-problem-item')).toHaveCount(0);
    await expect(panel.locator('.project-linter-panel__filters')).toHaveCount(0);
    await expect(tab).not.toContainText('(1)');
    await expect(
      panel.getByText(
        status === 'failed'
          ? 'Analysis failed. Please try again.'
          : 'Analysis is partial. No complete result is available for this run.',
      ),
    ).toBeVisible();
  }
});
