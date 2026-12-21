import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Page, Route } from '@playwright/test';

export const E2E_PROJECT_ID = randomUUID();
export const E2E_WORKSPACE_ID = randomUUID();
export const E2E_PUBLICATION_ID = randomUUID();
export const E2E_REQUESTED_JOB_ID = randomUUID();

export const MINIMAL_SPEC_YAML = `openapi: 3.0.3
info:
  title: rere
  version: 1.0.0
paths: {}
`;

export const PETSTORE_YAML = readFileSync(
  join(process.cwd(), 'testing/fixtures/petstore.openapi.yaml'),
  'utf8',
);

export type MockedProjectApi = {
  getSpecContent: () => string;
  getSpecRevision: () => number;
  setSpecContent: (content: string) => void;
};

function projectPayload(overrides: Partial<Record<string, unknown>> = {}) {
  const now = new Date().toISOString();
  return {
    id: E2E_PROJECT_ID,
    workspaceId: E2E_WORKSPACE_ID,
    title: 'rere',
    slug: 'rere',
    description: '',
    projectType: 'rest',
    specFamily: 'openapi',
    specVersion: '3.0.3',
    documentVersion: '1.0.0',
    currentStep: 'info',
    activeRulesetId: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function emptyLint() {
  return {
    lintedAt: new Date().toISOString(),
    hasErrors: false,
    summary: { error: 0, warn: 0, info: 0, hint: 0 },
    publicationId: E2E_PUBLICATION_ID,
    requestedJobId: E2E_REQUESTED_JOB_ID,
    requestedGeneration: '1',
    total: 0,
    rulesetId: null,
  };
}

async function json(route: Route, status: number, body: unknown): Promise<void> {
  await route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
}

/**
 * Mock workspace project API. Spec content is mutable so PUT updates survive navigation.
 */
export async function installMockedProjectApi(
  page: Page,
  initialSpec = MINIMAL_SPEC_YAML,
  projectId = E2E_PROJECT_ID,
): Promise<MockedProjectApi> {
  let specContent = initialSpec;
  let revision = 1;

  await page.route('**/v1/**', async (route) => {
    const request = route.request();
    const method = request.method();
    const url = new URL(request.url());
    const path = url.pathname;
    if (path.startsWith('/v1/projects/') && !path.startsWith(`/v1/projects/${projectId}`)) {
      await route.fallback();
      return;
    }

    if (method === 'GET' && path === `/v1/projects/${projectId}`) {
      await json(route, 200, projectPayload({ id: projectId }));
      return;
    }

    if (method === 'PATCH' && path === `/v1/projects/${projectId}`) {
      const body = request.postDataJSON() as Record<string, unknown>;
      await json(route, 200, projectPayload({ id: projectId, ...body }));
      return;
    }

    if (method === 'GET' && path === `/v1/projects/${projectId}/spec`) {
      await json(route, 200, {
        format: 'yaml',
        content: specContent,
        specRevision: String(revision),
      });
      return;
    }

    if (method === 'PUT' && path === `/v1/projects/${projectId}/spec`) {
      const body = request.postDataJSON() as { content?: string };
      if (typeof body.content === 'string' && body.content.trim()) {
        specContent = body.content;
        revision++;
      }
      await json(route, 200, {
        format: 'yaml',
        content: specContent,
        specRevision: String(revision),
      });
      return;
    }

    if (method === 'GET' && path === `/v1/projects/${projectId}/lint`) {
      await json(route, 200, emptyLint());
      return;
    }

    if (method === 'GET' && path === '/v1/projects') {
      await json(route, 200, {
        items: [projectPayload({ id: projectId })],
        page: 1,
        limit: 100,
        hasNext: false,
      });
      return;
    }

    await json(route, 404, { message: `Unhandled mock: ${method} ${path}` });
  });

  return {
    getSpecContent: () => specContent,
    getSpecRevision: () => revision,
    setSpecContent: (content: string) => {
      specContent = content;
    },
  };
}

export async function openProjectStep(
  page: Page,
  step: 'info' | 'needs' | 'paths' | 'modeling' | 'security' | 'endpoints',
): Promise<void> {
  await page.goto(`/workspace/projects/${E2E_PROJECT_ID}/${step}`);
  await page.waitForSelector('app-workspace-shell', { timeout: 30_000 });
}
