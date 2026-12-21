import { randomUUID } from 'node:crypto';

import request from 'supertest';

import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';

import { getDb, resetDb } from '@infrastructure/database/drizzle.client';
import {
  lintJobsTable,
  projectSpecRevisionsTable,
  projectsTable,
  rulesetPromotionsTable,
} from '@infrastructure/database/schema';
import { ProjectSpecRevisionService } from '@modules/project/domain/services/project-spec-revision.service';

import {
  createWorkspaceAsAdmin,
  loginAsAdmin,
  loginAsWorkspace,
} from '../../support/auth-e2e';
import { createE2EApp } from '../../support/create-e2e-app';
import {
  importReplaceProject,
  putProjectSpec,
} from '../../support/spec-save-e2e';
import { TestDatabaseManager } from '../../support/test-database-manager';

const YAML =
  'openapi: 3.1.0\ninfo: {title: Recovery, version: "1"}\npaths: {}\n';
const oversized = YAML + '#\n'.repeat(19_998);

describe('[E2E] OpenAPI admission and recovery', () => {
  let app: INestApplication<App>;
  let workspaceId: string;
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
    workspaceId = workspace.id;
    workspaceToken = await loginAsWorkspace(
      app,
      workspace.email,
      workspace.password,
    );
  });

  function create(content: string) {
    return request(app.getHttpServer())
      .post('/v1/projects/import')
      .set('Authorization', 'Bearer ' + workspaceToken)
      .send({ content });
  }

  async function state() {
    const db = getDb();
    return Promise.all([
      db.select().from(projectsTable),
      db.select().from(projectSpecRevisionsTable),
      db.select().from(lintJobsTable),
      db.select().from(rulesetPromotionsTable),
    ]);
  }

  it('rejects overflow introduced by generated YAML or replacement titles', async () => {
    const title = 'z'.repeat(500_001);
    const empty = await state();
    await request(app.getHttpServer())
      .post('/v1/projects')
      .set('Authorization', 'Bearer ' + workspaceToken)
      .send({ title, projectType: 'rest', specVersion: '3.1.0' })
      .expect(400);
    expect(await state()).toEqual(empty);

    const projectId: string = (await create(YAML).expect(201)).body.id;
    const before = await state();
    const current = await request(app.getHttpServer())
      .get('/v1/projects/' + projectId + '/spec')
      .set('Authorization', 'Bearer ' + workspaceToken)
      .expect(200);
    await request(app.getHttpServer())
      .post('/v1/projects/import')
      .set('Authorization', 'Bearer ' + workspaceToken)
      .set('If-Match', current.headers.etag)
      .send({ projectId, title, content: YAML, saveRequestId: randomUUID() })
      .expect(400);
    expect(await state()).toEqual(before);
    expect(
      (await putProjectSpec(app, workspaceToken, projectId, YAML + '# retry\n'))
        .status,
    ).toBe(200);
  });

  it('rejects raw overflow and compact JSON expanding past the ceiling before creation', async () => {
    const before = await state();
    for (const content of [
      oversized,
      YAML.padEnd(500_001, ' '),
      JSON.stringify({
        openapi: '3.1.0',
        info: { title: 'Recovery', version: '1' },
        paths: {},
        'x-items': Array(20_000).fill(1),
      }),
    ]) {
      await create(content).expect(400);
      expect(await state()).toEqual(before);
    }
    await create(YAML).expect(201);
  });

  it.each(['save', 'replace'])(
    'reads the entire legacy revision, refuses overflow and permits a compliant %s',
    async (mode) => {
      const projectId: string = (await create(YAML).expect(201)).body.id;
      await app.get(ProjectSpecRevisionService).save({
        workspaceId,
        projectId,
        expectedRevision: 1n,
        saveRequestId: randomUUID(),
        content: oversized,
      });

      const read = () =>
        request(app.getHttpServer())
          .get('/v1/projects/' + projectId + '/spec')
          .set('Authorization', 'Bearer ' + workspaceToken)
          .expect(200);
      const previous = await read();
      expect(previous.body.content).toBe(oversized);
      const before = await state();
      const write = mode === 'save' ? putProjectSpec : importReplaceProject;
      for (const content of [oversized, YAML.padEnd(500_001, ' ')]) {
        expect(
          (await write(app, workspaceToken, projectId, content)).status,
        ).toBe(400);
        expect((await read()).body).toEqual(previous.body);
        expect(await state()).toEqual(before);
      }
      expect((await write(app, workspaceToken, projectId, YAML)).status).toBe(
        200,
      );
      expect((await read()).body).toMatchObject({
        specRevision: '3',
        content: YAML,
      });
      await request(app.getHttpServer())
        .put('/v1/projects/' + projectId + '/spec')
        .set('Authorization', 'Bearer ' + workspaceToken)
        .set('If-Match', previous.headers.etag)
        .send({ content: YAML, saveRequestId: randomUUID() })
        .expect(412);
    },
  );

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
