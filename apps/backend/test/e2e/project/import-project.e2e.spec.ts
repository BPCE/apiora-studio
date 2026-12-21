import request from 'supertest';

import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';

import { getDb, resetDb } from '@infrastructure/database/drizzle.client';
import {
  lintJobsTable,
  projectSpecRevisionsTable,
  projectsTable,
  rulesetPromotionsTable,
} from '@infrastructure/database/schema';

import {
  createWorkspaceAsAdmin,
  loginAsAdmin,
  loginAsWorkspace,
} from '../../support/auth-e2e';
import { createE2EApp } from '../../support/create-e2e-app';
import { importReplaceProject } from '../../support/spec-save-e2e';
import { TestDatabaseManager } from '../../support/test-database-manager';

const IMPORT_YAML = `openapi: 3.0.3
info:
  title: Payments API
  version: 1.0.0
paths:
  /payments:
    get:
      summary: List payments
      responses:
        '200':
          description: OK
`;

const IMPORT_JSON = JSON.stringify({
  openapi: '3.0.3',
  info: { title: 'JSON Payments API', version: '1.0.0' },
  paths: {},
});

describe('[E2E] POST /v1/projects/import - import OpenAPI', () => {
  let app: INestApplication<App>;
  let workspaceToken: string;
  const testDatabaseManager = new TestDatabaseManager();

  beforeAll(async () => {
    const databaseUrl = await testDatabaseManager.start();
    process.env.DATABASE_URL = databaseUrl;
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

  describe('201 Create', () => {
    it('should create a project from YAML and expose the imported spec', async () => {
      const response = await request(app.getHttpServer())
        .post('/v1/projects/import')
        .set('Authorization', `Bearer ${workspaceToken}`)
        .send({ content: IMPORT_YAML })
        .expect(201);

      expect(response.body.title).toBe('Payments API');
      expect(response.body.slug).toBe('payments-api');
      expect(response.body.projectType).toBe('rest');
      expect(response.body.specVersion).toBe('3.0.3');

      const specResponse = await request(app.getHttpServer())
        .get(`/v1/projects/${response.body.id}/spec`)
        .set('Authorization', `Bearer ${workspaceToken}`)
        .expect(200);

      expect(specResponse.body.content).toContain('title: Payments API');
      expect(specResponse.body.content).toContain('/payments:');
    });

    it('should create a project from JSON content', async () => {
      const response = await request(app.getHttpServer())
        .post('/v1/projects/import')
        .set('Authorization', `Bearer ${workspaceToken}`)
        .send({ content: IMPORT_JSON })
        .expect(201);

      expect(response.body.title).toBe('JSON Payments API');

      const specResponse = await request(app.getHttpServer())
        .get(`/v1/projects/${response.body.id}/spec`)
        .set('Authorization', `Bearer ${workspaceToken}`)
        .expect(200);

      expect(specResponse.body.format).toBe('yaml');
      expect(specResponse.body.content).toContain('title: JSON Payments API');
      expect(specResponse.body.content.trimStart().startsWith('{')).toBe(false);
    });

    it('should allow the same title when the document version differs', async () => {
      await request(app.getHttpServer())
        .post('/v1/projects/import')
        .set('Authorization', `Bearer ${workspaceToken}`)
        .send({ content: IMPORT_YAML })
        .expect(201);

      const response = await request(app.getHttpServer())
        .post('/v1/projects/import')
        .set('Authorization', `Bearer ${workspaceToken}`)
        .send({
          content: IMPORT_YAML.replace('version: 1.0.0', 'version: 2.0.0'),
        })
        .expect(201);

      expect(response.body.title).toBe('Payments API');
      expect(response.body.documentVersion).toBe('2.0.0');
      expect(response.body.specVersion).toBe('3.0.3');
    });
  });

  describe('200 Replace', () => {
    it('should replace an existing project spec when projectId is set', async () => {
      const created = await request(app.getHttpServer())
        .post('/v1/projects')
        .set('Authorization', `Bearer ${workspaceToken}`)
        .send({
          title: 'Customer Management API',
          projectType: 'rest',
          specVersion: '3.0.3',
        })
        .expect(201);

      const response = await importReplaceProject(
        app,
        workspaceToken,
        created.body.id,
        IMPORT_YAML,
      );
      expect(response.status).toBe(200);

      expect(response.body.id).toBe(created.body.id);
      expect(response.body.title).toBe('Payments API');

      const specResponse = await request(app.getHttpServer())
        .get(`/v1/projects/${created.body.id}/spec`)
        .set('Authorization', `Bearer ${workspaceToken}`)
        .expect(200);

      expect(specResponse.body.content).toContain('List payments');
    });
  });

  describe('Atomic first revision', () => {
    const content =
      'openapi: 3.1.0\ninfo: {title: Probe, version: "1"}\npaths: {}';

    function upload(title: string, token = workspaceToken) {
      return request(app.getHttpServer())
        .post('/v1/projects/import')
        .set('Authorization', `Bearer ${token}`)
        .send({ title, content });
    }

    async function expectOnlyWinner(projectId: string) {
      const db = getDb();
      expect(
        await db
          .select({
            id: projectsTable.id,
            revision: projectsTable.specRevision,
          })
          .from(projectsTable),
      ).toEqual([{ id: projectId, revision: 1n }]);
      expect(
        await db
          .select({ projectId: projectSpecRevisionsTable.projectId })
          .from(projectSpecRevisionsTable),
      ).toEqual([{ projectId }]);
      const promotions = await db
        .select({ id: rulesetPromotionsTable.targetProjectId })
        .from(rulesetPromotionsTable);
      expect(promotions.filter((row) => row.id)).toEqual([{ id: projectId }]);
      const jobs = await db
        .select({ id: lintJobsTable.projectId })
        .from(lintJobsTable);
      expect(jobs.length).toBeGreaterThan(0);
      expect(jobs.every((row) => row.id === projectId)).toBe(true);
    }

    it('rolls back a late YAML identity conflict without touching the original revision', async () => {
      const winner = await upload('Probe A').expect(201);
      const read = () =>
        request(app.getHttpServer())
          .get(`/v1/projects/${winner.body.id}/spec`)
          .set('Authorization', `Bearer ${workspaceToken}`)
          .expect(200);
      const before = await read();
      expect(before.body.content).toBe(content);
      const rejected = await upload('Probe B').expect(409);
      expect(rejected.body.code).toBe('PROJECT_IDENTITY_CONFLICT');
      await expectOnlyWinner(winner.body.id);
      const after = await read();
      expect(after.body.content).toBe(before.body.content);
      expect(after.headers.etag).toBe(before.headers.etag);
      expect(after.body.specRevision).toBe(before.body.specRevision);
    });

    it('commits exactly one of two concurrent imports and permits the same identity in another workspace', async () => {
      const results = await Promise.all([upload('Probe A'), upload('Probe B')]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      const winner = results.find((r) => r.status === 201);
      await expectOnlyWinner(winner?.body.id);
      const other = await createWorkspaceAsAdmin(app, await loginAsAdmin(app), {
        name: 'Isolated API team',
        email: 'isolated@example.test',
      });
      const token = await loginAsWorkspace(app, other.email, other.password);
      await upload('Probe C', token).expect(201);
      await request(app.getHttpServer())
        .get(`/v1/projects/${winner?.body.id}/spec`)
        .set('Authorization', `Bearer ${token}`)
        .expect(404);
    });
  });

  describe('Errors', () => {
    it('should reject requests without a workspace token', async () => {
      await request(app.getHttpServer())
        .post('/v1/projects/import')
        .send({ content: IMPORT_YAML })
        .expect(401);
    });

    it('should reject invalid OpenAPI content', async () => {
      const response = await request(app.getHttpServer())
        .post('/v1/projects/import')
        .set('Authorization', `Bearer ${workspaceToken}`)
        .send({ content: 'not-a-spec' })
        .expect(400);

      expect(response.body.message).toBeDefined();
    });

    it('should fail when the imported identity already exists', async () => {
      await request(app.getHttpServer())
        .post('/v1/projects/import')
        .set('Authorization', `Bearer ${workspaceToken}`)
        .send({ content: IMPORT_YAML })
        .expect(201);

      const response = await request(app.getHttpServer())
        .post('/v1/projects/import')
        .set('Authorization', `Bearer ${workspaceToken}`)
        .send({ content: IMPORT_YAML })
        .expect(409);

      expect(response.body.message).toBe(
        'A project with this name, spec version, and document version already exists.',
      );
    });

    it('should fail when importing into a missing project', async () => {
      await request(app.getHttpServer())
        .post('/v1/projects/import')
        .set('Authorization', `Bearer ${workspaceToken}`)
        .send({
          projectId: '488870b5-0f9f-4aca-9c65-eb5d96b235cf',
          content: IMPORT_YAML,
        })
        .expect(404);
    });
  });

  afterEach(async () => {
    if (app) {
      await app.close();
    }
  });

  afterAll(async () => {
    await resetDb();
    await testDatabaseManager.stop();
  }, 120000);
});
