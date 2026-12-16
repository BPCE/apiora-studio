import { randomUUID } from 'node:crypto';

import request from 'supertest';

import type { INestApplication } from '@nestjs/common';
import type { Response } from 'supertest';
import type { App } from 'supertest/types';

/** PUT /spec with the required If-Match + saveRequestId contract. */
export async function putProjectSpec(
  app: INestApplication<App>,
  token: string,
  projectId: string,
  content: string,
): Promise<Response> {
  const current = await request(app.getHttpServer())
    .get(`/v1/projects/${projectId}/spec`)
    .set('Authorization', `Bearer ${token}`)
    .expect(200);

  const etag = current.headers.etag as string | undefined;

  if (!etag) {
    throw new Error(`Missing ETag on GET /projects/${projectId}/spec`);
  }

  return request(app.getHttpServer())
    .put(`/v1/projects/${projectId}/spec`)
    .set('Authorization', `Bearer ${token}`)
    .set('If-Match', etag)
    .send({ content, saveRequestId: randomUUID() });
}

/** POST /import replace with the required If-Match + saveRequestId contract. */
export async function importReplaceProject(
  app: INestApplication<App>,
  token: string,
  projectId: string,
  content: string,
): Promise<Response> {
  const current = await request(app.getHttpServer())
    .get(`/v1/projects/${projectId}/spec`)
    .set('Authorization', `Bearer ${token}`)
    .expect(200);

  const etag = current.headers.etag as string | undefined;

  if (!etag) {
    throw new Error(`Missing ETag on GET /projects/${projectId}/spec`);
  }

  return request(app.getHttpServer())
    .post('/v1/projects/import')
    .set('Authorization', `Bearer ${token}`)
    .set('If-Match', etag)
    .send({ projectId, content, saveRequestId: randomUUID() });
}
