import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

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

const FIXTURE_RULESET_URL = pathToFileURL(
  resolve(__dirname, '../../support/fixtures/e2e-ruleset.yaml'),
).href;

describe('[E2E] rulesets catalogue CRUD and workspace list', () => {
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

  it('seeds a platform default and lets admin import, update, list and delete uploaded rulesets', async () => {
    const listSeeded = await request(app.getHttpServer())
      .get('/v1/admin/rulesets')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(listSeeded.body.items.length).toBeGreaterThanOrEqual(1);
    const platformDefault = listSeeded.body.items.find(
      (item: { isPlatformDefault: boolean }) => item.isPlatformDefault,
    );
    expect(platformDefault).toBeDefined();
    expect(platformDefault.source).toBe('builtin');

    const createResponse = await request(app.getHttpServer())
      .post('/v1/admin/rulesets')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Retail API rules',
        description: 'Retail Spectral rules',
        sourceUrl: FIXTURE_RULESET_URL,
      })
      .expect(201);

    expect(createResponse.body.id).toBeDefined();
    expect(createResponse.body.name).toBe('Retail API rules');
    expect(createResponse.body.slug).toBe('retail-api-rules');
    expect(createResponse.body.source).toBe('uploaded');
    expect(createResponse.body.isPlatformDefault).toBe(false);
    expect(createResponse.body.content).toBeTruthy();

    const rulesetId = createResponse.body.id as string;

    const getResponse = await request(app.getHttpServer())
      .get(`/v1/admin/rulesets/${rulesetId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(getResponse.body.content).toBeTruthy();

    const updateResponse = await request(app.getHttpServer())
      .patch(`/v1/admin/rulesets/${rulesetId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Retail API rules v2',
      })
      .expect(200);

    expect(updateResponse.body.name).toBe('Retail API rules v2');
    expect(updateResponse.body.slug).toBe('retail-api-rules-v2');

    await request(app.getHttpServer())
      .delete(`/v1/admin/rulesets/${platformDefault.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(400);

    await request(app.getHttpServer())
      .delete(`/v1/admin/rulesets/${rulesetId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(204);

    const afterDelete = await request(app.getHttpServer())
      .get('/v1/admin/rulesets')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(
      afterDelete.body.items.some(
        (item: { id: string }) => item.id === rulesetId,
      ),
    ).toBe(false);
  });

  it('lets a workspace list ruleset metadata without content', async () => {
    await request(app.getHttpServer())
      .post('/v1/admin/rulesets')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Workspace visible',
        sourceUrl: FIXTURE_RULESET_URL,
      })
      .expect(201);

    const workspaceList = await request(app.getHttpServer())
      .get('/v1/rulesets')
      .set('Authorization', `Bearer ${workspaceToken}`)
      .expect(200);

    expect(workspaceList.body.items.length).toBeGreaterThanOrEqual(2);
    expect(workspaceList.body.items[0].content).toBeUndefined();
  });
});
