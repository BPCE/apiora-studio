import { expect, test } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { ProjectLintResponse } from '@apiora/contracts';

import { seedWorkspaceAuth } from './fixtures/auth';

type Session = { baseUrl: string; token: string; projectId: string };
const sessionsPath = process.env['BENCHMARK_SESSIONS'];
const sessions: Partial<Record<'small' | 'large', Session>> = sessionsPath
  ? (JSON.parse(readFileSync(sessionsPath, 'utf8')) as Record<'small' | 'large', Session>)
  : {};

// Requires explicit isolated benchmark sessions. Never calls development/remote APIs.
for (const label of ['small', 'large'] as const) {
  test(`reads bounded diagnostics in Chromium: ${label}`, async ({ page }) => {
    const session = sessions[label];
    test.skip(!session, 'Requires BENCHMARK_SESSIONS from an isolated validation session');
    if (!session || !sessionsPath) return;
    expect(session.baseUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    const headers = { Authorization: `Bearer ${session.token}` };
    const response = await fetch(`${session.baseUrl}/v1/projects/${session.projectId}/lint`, {
      headers,
    });
    expect(response.status).toBe(200);
    const summary = (await response.json()) as ProjectLintResponse;
    expect(summary).not.toHaveProperty('diagnostics');
    expect(summary).toMatchObject({ status: 'succeeded', quality: 'complete', stale: false });
    expect(summary.publicationId).not.toBeNull();

    // Check ordinary browser revalidation before route interception disables its HTTP cache.
    const cacheSession = await page.context().newCDPSession(page);
    await cacheSession.send('Network.enable');
    const summaryRequests = new Set<string>();
    const cacheStatuses: number[] = [];
    cacheSession.on('Network.requestWillBeSent', (event) => {
      if (event.request.url.endsWith(`/projects/${session.projectId}/lint`))
        summaryRequests.add(event.requestId);
    });
    cacheSession.on('Network.responseReceivedExtraInfo', (event) => {
      if (summaryRequests.has(event.requestId)) cacheStatuses.push(event.statusCode);
    });
    await page.goto(`${session.baseUrl}/v1/health/ready`);
    await page.evaluate(async ({ projectId, token }) => {
      for (let index = 0; index < 2; index++) {
        const response = await fetch(`/v1/projects/${projectId}/lint`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) throw new Error('Summary revalidation failed');
        await response.text();
      }
    }, session);
    await expect.poll(() => cacheStatuses).toContain(304);
    await cacheSession.detach();

    await seedWorkspaceAuth(page);
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.hostname === '127.0.0.1' && url.port === String(process.env['E2E_PORT'] ?? 4200))
        await route.continue();
      else await route.abort();
    });
    const downloads: { kind: string; bytes: number; ms: number; items?: number }[] = [];
    const writes: string[] = [];
    await page.route('**/v1/**', async (route) => {
      const request = route.request();
      if (request.method() !== 'GET') {
        writes.push(request.method());
        await route.abort();
        return;
      }
      const url = new URL(request.url());
      const started = performance.now();
      const actual = await route.fetch({
        url: session.baseUrl + url.pathname + url.search,
        headers,
      });
      if (url.pathname.includes('/lint')) {
        const bytes = await actual.body();
        const body = JSON.parse(bytes.toString());
        expect(body).not.toHaveProperty('diagnostics');
        if (url.pathname.endsWith('/diagnostics')) {
          expect(body.publicationId).toBe(summary.publicationId);
          expect(body.items.length).toBeLessThanOrEqual(20);
          downloads.push({
            kind: 'page',
            bytes: bytes.length,
            ms: performance.now() - started,
            items: body.items.length,
          });
        } else
          downloads.push({ kind: 'summary', bytes: bytes.length, ms: performance.now() - started });
      }
      await route.fulfill({ response: actual });
    });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    const metrics = async () =>
      Object.fromEntries(
        (await cdp.send('Performance.getMetrics')).metrics.map(
          (metric: { name: string; value: number }) => [metric.name, metric.value],
        ),
      );
    const before = await metrics();
    const opened = performance.now();
    await page.goto(`/workspace/projects/${session.projectId}/info`);
    await expect(page.locator('#api-title')).toBeVisible({ timeout: 60000 });
    const tab = page.getByRole('button', { name: /Linter/ });
    await tab.click();
    const panel = page.locator('app-project-linter-panel');
    const rows = panel.locator('apiora-problem-item');
    const expectedRows = Math.min(20, summary.total);
    await expect(rows).toHaveCount(expectedRows, { timeout: 60000 });
    const openMs = performance.now() - opened;
    await expect(tab).toContainText(String(summary.total));
    const initial = await metrics();
    await cdp.send('HeapProfiler.collectGarbage');
    const retained = await metrics();
    const initialPageRequests = downloads.filter((download) => download.kind === 'page').length;
    expect(initialPageRequests).toBe(1);
    if (summary.total > 20) {
      await panel.locator('.project-linter-panel__list').hover();
      await page.mouse.wheel(0, 1500);
      await expect.poll(() => rows.count()).toBeGreaterThan(20);
      await panel.getByRole('button', { name: 'Filter errors', exact: true }).click();
      await expect(rows).toHaveCount(Math.min(20, summary.summary.error));
      await expect(tab).toContainText(String(summary.total));
    }
    expect(
      downloads
        .filter((download) => download.kind === 'summary')
        .every((download) => download.bytes < 2048),
    ).toBe(true);
    expect(
      downloads
        .filter((download) => download.kind === 'page')
        .every((download) => download.bytes < 65536),
    ).toBe(true);
    expect(writes).toEqual([]);
    const evidence = {
      label,
      publicationId: summary.publicationId,
      total: summary.total,
      browserVersion: page.context().browser()?.version(),
      openMs,
      initialRows: expectedRows,
      initialPageRequests,
      cacheStatuses,
      before,
      initial,
      retained,
      after: await metrics(),
      downloads,
      writes,
    };
    writeFileSync(
      join(dirname(sessionsPath), `${label}-browser.json`),
      JSON.stringify(evidence, null, 2),
    );
    await page.screenshot({ path: join(dirname(sessionsPath), `${label}-paginated.png`) });
    console.log(
      JSON.stringify({
        label,
        openMs,
        total: summary.total,
        initialHeapMiB: initial['JSHeapUsedSize'] / 1024 / 1024,
        retainedHeapMiB: retained['JSHeapUsedSize'] / 1024 / 1024,
        downloads,
      }),
    );
  });
}
