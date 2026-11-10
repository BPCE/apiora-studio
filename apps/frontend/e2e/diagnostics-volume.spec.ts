import { expect, test } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { seedWorkspaceAuth } from './fixtures/auth';

// Explicit local benchmark only. API requests go to its isolated backend, never developer data.
test('inspect a complete benchmark result in the real Angular UI', async ({ page }, testInfo) => {
  test.skip(!process.env['BENCHMARK_SESSION'], 'Requires a live isolated benchmark review session');

  test.setTimeout(150_000);
  const sessionPath = process.env['BENCHMARK_SESSION']!;
  const session = JSON.parse(readFileSync(sessionPath, 'utf8')) as {
    baseUrl: string;
    token: string;
    projectId: string;
  };
  expect(session.baseUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
  const output = dirname(sessionPath);
  const start = performance.now();
  const response = await fetch(`${session.baseUrl}/v1/projects/${session.projectId}/lint`, {
    headers: { Authorization: `Bearer ${session.token}` },
  });
  expect(response.status).toBe(200);
  const headersMs = performance.now() - start;
  const bytes = new Uint8Array(await response.arrayBuffer());
  const readMs = performance.now() - start;
  const parseStart = performance.now();
  const result = JSON.parse(new TextDecoder().decode(bytes));
  const nodeParseMs = performance.now() - parseStart;
  expect(result.status).toBe('succeeded');
  expect(result.quality).toBe('complete');
  expect(result.stale).toBe(false);
  const publications = JSON.parse(readFileSync(join(output, 'job-timings.json'), 'utf8'));
  const publication = publications.at(-1);
  expect(publication.project_id).toBe(session.projectId);
  expect(publication.status).toBe('succeeded');
  expect(result.diagnostics.length).toBe(publication.studio_diagnostic_count);
  expect(Object.values(result.summary).reduce((sum: number, count) => sum + Number(count), 0)).toBe(
    result.diagnostics.length,
  );
  writeFileSync(
    join(output, 'http-measurements.json'),
    JSON.stringify(
      {
        projectId: session.projectId,
        diagnostics: result.diagnostics.length,
        bytes: bytes.length,
        contentLength: response.headers.get('content-length'),
        contentEncoding: response.headers.get('content-encoding'),
        headersMs,
        readMs,
        nodeParseMs,
      },
      null,
      2,
    ),
  );
  const downloads: { bytes: number; ms: number }[] = [];
  const blockedWrites: string[] = [];
  await seedWorkspaceAuth(page);
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === '127.0.0.1' && url.port === String(process.env['E2E_PORT'] ?? 4200))
      await route.continue();
    else await route.abort();
  });
  await page.addInitScript(() => {
    const tasks: number[] = [];
    (window as unknown as { auditLongTasks: number[] }).auditLongTasks = tasks;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) tasks.push(entry.duration);
    }).observe({ type: 'longtask', buffered: true });
  });
  await page.route('**/v1/**', async (route) => {
    if (route.request().method() !== 'GET') {
      blockedWrites.push(route.request().method() + ' ' + new URL(route.request().url()).pathname);
      await route.abort();
      return;
    }
    const url = new URL(route.request().url());
    const started = performance.now();
    const actual = await route.fetch({
      url: session.baseUrl + url.pathname + url.search,
      headers: { Authorization: `Bearer ${session.token}` },
      timeout: 60_000,
    });
    if (url.pathname.endsWith('/lint')) {
      downloads.push({ bytes: (await actual.body()).length, ms: performance.now() - started });
    }
    await route.fulfill({ response: actual });
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const metrics = async () =>
    Object.fromEntries(
      (await cdp.send('Performance.getMetrics')).metrics.map(
        (m: { name: string; value: number }) => [m.name, m.value],
      ),
    );
  const before = await metrics();
  const opened = performance.now();
  await page.goto(`/workspace/projects/${session.projectId}/info`);
  await expect(page.locator('#api-title')).toBeVisible({ timeout: 90_000 });
  await page.getByRole('button', { name: /Linter/ }).click();
  const panel = page.locator('app-project-linter-panel');
  await expect(panel.locator('apiora-problem-item').first()).toBeVisible({ timeout: 60_000 });
  const initialUiMs = performance.now() - opened;
  const loaded = await metrics();
  const initialRows = await panel.locator('apiora-problem-item').count();
  writeFileSync(
    join(output, 'ui-measurements.json'),
    JSON.stringify(
      {
        stage: 'initial-panel',
        initialUiMs,
        initialRows,
        before,
        loaded,
        downloads,
        blockedWrites,
      },
      null,
      2,
    ),
  );
  await expect(page.getByRole('button', { name: /Linter/ })).toContainText(
    String(result.diagnostics.length),
  );
  const filterStart = performance.now();
  await panel.getByRole('button', { name: 'Filter errors', exact: true }).click();
  await expect(panel.locator('apiora-problem-item').first()).toBeVisible();
  const filterMs = performance.now() - filterStart;
  const list = panel.locator('.project-linter-panel__list');
  await list.hover();
  await page.mouse.wheel(0, 1200);
  await expect
    .poll(() => panel.locator('apiora-problem-item').count())
    .toBeGreaterThan(initialRows);
  const rowsAfterScroll = await panel.locator('apiora-problem-item').count();
  const codeStart = performance.now();
  await page.getByRole('button', { name: 'Code Editor', exact: true }).click();
  await expect(page.locator('.ace_editor')).toBeVisible({ timeout: 60_000 });
  await page.locator('.ace_text-input').press('ArrowDown');
  const codeOpenMs = performance.now() - codeStart;
  const after = await metrics();
  const longTasks = await page.evaluate(
    () => (window as unknown as { auditLongTasks: number[] }).auditLongTasks,
  );
  const evidence = {
    browserVersion: page.context().browser()?.version(),
    publication: {
      jobId: publication.id,
      revision: publication.spec_revision,
      generation: publication.generation,
      snapshotHash: publication.content_hash,
      bundleHash: publication.bundle_hash,
      engineId: publication.engine_id,
    },
    projectId: session.projectId,
    status: result.status,
    quality: result.quality,
    diagnostics: result.diagnostics.length,
    http: {
      bytes: bytes.length,
      contentLength: response.headers.get('content-length'),
      contentEncoding: response.headers.get('content-encoding'),
      headersMs,
      readMs,
      nodeParseMs,
    },
    browser: {
      initialUiMs,
      filterMs,
      codeOpenMs,
      initialRows,
      rowsAfterScroll,
      before,
      loaded,
      after,
      longTasks,
      downloads,
      blockedWrites,
    },
  };
  writeFileSync(join(output, 'ui-measurements.json'), JSON.stringify(evidence, null, 2));
  await page.screenshot({ path: testInfo.outputPath('large-diagnostics.png'), fullPage: true });
});
