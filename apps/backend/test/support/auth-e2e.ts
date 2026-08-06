import request from 'supertest';

import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';

const ADMIN_EMAIL = 'admin@apiora.studio';
const ADMIN_PASSWORD = 'admin-test-password';

export const loginAsAdmin = async (
  app: INestApplication<App>,
): Promise<string> => {
  const response = await request(app.getHttpServer())
    .post('/v1/admin/auth/login')
    .send({
      email: ADMIN_EMAIL,
      password: ADMIN_PASSWORD,
    })
    .expect(200);

  return response.body.token as string;
};

export const createWorkspaceAsAdmin = async (
  app: INestApplication<App>,
  adminToken: string,
  override: {
    name?: string;
    email?: string;
    password?: string;
  } = {},
): Promise<{ id: string; email: string; password: string }> => {
  const payload = {
    name: override.name ?? 'Project Workspace E2E',
    email: override.email ?? 'project-workspace@apiora.studio',
    password: override.password ?? 'workspace-password',
  };

  const response = await request(app.getHttpServer())
    .post('/v1/workspaces')
    .set('Authorization', `Bearer ${adminToken}`)
    .send(payload)
    .expect(201);

  return {
    id: response.body.id as string,
    email: payload.email,
    password: payload.password,
  };
};

export const loginAsWorkspace = async (
  app: INestApplication<App>,
  email: string,
  password: string,
): Promise<string> => {
  const response = await request(app.getHttpServer())
    .post('/v1/auth/login')
    .send({ email, password })
    .expect(200);

  return response.body.token as string;
};
