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

describe('[E2E] PATCH /v1/projects/:id - update project metadata', () => {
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
    it('should update title, slug, and OpenAPI info.title in spec.yaml', async () => {
      const createResponse = await request(app.getHttpServer())
        .post('/v1/projects')
        .set('Authorization', `Bearer ${workspaceToken}`)
        .send({
          title: 'Customer Management API',
          projectType: 'rest',
          specVersion: '3.0.3',
        })
        .expect(201);

      const updateResponse = await request(app.getHttpServer())
        .patch(`/v1/projects/${createResponse.body.id}`)
        .set('Authorization', `Bearer ${workspaceToken}`)
        .send({ title: 'Payments API' })
        .expect(200);

      expect(updateResponse.body.title).toBe('Payments API');
      expect(updateResponse.body.slug).toBe('payments-api');

      const specResponse = await request(app.getHttpServer())
        .get(`/v1/projects/${createResponse.body.id}/spec`)
        .set('Authorization', `Bearer ${workspaceToken}`)
        .expect(200);

      expect(specResponse.body.content).toContain('title: Payments API');
    });

    it('should update currentStep', async () => {
      const createResponse = await request(app.getHttpServer())
        .post('/v1/projects')
        .set('Authorization', `Bearer ${workspaceToken}`)
        .send({
          title: 'Customer Management API',
          projectType: 'rest',
          specVersion: '3.0.3',
        })
        .expect(201);

      const updateResponse = await request(app.getHttpServer())
        .patch(`/v1/projects/${createResponse.body.id}`)
        .set('Authorization', `Bearer ${workspaceToken}`)
        .send({ currentStep: 'paths' })
        .expect(200);

      expect(updateResponse.body.currentStep).toBe('paths');
    });

    it('should set and clear activeRulesetId', async () => {
      const adminToken = await loginAsAdmin(app);
      const rulesets = await request(app.getHttpServer())
        .get('/v1/admin/rulesets')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      const platformDefaultId = rulesets.body.items.find(
        (item: { isPlatformDefault: boolean }) => item.isPlatformDefault,
      )?.id as string;
      expect(platformDefaultId).toBeDefined();

      const createResponse = await request(app.getHttpServer())
        .post('/v1/projects')
        .set('Authorization', `Bearer ${workspaceToken}`)
        .send({
          title: 'Ruleset Bound API',
          projectType: 'rest',
          specVersion: '3.0.3',
        })
        .expect(201);

      expect(createResponse.body.activeRulesetId).toBeNull();

      const bound = await request(app.getHttpServer())
        .patch(`/v1/projects/${createResponse.body.id}`)
        .set('Authorization', `Bearer ${workspaceToken}`)
        .send({ activeRulesetId: platformDefaultId })
        .expect(200);

      expect(bound.body.activeRulesetId).toBe(platformDefaultId);

      const cleared = await request(app.getHttpServer())
        .patch(`/v1/projects/${createResponse.body.id}`)
        .set('Authorization', `Bearer ${workspaceToken}`)
        .send({ activeRulesetId: null })
        .expect(200);

      expect(cleared.body.activeRulesetId).toBeNull();
    });
  });

  describe('Errors', () => {
    it('should reject an empty patch body', async () => {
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
        .patch(`/v1/projects/${createResponse.body.id}`)
        .set('Authorization', `Bearer ${workspaceToken}`)
        .send({})
        .expect(400);

      expect(response.body.message).toEqual(
        expect.arrayContaining([
          expect.stringContaining(
            'At least one of title, currentStep, or activeRulesetId',
          ),
        ]),
      );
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
