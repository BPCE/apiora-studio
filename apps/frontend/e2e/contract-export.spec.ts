import { readFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';

import { seedWorkspaceAuth } from './fixtures/auth';
import { installMockedProjectApi, MINIMAL_SPEC_YAML, openProjectStep } from './fixtures/project';
import { selectors } from './fixtures/selectors';

const PROJECT_STEPS = ['info', 'needs', 'paths', 'modeling', 'security', 'endpoints'] as const;

for (const step of PROJECT_STEPS) {
  test(`exports a named contract from ${step} without JavaScript errors`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await seedWorkspaceAuth(page);
    await installMockedProjectApi(page, MINIMAL_SPEC_YAML);
    await openProjectStep(page, step);

    const exportButton = page.locator(selectors.exportButton);
    await expect(exportButton).toBeEnabled();
    const downloadPromise = page.waitForEvent('download');
    await exportButton.click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toBe('rere-v1-oas3.yaml');
    expect(await download.failure()).toBeNull();
    const path = await download.path();
    if (!path) throw new Error('Downloaded contract has no local path');
    const content = readFileSync(path, 'utf8');
    expect(content).toContain('title: rere');
    expect(content).toContain('version: 1.0.0');
    expect(content).toContain('openapi: 3.0.3');
    expect(errors).toEqual([]);
  });
}

for (const identity of ['openapi: 3.0.3', 'swagger: "2.0"']) {
  test(`exports the original OAS editor content for ${identity}`, async ({ page }) => {
    const content = `${identity}\ninfo:\n  title: swiftGpiTracker\n  version: 1.2.0\npaths: {}\n`;
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await seedWorkspaceAuth(page);
    await installMockedProjectApi(page, MINIMAL_SPEC_YAML);
    await page.route('**/v1/health/version', (route) =>
      route.fulfill({ json: { version: 'dev' } }),
    );
    await page.route('**/v1/guidelines', (route) => route.fulfill({ json: { items: [] } }));
    await page.addInitScript((yaml) => {
      localStorage.setItem('Apiora-oas-edit-draft-v1', yaml);
    }, content);
    await page.goto('/workspace/oas/edit');

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    const download = await downloadPromise;
    const oasMajor = identity.startsWith('swagger') ? '2' : '3';
    expect(download.suggestedFilename()).toBe(`swift-gpi-tracker-v1-oas${oasMajor}.yaml`);
    expect(await download.failure()).toBeNull();
    const path = await download.path();
    if (!path) throw new Error('Downloaded contract has no local path');
    expect(readFileSync(path, 'utf8')).toBe(content);
    expect(errors).toEqual([]);
  });
}

test('exports an oversized clipboard draft and resumes preview after a smaller paste', async ({
  page,
}) => {
  await seedWorkspaceAuth(page);
  await installMockedProjectApi(page);
  await page.route('**/v1/guidelines', (route) => route.fulfill({ json: { items: [] } }));
  await page.goto('/workspace/oas/edit');
  const input = page.locator('.ace_text-input');
  const paste = async (text: string) => {
    await input.focus();
    await input.press('ControlOrMeta+a');
    await input.evaluate((element, source) => {
      const clipboardData = new DataTransfer();
      clipboardData.setData('text/plain', source);
      element.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
      );
    }, text);
  };
  const draft = MINIMAL_SPEC_YAML + '# 🚀\n'.repeat(20_000);
  await paste(draft);
  const warning = page.getByText(/too large for Apiora/);
  await expect(warning).toBeVisible();
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  expect(readFileSync(await (await pending).path(), 'utf8')).toBe(draft);
  await paste(MINIMAL_SPEC_YAML);
  await expect(warning).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('Apiora-oas-edit-draft-v1')))
    .toBe(MINIMAL_SPEC_YAML);
});
