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

describe('[E2E] GET /v1/projects - list and get projects', () => {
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
    it('should return an empty list before any project exists', async () => {
      const response = await request(app.getHttpServer())
        .get('/v1/projects')
        .set('Authorization', `Bearer ${workspaceToken}`)
        .expect(200);

      expect(response.body).toEqual({
        items: [],
        page: 1,
        limit: 20,
        hasNext: false,
      });
    });

    it('should list and fetch project metadata without step drafts', async () => {
      const createResponse = await request(app.getHttpServer())
        .post('/v1/projects')
        .set('Authorization', `Bearer ${workspaceToken}`)
        .send({
          title: 'Customer Management API',
          projectType: 'rest',
          specVersion: '3.0.3',
        })
        .expect(201);

      const listResponse = await request(app.getHttpServer())
        .get('/v1/projects')
        .set('Authorization', `Bearer ${workspaceToken}`)
        .expect(200);

      expect(listResponse.body.items).toHaveLength(1);
      expect(listResponse.body.items[0].id).toBe(createResponse.body.id);

      const getResponse = await request(app.getHttpServer())
        .get(`/v1/projects/${createResponse.body.id}`)
        .set('Authorization', `Bearer ${workspaceToken}`)
        .expect(200);

      expect(getResponse.body.id).toBe(createResponse.body.id);
      expect(getResponse.body.slug).toBe('customer-management-api');
      expect(getResponse.body.steps).toBeUndefined();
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
