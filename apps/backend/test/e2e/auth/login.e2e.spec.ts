import request from 'supertest';

import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';

import { resetDb } from '@infrastructure/database/drizzle.client';

import { loginAsAdmin } from '../../support/auth-e2e';
import { createE2EApp } from '../../support/create-e2e-app';
import { TestDatabaseManager } from '../../support/test-database-manager';

const workspacePayload = {
  name: 'Auth E2E Workspace',
  email: 'auth-e2e@apiora.studio',
  password: 'super-secret-password',
};

const seedWorkspace = async (
  app: INestApplication<App>,
  adminToken: string,
): Promise<void> => {
  await request(app.getHttpServer())
    .post('/v1/workspaces')
    .set('Authorization', `Bearer ${adminToken}`)
    .send(workspacePayload)
    .expect(201);
};

describe('[E2E] POST /v1/auth/login', () => {
  let app: INestApplication<App>;
  let adminToken: string;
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
  });

  describe('200 Success', () => {
    it('should return only a JWT when credentials are valid', async () => {
      await seedWorkspace(app, adminToken);

      const response = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({
          email: workspacePayload.email,
          password: workspacePayload.password,
        })
        .expect(200);

      expect(typeof response.body.token).toBe('string');
      // JWT has three dot-separated segments.
      expect(response.body.token.split('.')).toHaveLength(3);

      // The response is intentionally minimal: workspace details belong in the token claims
      // or in a dedicated /workspaces/me endpoint, not in the auth response.
      expect(Object.keys(response.body)).toEqual(['token']);
    });

    it('should be case-insensitive on the email (lowercased in the use case)', async () => {
      await seedWorkspace(app, adminToken);

      await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({
          email: workspacePayload.email.toUpperCase(),
          password: workspacePayload.password,
        })
        .expect(200);
    });
  });

  describe('401 Unauthorized', () => {
    it('should reject an unknown email without leaking which field was wrong', async () => {
      await seedWorkspace(app, adminToken);

      const response = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({
          email: 'ghost@apiora.studio',
          password: workspacePayload.password,
        })
        .expect(401);

      expect(response.body.statusCode).toBe(401);
      expect(response.body.message).toBe('Invalid email or password');
    });

    it('should reject a wrong password with the same generic message', async () => {
      await seedWorkspace(app, adminToken);

      const response = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({
          email: workspacePayload.email,
          password: 'wrong-password',
        })
        .expect(401);

      expect(response.body.statusCode).toBe(401);
      expect(response.body.message).toBe('Invalid email or password');
    });
  });

  describe('400 Bad Request (DTO validation)', () => {
    it('should reject a payload missing the password', async () => {
      await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ email: workspacePayload.email })
        .expect(400);
    });

    it('should reject a payload missing the email', async () => {
      await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ password: workspacePayload.password })
        .expect(400);
    });

    it('should reject an invalid email format', async () => {
      await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ email: 'not-an-email', password: workspacePayload.password })
        .expect(400);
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
