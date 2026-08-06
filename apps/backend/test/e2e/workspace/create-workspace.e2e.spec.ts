import request from 'supertest';

import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';

import { resetDb } from '@infrastructure/database/drizzle.client';

import { loginAsAdmin } from '../../support/auth-e2e';
import { createE2EApp } from '../../support/create-e2e-app';
import { TestDatabaseManager } from '../../support/test-database-manager';

const validPayload = () => ({
  name: 'Workspace E2E',
  email: 'workspace-e2e@apiora.studio',
  password: 'super-secret-password',
});

describe('[E2E] POST /v1/workspaces - create workspace', () => {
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

  describe('201 Success', () => {
    it('should create a workspace in postgres without leaking the password hash', async () => {
      const payload = validPayload();

      const response = await request(app.getHttpServer())
        .post('/v1/workspaces')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(payload)
        .expect(201);

      expect(response.body.id).toBeDefined();
      expect(response.body.name).toBe(payload.name);
      expect(response.body.slug).toBe('workspace-e2e');
      expect(response.body.email).toBe(payload.email);
      expect(response.body.status).toBe('active');
      expect(response.body.createdAt).toBeDefined();
      expect(response.body.updatedAt).toBeDefined();
      // Critical: a hashed credential must never appear on the response body.
      expect(response.body.password).toBeUndefined();
      expect(response.body.passwordHash).toBeUndefined();
    });
  });

  describe('Errors', () => {
    describe('401 Unauthorized', () => {
      it('should reject a request without an admin token', async () => {
        await request(app.getHttpServer())
          .post('/v1/workspaces')
          .send(validPayload())
          .expect(401);
      });
    });

    describe('400 Bad Request (DTO validation)', () => {
      it('should reject a payload missing the password', async () => {
        const response = await request(app.getHttpServer())
          .post('/v1/workspaces')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({
            name: 'Workspace E2E',
            email: 'workspace-e2e@apiora.studio',
          })
          .expect(400);

        expect(response.body.statusCode).toBe(400);
      });

      it('should reject a password shorter than 8 characters', async () => {
        const response = await request(app.getHttpServer())
          .post('/v1/workspaces')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({
            name: 'Workspace E2E',
            email: 'workspace-e2e@apiora.studio',
            password: 'short',
          })
          .expect(400);

        expect(JSON.stringify(response.body.message)).toContain(
          'Password must be at least 8 characters long',
        );
      });

      it('should reject an invalid email format', async () => {
        await request(app.getHttpServer())
          .post('/v1/workspaces')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({
            name: 'Workspace E2E',
            email: 'not-an-email',
            password: 'super-secret-password',
          })
          .expect(400);
      });

      it('should reject unknown extra fields (whitelist: forbidNonWhitelisted)', async () => {
        await request(app.getHttpServer())
          .post('/v1/workspaces')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({
            ...validPayload(),
            unexpectedField: 'rogue-value',
          })
          .expect(400);
      });
    });

    describe('409 Conflict', () => {
      it('should fail when workspace name already exists', async () => {
        const payload = validPayload();

        await request(app.getHttpServer())
          .post('/v1/workspaces')
          .set('Authorization', `Bearer ${adminToken}`)
          .send(payload)
          .expect(201);

        const secondCreateResponse = await request(app.getHttpServer())
          .post('/v1/workspaces')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ ...payload, email: 'other@apiora.studio' })
          .expect(409);

        expect(secondCreateResponse.body.statusCode).toBe(409);
        expect(secondCreateResponse.body.message).toContain(
          'Workspace name already exists',
        );
      });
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
