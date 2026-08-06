import request from 'supertest';

import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';

import { resetDb } from '@infrastructure/database/drizzle.client';

import { loginAsAdmin } from '../../support/auth-e2e';
import { createE2EApp } from '../../support/create-e2e-app';
import { TestDatabaseManager } from '../../support/test-database-manager';

describe('[E2E] GET /v1/workspaces - list workspaces', () => {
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

  describe('Success', () => {
    it('should return an empty list when no workspace exists', async () => {
      const response = await request(app.getHttpServer())
        .get('/v1/workspaces')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body).toEqual({
        items: [],
        page: 1,
        limit: 20,
        hasNext: false,
      });
    });

    it('should return created workspaces with pagination metadata', async () => {
      const firstWorkspacePayload = {
        name: 'Workspace E2E One',
        email: 'workspace-e2e-one@apiora.studio',
        password: 'super-secret-password',
      };
      const secondWorkspacePayload = {
        name: 'Workspace E2E Two',
        email: 'workspace-e2e-two@apiora.studio',
        password: 'super-secret-password',
      };

      await request(app.getHttpServer())
        .post('/v1/workspaces')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(firstWorkspacePayload)
        .expect(201);
      await request(app.getHttpServer())
        .post('/v1/workspaces')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(secondWorkspacePayload)
        .expect(201);

      const response = await request(app.getHttpServer())
        .get('/v1/workspaces')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(Array.isArray(response.body.items)).toBe(true);
      expect(response.body.items).toHaveLength(2);
      expect(response.body.page).toBe(1);
      expect(response.body.limit).toBe(20);
      expect(response.body.hasNext).toBe(false);
      expect(response.body.items[0].id).toBeDefined();
      expect(response.body.items[0].name).toBeDefined();
      expect(response.body.items[0].slug).toBeDefined();
      expect(response.body.items[0].email).toBeDefined();
      expect(response.body.items[0].status).toBe('active');
      expect(response.body.items[0].createdAt).toBeDefined();
      expect(response.body.items[0].updatedAt).toBeDefined();
      expect(response.body.items[0].passwordHash).toBeUndefined();
      expect(
        response.body.items.map(
          (workspace: { slug: string }) => workspace.slug,
        ),
      ).toEqual(
        expect.arrayContaining(['workspace-e2e-one', 'workspace-e2e-two']),
      );
    });

    it('should paginate the workspace list with page and limit', async () => {
      const payloads = [
        {
          name: 'Workspace E2E One',
          email: 'workspace-e2e-one@apiora.studio',
          password: 'super-secret-password',
        },
        {
          name: 'Workspace E2E Two',
          email: 'workspace-e2e-two@apiora.studio',
          password: 'super-secret-password',
        },
        {
          name: 'Workspace E2E Three',
          email: 'workspace-e2e-three@apiora.studio',
          password: 'super-secret-password',
        },
      ];

      for (const payload of payloads) {
        await request(app.getHttpServer())
          .post('/v1/workspaces')
          .set('Authorization', `Bearer ${adminToken}`)
          .send(payload)
          .expect(201);
      }

      const response = await request(app.getHttpServer())
        .get('/v1/workspaces?page=1&limit=2')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body.page).toBe(1);
      expect(response.body.limit).toBe(2);
      expect(response.body.items).toHaveLength(2);
      expect(response.body.hasNext).toBe(true);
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
