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

      const response = await request(app.getHttpServer())
        .post('/v1/projects/import')
        .set('Authorization', `Bearer ${workspaceToken}`)
        .send({
          projectId: created.body.id,
          content: IMPORT_YAML,
        })
        .expect(200);

      expect(response.body.id).toBe(created.body.id);
      expect(response.body.title).toBe('Payments API');

      const specResponse = await request(app.getHttpServer())
        .get(`/v1/projects/${created.body.id}/spec`)
        .set('Authorization', `Bearer ${workspaceToken}`)
        .expect(200);

      expect(specResponse.body.content).toContain('List payments');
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
