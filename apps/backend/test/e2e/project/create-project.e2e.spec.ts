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

describe('[E2E] POST /v1/projects - create project', () => {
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

  describe('201 Success', () => {
    it('should create a REST project and expose an initial spec.yaml', async () => {
      const response = await request(app.getHttpServer())
        .post('/v1/projects')
        .set('Authorization', `Bearer ${workspaceToken}`)
        .send({
          title: 'Customer Management API',
          projectType: 'rest',
          specVersion: '3.0.3',
        })
        .expect(201);

      expect(response.body.id).toBeDefined();
      expect(response.body.title).toBe('Customer Management API');
      expect(response.body.slug).toBe('customer-management-api');
      expect(response.body.projectType).toBe('rest');
      expect(response.body.specVersion).toBe('3.0.3');
      expect(response.body.currentStep).toBe('info');
      expect(response.body.status).toBeUndefined();
      expect(response.body.draftVersion).toBeUndefined();

      const specResponse = await request(app.getHttpServer())
        .get(`/v1/projects/${response.body.id}/spec`)
        .set('Authorization', `Bearer ${workspaceToken}`)
        .expect(200);

      expect(specResponse.body.format).toBe('yaml');
      expect(specResponse.body.content).toContain('openapi: 3.0.3');
      expect(specResponse.body.content).toContain(
        'title: Customer Management API',
      );
    });
  });

  describe('Errors', () => {
    it('should reject requests without a workspace token', async () => {
      await request(app.getHttpServer())
        .post('/v1/projects')
        .send({
          title: 'Customer Management API',
          projectType: 'rest',
          specVersion: '3.0.3',
        })
        .expect(401);
    });

    it('should reject AsyncAPI creation for now', async () => {
      const response = await request(app.getHttpServer())
        .post('/v1/projects')
        .set('Authorization', `Bearer ${workspaceToken}`)
        .send({
          title: 'Event Project',
          projectType: 'asyncapi',
          specVersion: '3.0.3',
        })
        .expect(400);

      expect(response.body.message).toContain(
        'Project type is not available yet',
      );
    });

    it('should fail when the same name, spec version, and document version already exist', async () => {
      const payload = {
        title: 'Customer Management API',
        projectType: 'rest',
        specVersion: '3.0.3',
      };

      await request(app.getHttpServer())
        .post('/v1/projects')
        .set('Authorization', `Bearer ${workspaceToken}`)
        .send(payload)
        .expect(201);

      const response = await request(app.getHttpServer())
        .post('/v1/projects')
        .set('Authorization', `Bearer ${workspaceToken}`)
        .send(payload)
        .expect(409);

      expect(response.body.message).toBe(
        'A project with this name, spec version, and document version already exists.',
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
