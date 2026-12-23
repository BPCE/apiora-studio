import { expect, test } from '@playwright/test';

import { seedWorkspaceAuth } from './fixtures/auth';
import { installMockedProjectApi, openProjectStep } from './fixtures/project';

for (const project of [true, false]) {
  const name = project ? 'project' : 'standalone';
  test(`late Ace loading initializes only the active ${name} editor`, async ({ page }) => {
    await seedWorkspaceAuth(page);
    await installMockedProjectApi(page);
    let releaseScript: () => void = () => {};
    const script = new Promise<void>((resolve) => {
      releaseScript = resolve;
    });
    await page.route('**/ace/ace.js', async (route) => {
      await script;
      await route.continue();
    });
    const requested = page.waitForRequest('**/ace/ace.js');
    const mount = page.locator(project ? '.openapi-yaml-editor__ace' : '.oas-yaml-editor__ace');
    const code = page.getByRole('button', { name: 'Code Editor', exact: true });
    try {
      if (project) {
        await openProjectStep(page, 'modeling');
        await code.click();
      } else {
        await page.goto('/workspace/oas/check');
      }
      await requested;
      // Retain this particular DOM node so a replacement cannot satisfy the assertion.
      const obsolete = await mount.elementHandle();
      if (project) {
        await page.getByRole('button', { name: 'API Modeling', exact: true }).click();
        await expect(mount).toHaveCount(0);
        await code.click();
      } else {
        await page.getByRole('button', { name: 'OAS Tools' }).click();
        await page.getByRole('menuitem', { name: 'OAS Edit' }).click();
        await expect(page).toHaveURL(/\/workspace\/oas\/edit$/);
      }
      await expect(mount).toBeAttached();
      expect(await obsolete.evaluate((node) => node.isConnected)).toBe(false);
      releaseScript();
      await expect(mount.locator('.ace_text-input')).toBeAttached();
      expect(await obsolete.evaluate((node) => node.classList.contains('ace_editor'))).toBe(false);
      await obsolete.dispose();
    } finally {
      releaseScript();
    }
  });
}
