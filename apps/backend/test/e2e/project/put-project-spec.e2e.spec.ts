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
import { putProjectSpec } from '../../support/spec-save-e2e';
import { TestDatabaseManager } from '../../support/test-database-manager';

const UPDATED_SPEC = `openapi: 3.0.3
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

describe('[E2E] PUT /v1/projects/:id/spec - save project spec', () => {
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

  describe('Success', () => {
    it('should replace spec.yaml and return the saved YAML', async () => {
      const createResponse = await request(app.getHttpServer())
        .post('/v1/projects')
        .set('Authorization', `Bearer ${workspaceToken}`)
        .send({
          title: 'Customer Management API',
          projectType: 'rest',
          specVersion: '3.0.3',
        })
        .expect(201);

      const putResponse = await putProjectSpec(
        app,
        workspaceToken,
        createResponse.body.id,
        UPDATED_SPEC,
      );
      expect(putResponse.status).toBe(200);

      expect(putResponse.body.format).toBe('yaml');
      expect(putResponse.body.content).toContain('title: Payments API');
      expect(putResponse.body.content).toContain('/payments:');

      const getResponse = await request(app.getHttpServer())
        .get(`/v1/projects/${createResponse.body.id}/spec`)
        .set('Authorization', `Bearer ${workspaceToken}`)
        .expect(200);

      expect(getResponse.body.content).toContain('version: 2.0.0');
      expect(getResponse.body.content).toContain('List payments');
    });
  });

  describe('Errors', () => {
    it('should reject invalid YAML', async () => {
      const createResponse = await request(app.getHttpServer())
        .post('/v1/projects')
        .set('Authorization', `Bearer ${workspaceToken}`)
        .send({
          title: 'Customer Management API',
          projectType: 'rest',
          specVersion: '3.0.3',
        })
        .expect(201);

      const response = await request(app.getHttpServer())
        .put(`/v1/projects/${createResponse.body.id}/spec`)
        .set('Authorization', `Bearer ${workspaceToken}`)
        .send({ content: 'not: valid: yaml: [' })
        .expect(400);

      expect(response.body.message).toContain('Invalid YAML');
    });

    it('should return not found for an unknown project', async () => {
      await request(app.getHttpServer())
        .put('/v1/projects/0b1982ec-37d5-44dc-9f15-fc09f29d6c5f/spec')
        .set('Authorization', `Bearer ${workspaceToken}`)
        .send({ content: UPDATED_SPEC })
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
