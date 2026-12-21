import { randomUUID } from 'node:crypto';
import type { ProjectLintResponse } from '@apiora/contracts';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

import { openCodeEditor, readAceYaml, setAceYaml } from './fixtures/code-editor';
import { seedWorkspaceAuth } from './fixtures/auth';
import {
  E2E_PROJECT_ID,
  installMockedProjectApi,
  MINIMAL_SPEC_YAML,
  openProjectStep,
  PETSTORE_YAML,
} from './fixtures/project';
import { selectors } from './fixtures/selectors';

const HISTORICAL_PUBLICATION_ID = randomUUID();
const CURRENT_PUBLICATION_ID = randomUUID();
const PUBLISHED_AT = '2026-11-01T00:00:00.000Z';

async function waitForInfoLoaded(page: Page): Promise<void> {
  await expect(page.locator(selectors.infoTitle)).toBeVisible({ timeout: 30_000 });
}

test.describe('OpenAPI contract sync', () => {
  test.beforeEach(async ({ page }) => {
    await seedWorkspaceAuth(page);
  });

  test('recovers the exact original and oversized Ace draft before reducing it', async ({
    page,
  }) => {
    const original = MINIMAL_SPEC_YAML + '# original\r\n'.repeat(20_000);
    const api = await installMockedProjectApi(page, original);
    await openProjectStep(page, 'info');
    await waitForInfoLoaded(page);
    await openCodeEditor(page);
    const download = async (name: string) => {
      const pending = page.waitForEvent('download');
      await page.getByRole('button', { name }).click();
      return readFileSync(await (await pending).path(), 'utf8');
    };
    expect(await download('Download original')).toBe(original);
    const draft = MINIMAL_SPEC_YAML + '# draft 🚀\n'.repeat(20_000);
    await setAceYaml(page, draft);
    await expect(page.getByText(/Changes cannot be saved/)).toBeVisible();
    const navigation = page.waitForEvent('dialog');
    const click = page.locator(selectors.stepNavNeeds).click();
    const warning = await navigation;
    const message = warning.message();
    await warning.dismiss();
    await click;
    expect(message).toContain('Download unsaved draft');
    await expect(page).toHaveURL(/\/info(?:[?#]|$)/);

    const unloading = page.waitForEvent('dialog');
    await page.evaluate(() => {
      setTimeout(() => location.reload(), 0);
    });
    const prompt = await unloading;
    await prompt.dismiss();
    expect(prompt.type()).toBe('beforeunload');
    expect(await download('Download unsaved draft')).toBe(draft);
    expect(api.getSpecContent()).toBe(original);
    await setAceYaml(page, MINIMAL_SPEC_YAML + '# recovered\n');
    await expect.poll(() => api.getSpecContent()).toContain('# recovered');
    await expect(page.getByText(/Changes cannot be saved/)).toHaveCount(0);
  });

  for (const step of ['modeling', 'paths'] as const) {
    test(
      'preserves oversized local reordering and allows reduction in ' + step,
      async ({ page }) => {
        const header = [
          'openapi: 3.0.3',
          'info: { title: Recovery, version: "1" }',
          'paths:',
          '  /orders:',
          '    get: { responses: { "200": { description: OK } } }',
          '  /items:',
          '    get: { responses: { "200": { description: OK } } }',
          'components:',
          '  schemas:',
          '    Order: { type: object }',
          '    Item: { type: object }',
          '',
        ].join('\n');
        const padding = '# preserve\n'.repeat(50_000 - 11);
        const source = header + padding;
        const api = await installMockedProjectApi(page, source);
        let writes = 0;
        page.on('request', (request) => {
          if (request.method() === 'PUT' && request.url().endsWith('/spec')) writes++;
        });
        await openProjectStep(page, step);
        const rows = page.locator(step === 'paths' ? 'tbody tr' : '.modeling-explorer__model-row');
        await rows
          .nth(1)
          .getByRole('button', { name: /^Reorder/ })
          .press('Alt+ArrowUp');
        await expect(page.getByText(/too large for Apiora/).first()).toBeVisible();
        await openCodeEditor(page);
        const draft = await readAceYaml(page);
        const ordered = step === 'paths' ? ['/items:', '/orders:'] : ['Item:', 'Order:'];
        expect(draft).toContain(padding);
        expect(draft).toContain(ordered[0]);
        expect(draft.indexOf(ordered[0])).toBeLessThan(draft.indexOf(ordered[1]));
        expect(api.getSpecContent()).toBe(source);
        expect(writes).toBe(0);
        await setAceYaml(page, draft.replace(padding, '# reduced\n'));
        await expect.poll(() => api.getSpecContent()).toContain('# reduced');
        expect(writes).toBe(1);
        expect(api.getSpecContent().indexOf(ordered[0])).toBeLessThan(
          api.getSpecContent().indexOf(ordered[1]),
        );
      },
    );
  }

  for (const retainDiagnostics of [false, true]) {
    test(`terminal lint failure stops pending UI (historic diagnostics: ${retainDiagnostics})`, async ({
      page,
    }, testInfo) => {
      await installMockedProjectApi(page);
      let phase: 'historical' | 'running' | 'failed' | 'stale' | 'current' = retainDiagnostics
        ? 'historical'
        : 'running';
      let summaryRequests = 0;
      const diagnosticPublications: string[] = [];
      await page.route(`**/v1/projects/${E2E_PROJECT_ID}/lint`, async (route) => {
        summaryRequests++;
        const historical = phase === 'historical';
        const published = historical || phase === 'current';
        const summary: ProjectLintResponse = {
          status: phase === 'running' ? 'running' : phase === 'failed' ? 'failed' : 'succeeded',
          quality: phase === 'running' ? null : phase === 'failed' ? 'failed' : 'complete',
          lintedAt: published ? PUBLISHED_AT : null,
          hasErrors: published,
          summary: { error: published ? 1 : 0, warn: 0, info: 0, hint: 0 },
          publicationId:
            phase === 'current'
              ? CURRENT_PUBLICATION_ID
              : historical
                ? HISTORICAL_PUBLICATION_ID
                : null,
          requestedJobId: historical ? HISTORICAL_PUBLICATION_ID : CURRENT_PUBLICATION_ID,
          requestedGeneration: phase === 'historical' ? '1' : phase === 'current' ? '3' : '2',
          total: published ? 1 : 0,
          rulesetId: null,
          stale: !published,
        };
        await route.fulfill({ json: summary });
      });
      await page.route(`**/v1/projects/${E2E_PROJECT_ID}/lint/diagnostics?**`, async (route) => {
        const publication = new URL(route.request().url()).searchParams.get('publicationId');
        diagnosticPublications.push(publication ?? '');
        expect(['historical', 'current']).toContain(phase);
        expect(publication).toBe(
          phase === 'historical' ? HISTORICAL_PUBLICATION_ID : CURRENT_PUBLICATION_ID,
        );
        await route.fulfill({
          json: {
            publicationId:
              phase === 'historical' ? HISTORICAL_PUBLICATION_ID : CURRENT_PUBLICATION_ID,
            items: [
              {
                ordinal: 1,
                code: 'current-complete',
                severity: 'error',
                path: '#/info',
                message:
                  phase === 'historical'
                    ? 'Previous complete diagnostic'
                    : 'Current complete diagnostic',
              },
            ],
            nextCursor: null,
          },
        });
      });
      await openProjectStep(page, 'info');
      await waitForInfoLoaded(page);
      await page.getByRole('button', { name: /Linter/ }).click();
      const panel = page.locator('app-project-linter-panel');
      if (retainDiagnostics) {
        await expect(panel).toContainText('Previous complete diagnostic');
        phase = 'running';
        await page.locator(selectors.infoTitle).fill('Analysis rerun');
      }
      await expect(panel).toContainText(/running|in progress/i);
      await expect(panel.locator('apiora-problem-item')).toHaveCount(0);
      const historicalRequests = retainDiagnostics ? [HISTORICAL_PUBLICATION_ID] : [];
      expect(diagnosticPublications).toEqual(historicalRequests);
      phase = 'failed';
      await expect(panel).toContainText('Analysis failed. Please try again.');
      await expect(panel.locator('[aria-busy="true"]')).toHaveCount(0);
      await expect(panel.locator('apiora-problem-item')).toHaveCount(0);
      const stoppedAt = summaryRequests;
      await page.waitForTimeout(1000);
      expect(summaryRequests).toBe(stoppedAt);
      expect(diagnosticPublications).toEqual(historicalRequests);
      await page.screenshot({ path: testInfo.outputPath('lint-failed.png'), fullPage: true });

      phase = 'stale';
      await page.reload();
      await waitForInfoLoaded(page);
      await page.getByRole('button', { name: /Linter/ }).click();
      await expect(panel).toContainText(
        'This analysis is outdated. No current result is available.',
      );
      await expect(panel.locator('apiora-problem-item')).toHaveCount(0);
      expect(diagnosticPublications).toEqual(historicalRequests);

      phase = 'current';
      await page.reload();
      await waitForInfoLoaded(page);
      await page.getByRole('button', { name: /Linter/ }).click();
      await expect(panel.locator('apiora-problem-item')).toHaveCount(1);
      await expect(panel).toContainText('Current complete diagnostic');
      await expect(panel).not.toContainText('Analysis failed');
      await expect(panel.locator('[aria-busy="true"]')).toHaveCount(0);
      expect(diagnosticPublications).toEqual([...historicalRequests, CURRENT_PUBLICATION_ID]);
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
    expect(download.suggestedFilename()).toBe('rere-v1-oas3.yaml');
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
