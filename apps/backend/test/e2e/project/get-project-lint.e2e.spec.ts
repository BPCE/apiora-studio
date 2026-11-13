import request from 'supertest';

import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';

import { resetDb } from '@infrastructure/database/drizzle.client';

import {
  createWorkspaceAsAdmin,
  loginAsAdmin,
  loginAsWorkspace,
} from '../../support/auth-e2e';
import { createE2EApp } from '../../support/create-e2e-app';
import { startLinterConsumer } from '../../support/linter-consumer-e2e';
import { putProjectSpec } from '../../support/spec-save-e2e';
import { TestDatabaseManager } from '../../support/test-database-manager';

import type { LinterConsumerHandle } from '../../support/linter-consumer-e2e';

const SPEC_WITH_LINT_WARNINGS = `openapi: 3.0.3
info:
  title: Payments API
  version: 2.0.0
paths:
  /payments:
    get:
      summary: List payments
      responses:
        '200':
          description: OK
`;

const SPEC_WITH_GENERIC_INFO_AND_APIORA_NEEDS = `openapi: 3.0.3
info:
  title: Sample API
  version: 1.0.0
paths: {}
servers:
  - url: https://api.example.com/v1
components:
  schemas:
    Model1:
      type: object
      properties:
        id:
          type: string
`;

const isApioraCustomLintCode = (code: string): boolean =>
  code.trim().toLowerCase().startsWith('apiora-');

const infoOrHintDiagnostics = (
  diagnostics: Array<{ severity: string; code: string }>,
): Array<{ severity: string; code: string }> =>
  diagnostics.filter(
    (item) => item.severity === 'info' || item.severity === 'hint',
  );

const pollProjectLint = async (
  app: INestApplication<App>,
  projectId: string,
  token: string,
  maxAttempts = 100,
): Promise<request.Response> => {
  let lastResponse: request.Response | null = null;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    lastResponse = await request(app.getHttpServer())
      .get(`/v1/projects/${projectId}/lint`)
      .set('Authorization', `Bearer ${token}`);

    if (
      lastResponse.body?.lintedAt &&
      (lastResponse.body.status === 'succeeded' ||
        lastResponse.body.status === undefined)
    ) {
      return lastResponse;
    }

    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });
  }

  return lastResponse!;
};

describe('[E2E] GET /v1/projects/:id/lint - project lint cache', () => {
  let app: INestApplication<App>;
  let workspaceToken: string;
  let linter: LinterConsumerHandle | undefined;
  const testDatabaseManager = new TestDatabaseManager();

  beforeAll(async () => {
    const databaseUrl = await testDatabaseManager.start();
    process.env.DATABASE_URL = databaseUrl;
    linter = startLinterConsumer();
  }, 120000);

  beforeEach(async () => {
    await testDatabaseManager.clean();
    await resetDb();
    app = await createE2EApp();
    const adminToken = await loginAsAdmin(app);
    const workspace = await createWorkspaceAsAdmin(app, adminToken);
    workspaceToken = await loginAsWorkspace(
      app,
      workspace.email,
      workspace.password,
    );
  });

  describe('Success', () => {
    it('should return no error-level lint for a new project', async () => {
      const createResponse = await request(app.getHttpServer())
        .post('/v1/projects')
        .set('Authorization', `Bearer ${workspaceToken}`)
        .send({
          title: 'Lint Empty API',
          projectType: 'rest',
          specVersion: '3.0.3',
        })
        .expect(201);

      const lintResponse = await request(app.getHttpServer())
        .get(`/v1/projects/${createResponse.body.id}/lint`)
        .set('Authorization', `Bearer ${workspaceToken}`)
        .expect(200);

      expect(lintResponse.body.hasErrors).toBe(false);
      expect(lintResponse.body.summary.error).toBe(0);
      const errorDiagnostics = (
        lintResponse.body.diagnostics as Array<{ severity: string }>
      ).filter((item) => item.severity === 'error');
      expect(errorDiagnostics).toEqual([]);
    });

    it('should return Spectral diagnostics after PUT /spec', async () => {
      const createResponse = await request(app.getHttpServer())
        .post('/v1/projects')
        .set('Authorization', `Bearer ${workspaceToken}`)
        .send({
          title: 'Lint Payments API',
          projectType: 'rest',
          specVersion: '3.0.3',
        })
        .expect(201);

      const putResponse = await putProjectSpec(
        app,
        workspaceToken,
        createResponse.body.id,
        SPEC_WITH_LINT_WARNINGS,
      );
      expect(putResponse.status).toBe(200);

      const lintResponse = await pollProjectLint(
        app,
        createResponse.body.id,
        workspaceToken,
      );

      expect(lintResponse.status).toBe(200);
      expect(lintResponse.body.lintedAt).not.toBeNull();
      expect(
        lintResponse.body.summary.error + lintResponse.body.summary.warn,
      ).toBeGreaterThan(0);
      expect(lintResponse.body.diagnostics.length).toBeGreaterThan(0);
      expect(
        lintResponse.body.diagnostics.some(
          (item: { code: string }) => item.code === 'operation-operationId',
        ),
      ).toBe(true);
    });

    it('should invalidate cached lint immediately after PUT /spec', async () => {
      const createResponse = await request(app.getHttpServer())
        .post('/v1/projects')
        .set('Authorization', `Bearer ${workspaceToken}`)
        .send({
          title: 'Lint Invalidation API',
          projectType: 'rest',
          specVersion: '3.0.3',
        })
        .expect(201);

      const projectId = createResponse.body.id;

      const firstPut = await putProjectSpec(
        app,
        workspaceToken,
        projectId,
        SPEC_WITH_LINT_WARNINGS,
      );
      expect(firstPut.status).toBe(200);

      const firstLintResponse = await pollProjectLint(
        app,
        projectId,
        workspaceToken,
      );
      expect(firstLintResponse.body.diagnostics.length).toBeGreaterThan(0);

      await linter?.stop();
      linter = undefined;

      const secondPut = await putProjectSpec(
        app,
        workspaceToken,
        projectId,
        SPEC_WITH_GENERIC_INFO_AND_APIORA_NEEDS,
      );
      expect(secondPut.status).toBe(200);

      const staleLintResponse = await request(app.getHttpServer())
        .get(`/v1/projects/${projectId}/lint`)
        .set('Authorization', `Bearer ${workspaceToken}`)
        .expect(200);

      expect(staleLintResponse.body.stale).toBe(true);
      expect(['queued', 'running']).toContain(staleLintResponse.body.status);

      linter = startLinterConsumer();
    });

    it('should apply studio lint policy on GET /lint (Apiora info only)', async () => {
      const createResponse = await request(app.getHttpServer())
        .post('/v1/projects')
        .set('Authorization', `Bearer ${workspaceToken}`)
        .send({
          title: 'Studio Lint Policy API',
          projectType: 'rest',
          specVersion: '3.0.3',
        })
        .expect(201);

      const putResponse = await putProjectSpec(
        app,
        workspaceToken,
        createResponse.body.id,
        SPEC_WITH_GENERIC_INFO_AND_APIORA_NEEDS,
      );
      expect(putResponse.status).toBe(200);

      const lintResponse = await pollProjectLint(
        app,
        createResponse.body.id,
        workspaceToken,
      );

      expect(lintResponse.status).toBe(200);
      expect(lintResponse.body.lintedAt).not.toBeNull();

      const diagnostics = lintResponse.body.diagnostics as Array<{
        severity: string;
        code: string;
      }>;
      const infoDiagnostics = infoOrHintDiagnostics(diagnostics);

      expect(infoDiagnostics.length).toBeGreaterThan(0);
      expect(
        infoDiagnostics.every((item) => isApioraCustomLintCode(item.code)),
      ).toBe(true);
      expect(
        infoDiagnostics.some(
          (item) => item.code === 'apiora-needs-whos-required',
        ),
      ).toBe(true);
      expect(
        lintResponse.body.summary.info + lintResponse.body.summary.hint,
      ).toBe(infoDiagnostics.length);
    });
  });

  afterEach(async () => {
    if (app) {
      await app.close();
    }
  });

  afterAll(async () => {
    await linter?.stop();
    await resetDb();
    await testDatabaseManager.stop();
  }, 120000);
});
