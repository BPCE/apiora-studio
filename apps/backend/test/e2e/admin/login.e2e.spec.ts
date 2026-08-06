import request from 'supertest';

import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';

import { resetDb } from '@infrastructure/database/drizzle.client';

import { createE2EApp } from '../../support/create-e2e-app';
import { TestDatabaseManager } from '../../support/test-database-manager';

// Matches global-setup.ts ADMIN_PASSWORD_HASH = bcrypt('admin-test-password').
const VALID_ADMIN_EMAIL = 'admin@apiora.studio';
const VALID_ADMIN_PASSWORD = 'admin-test-password';

describe('[E2E] POST /v1/admin/auth/login', () => {
  let app: INestApplication<App>;
  const testDatabaseManager = new TestDatabaseManager();

  beforeAll(async () => {
    const databaseUrl = await testDatabaseManager.start();
    process.env.DATABASE_URL = databaseUrl;
  }, 120000);

  beforeEach(async () => {
    await testDatabaseManager.clean();
    await resetDb();
    app = await createE2EApp();
  });

  describe('200 Success', () => {
    it('should return only a JWT when admin credentials are valid', async () => {
      const response = await request(app.getHttpServer())
        .post('/v1/admin/auth/login')
        .send({
          email: VALID_ADMIN_EMAIL,
          password: VALID_ADMIN_PASSWORD,
        })
        .expect(200);

      expect(typeof response.body.token).toBe('string');
      expect(response.body.token.split('.')).toHaveLength(3);
      expect(Object.keys(response.body)).toEqual(['token']);
    });

    it('should be case-insensitive on the admin email', async () => {
      await request(app.getHttpServer())
        .post('/v1/admin/auth/login')
        .send({
          email: VALID_ADMIN_EMAIL.toUpperCase(),
          password: VALID_ADMIN_PASSWORD,
        })
        .expect(200);
    });
  });

  describe('401 Unauthorized', () => {
    it('should reject an unknown email with the generic message', async () => {
      const response = await request(app.getHttpServer())
        .post('/v1/admin/auth/login')
        .send({
          email: 'someone-else@apiora.studio',
          password: VALID_ADMIN_PASSWORD,
        })
        .expect(401);

      expect(response.body.message).toBe('Invalid admin credentials');
    });

    it('should reject a wrong password with the same generic message', async () => {
      const response = await request(app.getHttpServer())
        .post('/v1/admin/auth/login')
        .send({
          email: VALID_ADMIN_EMAIL,
          password: 'wrong-password',
        })
        .expect(401);

      expect(response.body.message).toBe('Invalid admin credentials');
    });
  });

  describe('400 Bad Request (DTO validation)', () => {
    it('should reject a payload missing the password', async () => {
      await request(app.getHttpServer())
        .post('/v1/admin/auth/login')
        .send({ email: VALID_ADMIN_EMAIL })
        .expect(400);
    });

    it('should reject a payload missing the email', async () => {
      await request(app.getHttpServer())
        .post('/v1/admin/auth/login')
        .send({ password: VALID_ADMIN_PASSWORD })
        .expect(400);
    });

    it('should reject an invalid email format', async () => {
      await request(app.getHttpServer())
        .post('/v1/admin/auth/login')
        .send({ email: 'not-an-email', password: VALID_ADMIN_PASSWORD })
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
