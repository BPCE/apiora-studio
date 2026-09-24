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

describe('[E2E] info extensions CRUD and workspace list', () => {
  let app: INestApplication<App>;
  let adminToken: string;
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
    adminToken = await loginAsAdmin(app);
    const workspace = await createWorkspaceAsAdmin(app, adminToken);
    workspaceToken = await loginAsWorkspace(
      app,
      workspace.email,
      workspace.password,
    );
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

  it('lets an admin create, update, list and delete info extensions', async () => {
    const createResponse = await request(app.getHttpServer())
      .post('/v1/admin/info-extensions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        key: 'x-vendor-tag',
        value: 'billing',
      })
      .expect(201);

    expect(createResponse.body.id).toBeDefined();
    expect(createResponse.body.key).toBe('x-vendor-tag');
    expect(createResponse.body.value).toBe('billing');

    const extensionId = createResponse.body.id as string;

    const updateResponse = await request(app.getHttpServer())
      .patch(`/v1/admin/info-extensions/${extensionId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        key: 'x-vendor-tag',
        value: '{"team":"billing"}',
      })
      .expect(200);

    expect(updateResponse.body.value).toBe('{"team":"billing"}');

    const adminList = await request(app.getHttpServer())
      .get('/v1/admin/info-extensions')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(adminList.body.items).toHaveLength(1);
    expect(adminList.body.items[0].key).toBe('x-vendor-tag');

    await request(app.getHttpServer())
      .delete(`/v1/admin/info-extensions/${extensionId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(204);

    const emptyList = await request(app.getHttpServer())
      .get('/v1/admin/info-extensions')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(emptyList.body.items).toEqual([]);
  });

  it('rejects a duplicate key', async () => {
    await request(app.getHttpServer())
      .post('/v1/admin/info-extensions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ key: 'x-vendor-tag', value: 'billing' })
      .expect(201);

    await request(app.getHttpServer())
      .post('/v1/admin/info-extensions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ key: 'x-vendor-tag', value: 'other' })
      .expect(409);
  });

  it('lets a workspace read extensions published by the admin', async () => {
    await request(app.getHttpServer())
      .post('/v1/admin/info-extensions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ key: 'x-vendor-tag', value: 'billing' })
      .expect(201);

    const workspaceList = await request(app.getHttpServer())
      .get('/v1/info-extensions')
      .set('Authorization', `Bearer ${workspaceToken}`)
      .expect(200);

    expect(workspaceList.body.items).toHaveLength(1);
    expect(workspaceList.body.items[0].key).toBe('x-vendor-tag');
  });

  it('rejects workspace tokens on admin write routes', async () => {
    await request(app.getHttpServer())
      .post('/v1/admin/info-extensions')
      .set('Authorization', `Bearer ${workspaceToken}`)
      .send({ key: 'x-vendor-tag', value: 'billing' })
      .expect(403);
  });
});
