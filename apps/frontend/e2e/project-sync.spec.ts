import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

import { seedWorkspaceAuth } from './fixtures/auth';
import {
  E2E_PROJECT_ID,
  installMockedProjectApi,
  MINIMAL_SPEC_YAML,
  openProjectStep,
  PETSTORE_YAML,
} from './fixtures/project';
import { selectors } from './fixtures/selectors';

async function waitForInfoLoaded(page: Page): Promise<void> {
  await expect(page.locator(selectors.infoTitle)).toBeVisible({ timeout: 30_000 });
}

async function openCodeEditor(page: Page): Promise<void> {
  await page.locator(selectors.codeTab).click();
  await expect(page.locator(selectors.aceEditor)).toBeVisible({ timeout: 20_000 });
}

async function setAceYaml(page: Page, yaml: string): Promise<void> {
  await openCodeEditor(page);
  await page.waitForFunction(() => !!(window as unknown as { ace?: unknown }).ace);

  await page.evaluate((text) => {
    const mount = document.querySelector('.ace_editor');
    if (!mount) {
      throw new Error('Ace editor mount not found');
    }
    const aceGlobal = (
      window as unknown as {
        ace: { edit: (node: Element) => { setValue: (v: string, cursor: number) => void } };
      }
    ).ace;
    const editor = aceGlobal.edit(mount);
    editor.setValue(text, -1);
  }, yaml);

  await page.waitForTimeout(800);
}

async function readAceYaml(page: Page): Promise<string> {
  return page.evaluate(() => {
    const mount = document.querySelector('.ace_editor');
    if (!mount) {
      return '';
    }
    const aceGlobal = (
      window as unknown as { ace: { edit: (node: Element) => { getValue: () => string } } }
    ).ace;
    return aceGlobal.edit(mount).getValue();
  });
}

test.describe('OpenAPI contract sync', () => {
  test.beforeEach(async ({ page }) => {
    await seedWorkspaceAuth(page);
  });

  for (const retainDiagnostics of [false, true]) {
    test(`terminal lint failure stops pending UI (historic diagnostics: ${retainDiagnostics})`, async ({
      page,
    }, testInfo) => {
      await installMockedProjectApi(page);
      let failed = false;
      await page.route(`**/v1/projects/${E2E_PROJECT_ID}/lint`, async (route) => {
        await route.fulfill({
          json: {
            status: failed ? 'failed' : 'running',
            quality: failed ? 'failed' : null,
            lintedAt: retainDiagnostics ? '2026-11-01T00:00:00.000Z' : null,
            hasErrors: retainDiagnostics,
            summary: { error: retainDiagnostics ? 1 : 0, warn: 0, info: 0, hint: 0 },
            diagnostics: retainDiagnostics
              ? [
                  {
                    code: 'previous-complete',
                    severity: 'error',
                    path: '#/info',
                    message: 'Previous complete diagnostic',
                  },
                ]
              : [],
            rulesetId: null,
            stale: true,
          },
        });
      });
      await openProjectStep(page, 'info');
      await waitForInfoLoaded(page);
      await page.getByRole('button', { name: /Linter/ }).click();
      await expect(page.locator('app-project-linter-panel')).toContainText(/running|in progress/i);
      failed = true;
      await expect(page.locator('app-project-linter-panel')).toContainText(
        'The latest analysis failed. Previous complete diagnostics are retained.',
      );
      await expect(page.locator('app-project-linter-panel [aria-busy="true"]')).toHaveCount(0);
      if (retainDiagnostics)
        await expect(page.locator('app-project-linter-panel')).toContainText(
          'Previous complete diagnostic',
        );
      await page.screenshot({ path: testInfo.outputPath('lint-failed.png'), fullPage: true });
    });
  }

  test('A. new project: tab switch keeps empty paths (no Petstore)', async ({ page }) => {
    await installMockedProjectApi(page, MINIMAL_SPEC_YAML);
    await openProjectStep(page, 'info');
    await waitForInfoLoaded(page);

    await expect(page.locator(selectors.infoTitle)).toHaveValue('rere');
    await expect(page.locator(selectors.swaggerRoot)).toContainText(/no operations/i);

    await page.locator(selectors.stepNavNeeds).click();
    await expect(page).toHaveURL(new RegExp(`/projects/${E2E_PROJECT_ID}/needs`));
    await expect(page.locator(selectors.needsWhos)).toBeVisible({ timeout: 20_000 });
    await expect(page.locator(selectors.swaggerRoot)).not.toContainText(
      /petstore|updatePet|findPetsByStatus/i,
    );

    await page.locator(selectors.stepNavInfo).click();
    await waitForInfoLoaded(page);
    await openCodeEditor(page);
    const yaml = await readAceYaml(page);
    expect(yaml).toContain('openapi:');
    expect(yaml).toContain('title: rere');
    expect(yaml).not.toContain('/pet');
    expect(yaml.toLowerCase()).not.toContain('petstore');
  });

  test('B. paste Petstore then rename title keeps paths', async ({ page }) => {
    await installMockedProjectApi(page, MINIMAL_SPEC_YAML);
    await openProjectStep(page, 'info');
    await waitForInfoLoaded(page);

    await setAceYaml(page, PETSTORE_YAML);
    await expect(page.locator(selectors.swaggerRoot)).toContainText(/pet/i, { timeout: 15_000 });

    await page.locator(selectors.formTab).click();
    await expect(page.locator(selectors.infoTitle)).toHaveValue('OpenAPI Petstore', {
      timeout: 15_000,
    });
    await page.locator(selectors.infoTitle).fill('Renamed Petstore');
    await page.waitForTimeout(900);

    await openCodeEditor(page);
    const yaml = await readAceYaml(page);
    expect(yaml).toMatch(/title:\s*Renamed Petstore|title:\s*["']Renamed Petstore["']/);
    expect(yaml).toContain('operationId: updatePet');
    expect(yaml).toContain('/pet');
    expect(yaml).toContain('components:');
  });

  test('B. every journey tab keeps locked Petstore YAML byte-stable', async ({ page }) => {
    await installMockedProjectApi(page, MINIMAL_SPEC_YAML);
    await openProjectStep(page, 'info');
    await waitForInfoLoaded(page);
    await setAceYaml(page, PETSTORE_YAML);
    await page.locator(selectors.formTab).click();
    await expect(page.locator(selectors.infoTitle)).toHaveValue(/Petstore/i, { timeout: 15_000 });

    await openCodeEditor(page);
    const baseline = await readAceYaml(page);
    expect(baseline).toContain('Add a new pet to the store');
    expect(baseline).toContain('modify pets in your account');
    expect(baseline).toContain('operationId: addPet');
    expect(baseline).toMatch(/tags:\s*\n\s*- name: pet|tags:\s*\n\s*- pet/);

    const steps: Array<{
      name: string;
      nav: string;
      url: RegExp;
      ready: string;
    }> = [
      {
        name: 'Needs',
        nav: selectors.stepNavNeeds,
        url: new RegExp(`/projects/${E2E_PROJECT_ID}/needs`),
        ready: selectors.needsWhos,
      },
      {
        name: 'Paths',
        nav: selectors.stepNavPaths,
        url: new RegExp(`/projects/${E2E_PROJECT_ID}/paths`),
        ready: selectors.pathsForm,
      },
      {
        name: 'Modeling',
        nav: selectors.stepNavModeling,
        url: new RegExp(`/projects/${E2E_PROJECT_ID}/modeling`),
        ready: selectors.modelingRoot,
      },
      {
        name: 'Security',
        nav: selectors.stepNavSecurity,
        url: new RegExp(`/projects/${E2E_PROJECT_ID}/security`),
        ready: selectors.securityRoot,
      },
      {
        name: 'Endpoints',
        nav: selectors.stepNavEndpoints,
        url: new RegExp(`/projects/${E2E_PROJECT_ID}/endpoints`),
        ready: selectors.endpointsRoot,
      },
      {
        name: 'Info',
        nav: selectors.stepNavInfo,
        url: new RegExp(`/projects/${E2E_PROJECT_ID}/info`),
        ready: selectors.infoTitle,
      },
    ];

    for (const step of steps) {
      await page.locator(step.nav).click();
      await expect(page).toHaveURL(step.url);
      await expect(page.locator(step.ready).first()).toBeVisible({ timeout: 20_000 });
      await page.waitForTimeout(1100);

      await openCodeEditor(page);
      const after = await readAceYaml(page);
      expect(after, `${step.name} rewrote locked Petstore YAML`).toBe(baseline);
      expect(after).toContain('Add a new pet to the store');
      expect(after).toContain('modify pets in your account');
      expect(after).not.toContain('summary: POST /pet');
      expect(after).not.toMatch(/tags:\s*\n\s*- API\b/);
      expect(after).not.toContain('x-apiora');
    }
  });

  test('B. clear description removes it from YAML and Swagger', async ({ page }) => {
    await installMockedProjectApi(page, PETSTORE_YAML);
    await openProjectStep(page, 'info');
    await waitForInfoLoaded(page);

    await expect(page.locator(selectors.infoDescription)).not.toHaveValue('');
    await page.locator(selectors.infoDescription).fill('');
    await page.waitForTimeout(800);

    await openCodeEditor(page);
    const yaml = await readAceYaml(page);
    expect(yaml).not.toMatch(/description:\s*This is a sample server Petstore/);
    await expect(page.locator(selectors.swaggerRoot)).not.toContainText(
      'This is a sample server Petstore server',
    );
  });

  test('C. clear Code Editor stays empty after Needs navigation', async ({ page }) => {
    await installMockedProjectApi(page, PETSTORE_YAML);
    await openProjectStep(page, 'info');
    await waitForInfoLoaded(page);

    await setAceYaml(page, '');
    await expect(page.locator(selectors.swaggerRoot)).toContainText(/no operations/i);

    await page.locator(selectors.stepNavNeeds).click();
    await expect(page.locator(selectors.needsWhos)).toBeVisible({ timeout: 20_000 });
    await expect(page.locator(selectors.swaggerRoot)).toContainText(/no operations/i);
    await expect(page.locator(selectors.swaggerRoot)).not.toContainText(/petstore|updatePet/i);

    await page.locator(selectors.stepNavInfo).click();
    await waitForInfoLoaded(page);
    await openCodeEditor(page);
    const yaml = await readAceYaml(page);
    expect(yaml).not.toContain('/pet');
    expect(yaml.toLowerCase()).not.toContain('petstore');
  });

  test('E. Needs edit does not expose x-apiora in Code Editor', async ({ page }) => {
    await installMockedProjectApi(page, MINIMAL_SPEC_YAML);
    await openProjectStep(page, 'needs');
    await expect(page.locator(selectors.needsWhos)).toBeVisible({ timeout: 20_000 });

    await page.locator(selectors.needsWhos).fill('Retail banking customers');
    await page.waitForTimeout(800);

    await openCodeEditor(page);
    const yaml = await readAceYaml(page);
    expect(yaml).not.toContain('x-apiora');
    expect(yaml).toContain('openapi:');
  });

  test('F. Export download has no x-apiora-*', async ({ page }) => {
    const richPersisted = `${MINIMAL_SPEC_YAML.trimEnd()}
x-apiora-needs:
  apioraNeedsVersion: 1
  whos: hidden-studio
  whosUsers: true
  whosApplications: false
  whats: []
`;
    await installMockedProjectApi(page, richPersisted);
    await openProjectStep(page, 'info');
    await waitForInfoLoaded(page);

    const downloadPromise = page.waitForEvent('download');
    await page.locator(selectors.exportButton).click();
    const download = await downloadPromise;
    const path = await download.path();
    expect(path).toBeTruthy();
    const content = readFileSync(path!, 'utf8');
    expect(content).not.toContain('x-apiora');
    expect(content).toContain('openapi:');
    expect(content).toContain('title: rere');
  });

  test('B. paste Petstore then reload hydrates from the PUT, not the old disk spec', async ({
    page,
  }) => {
    const api = await installMockedProjectApi(page, MINIMAL_SPEC_YAML);
    await openProjectStep(page, 'info');
    await waitForInfoLoaded(page);

    await setAceYaml(page, PETSTORE_YAML);
    await expect.poll(() => api.getSpecContent(), { timeout: 15_000 }).toContain('/pet');
    expect(api.getSpecContent()).toContain('externalDocs');

    await page.reload();
    await page.waitForSelector('app-workspace-shell', { timeout: 30_000 });
    await waitForInfoLoaded(page);

    await expect(page.locator(selectors.swaggerRoot)).toContainText(/pet/i, { timeout: 15_000 });
    await openCodeEditor(page);
    const yaml = await readAceYaml(page);
    expect(yaml).toContain('/pet');
    expect(yaml).toContain('operationId: addPet');
    expect(yaml.toLowerCase()).toContain('petstore');
    expect(api.getSpecContent()).toContain('/pet');
  });

  test('G. invalid Code Editor YAML keeps the last valid Swagger preview', async ({ page }) => {
    await installMockedProjectApi(page, PETSTORE_YAML);
    await openProjectStep(page, 'info');
    await waitForInfoLoaded(page);

    await setAceYaml(page, PETSTORE_YAML);
    await expect(page.locator(selectors.swaggerRoot)).toContainText(/pet/i, { timeout: 15_000 });

    await setAceYaml(page, ':::: not yaml: [[[');
    await expect(page.locator(selectors.swaggerRoot)).toContainText(/pet/i);
    await expect(page.locator(selectors.swaggerRoot)).not.toContainText(/no operations/i);
  });
});
