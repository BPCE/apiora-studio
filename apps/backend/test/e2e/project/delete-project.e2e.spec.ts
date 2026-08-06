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

describe('[E2E] DELETE /v1/projects/:id - delete project', () => {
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
    it('should delete a project and its spec file', async () => {
      const createResponse = await request(app.getHttpServer())
        .post('/v1/projects')
        .set('Authorization', `Bearer ${workspaceToken}`)
        .send({
          title: 'Customer Management API',
          projectType: 'rest',
          specVersion: '3.0.3',
        })
        .expect(201);

      await request(app.getHttpServer())
        .get(`/v1/projects/${createResponse.body.id}/spec`)
        .set('Authorization', `Bearer ${workspaceToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .delete(`/v1/projects/${createResponse.body.id}`)
        .set('Authorization', `Bearer ${workspaceToken}`)
        .expect(204);

      await request(app.getHttpServer())
        .get(`/v1/projects/${createResponse.body.id}`)
        .set('Authorization', `Bearer ${workspaceToken}`)
        .expect(404);

      const listResponse = await request(app.getHttpServer())
        .get('/v1/projects')
        .set('Authorization', `Bearer ${workspaceToken}`)
        .expect(200);

      expect(listResponse.body.items).toHaveLength(0);
    });
  });

  describe('Errors', () => {
    it('should return not found when deleting an unknown project', async () => {
      await request(app.getHttpServer())
        .delete('/v1/projects/0b1982ec-37d5-44dc-9f15-fc09f29d6c5f')
        .set('Authorization', `Bearer ${workspaceToken}`)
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
