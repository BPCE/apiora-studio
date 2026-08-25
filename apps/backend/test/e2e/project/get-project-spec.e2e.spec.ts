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

describe('[E2E] GET /v1/projects/:id/spec - read project spec', () => {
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

  const createProject = async (): Promise<string> => {
    const response = await request(app.getHttpServer())
      .post('/v1/projects')
      .set('Authorization', `Bearer ${workspaceToken}`)
      .send({
        title: 'Customer Management API',
        projectType: 'rest',
        specVersion: '3.0.3',
      })
      .expect(201);

    return response.body.id as string;
  };

  describe('Success', () => {
    it('returns the JSON envelope by default and for Angular Accept', async () => {
      const projectId = await createProject();

      const defaultResponse = await request(app.getHttpServer())
        .get(`/v1/projects/${projectId}/spec`)
        .set('Authorization', `Bearer ${workspaceToken}`)
        .expect(200);

      expect(defaultResponse.body.format).toBe('yaml');
      expect(defaultResponse.body.content).toContain('openapi: 3.0.3');
      expect(defaultResponse.headers['content-type']).toMatch(/json/);

      const angularResponse = await request(app.getHttpServer())
        .get(`/v1/projects/${projectId}/spec`)
        .set('Authorization', `Bearer ${workspaceToken}`)
        .set('Accept', 'application/json, text/plain, */*')
        .expect(200);

      expect(angularResponse.body.format).toBe('yaml');
      expect(angularResponse.body.content).toContain(
        'title: Customer Management API',
      );
    });

    it('returns raw YAML when Accept prefers yaml', async () => {
      const projectId = await createProject();

      const response = await request(app.getHttpServer())
        .get(`/v1/projects/${projectId}/spec`)
        .set('Authorization', `Bearer ${workspaceToken}`)
        .set('Accept', 'text/yaml')
        .expect(200);

      expect(response.headers['content-type']).toMatch(/yaml/);
      expect(response.headers['vary']).toMatch(/Accept/i);
      expect(response.text).toContain('openapi: 3.0.3');
      expect(response.text.trimStart().startsWith('openapi:')).toBe(true);
      expect(response.text).not.toContain('"format"');
    });

    it('keeps the JSON envelope for format=json even with Accept yaml', async () => {
      const projectId = await createProject();

      const response = await request(app.getHttpServer())
        .get(`/v1/projects/${projectId}/spec`)
        .query({ format: 'json' })
        .set('Authorization', `Bearer ${workspaceToken}`)
        .set('Accept', 'text/yaml')
        .expect(200);

      expect(response.headers['content-type']).toMatch(/json/);
      expect(response.body.format).toBe('json');
      expect(response.body.content).toContain('"openapi"');
    });
  });

  describe('Errors', () => {
    it('should return not found for an unknown project', async () => {
      await request(app.getHttpServer())
        .get('/v1/projects/0b1982ec-37d5-44dc-9f15-fc09f29d6c5f/spec')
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
