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

describe('[E2E] guidelines CRUD and workspace list', () => {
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

  it('lets an admin create, update, list and delete guidelines', async () => {
    const createResponse = await request(app.getHttpServer())
      .post('/v1/admin/guidelines')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Pagination',
        content: 'Use cursor-based pagination.',
      })
      .expect(201);

    expect(createResponse.body.id).toBeDefined();
    expect(createResponse.body.title).toBe('Pagination');
    expect(createResponse.body.content).toBe('Use cursor-based pagination.');
    expect(createResponse.body.createdAt).toBeDefined();
    expect(createResponse.body.updatedAt).toBeDefined();

    const guidelineId = createResponse.body.id as string;

    const updateResponse = await request(app.getHttpServer())
      .patch(`/v1/admin/guidelines/${guidelineId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Pagination v2',
        content: 'Document `Link` headers.',
      })
      .expect(200);

    expect(updateResponse.body.title).toBe('Pagination v2');
    expect(updateResponse.body.content).toBe('Document `Link` headers.');

    const adminList = await request(app.getHttpServer())
      .get('/v1/admin/guidelines')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(adminList.body.items).toHaveLength(1);
    expect(adminList.body.items[0].title).toBe('Pagination v2');

    await request(app.getHttpServer())
      .delete(`/v1/admin/guidelines/${guidelineId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(204);

    const emptyList = await request(app.getHttpServer())
      .get('/v1/admin/guidelines')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(emptyList.body.items).toEqual([]);
  });

  it('lets a workspace read guidelines published by the admin', async () => {
    await request(app.getHttpServer())
      .post('/v1/admin/guidelines')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Rate limiting',
        content: 'Document `Retry-After` on 429 responses.',
      })
      .expect(201);

    const workspaceList = await request(app.getHttpServer())
      .get('/v1/guidelines')
      .set('Authorization', `Bearer ${workspaceToken}`)
      .expect(200);

    expect(workspaceList.body.items).toHaveLength(1);
    expect(workspaceList.body.items[0].title).toBe('Rate limiting');
  });

  it('reorders guidelines and exposes that order to workspace', async () => {
    const first = await request(app.getHttpServer())
      .post('/v1/admin/guidelines')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ title: 'First', content: 'Created first.' })
      .expect(201);
    const second = await request(app.getHttpServer())
      .post('/v1/admin/guidelines')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ title: 'Second', content: 'Created second.' })
      .expect(201);

    const firstId = first.body.id as string;
    const secondId = second.body.id as string;
    expect(first.body.position).toBe(0);
    expect(second.body.position).toBe(1);

    const reordered = await request(app.getHttpServer())
      .put('/v1/admin/guidelines/reorder')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ids: [secondId, firstId] })
      .expect(200);

    expect(reordered.body.items.map((item: { id: string }) => item.id)).toEqual(
      [secondId, firstId],
    );
    expect(
      reordered.body.items.map((item: { position: number }) => item.position),
    ).toEqual([0, 1]);

    const workspaceList = await request(app.getHttpServer())
      .get('/v1/guidelines')
      .set('Authorization', `Bearer ${workspaceToken}`)
      .expect(200);

    expect(
      workspaceList.body.items.map((item: { id: string }) => item.id),
    ).toEqual([secondId, firstId]);
  });

  it('rejects incomplete reorder payloads', async () => {
    const created = await request(app.getHttpServer())
      .post('/v1/admin/guidelines')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ title: 'Only', content: 'One guideline.' })
      .expect(201);

    await request(app.getHttpServer())
      .post('/v1/admin/guidelines')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ title: 'Also', content: 'Two guidelines.' })
      .expect(201);

    await request(app.getHttpServer())
      .put('/v1/admin/guidelines/reorder')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ids: [created.body.id] })
      .expect(400);
  });

  it('rejects workspace tokens on admin write routes', async () => {
    await request(app.getHttpServer())
      .post('/v1/admin/guidelines')
      .set('Authorization', `Bearer ${workspaceToken}`)
      .send({
        title: 'Rate limiting',
        content: 'Document `Retry-After` on 429 responses.',
      })
      .expect(403);
  });

  it('rejects unauthenticated list requests', async () => {
    await request(app.getHttpServer()).get('/v1/guidelines').expect(401);
  });
});
