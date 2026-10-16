/**
 * k6 load test: concurrent PUT /spec + poll GET /lint (Spectral pressure).
 *
 * Prerequisites:
 *   - stack up with compose.loadtest.yaml (prod-like CPU/RAM)
 *   - brew install k6
 *   - a workspace user (EMAIL / PASSWORD)
 *
 * Example:
 *   k6 run \
 *     -e BASE_URL=http://127.0.0.1:3000 \
 *     -e EMAIL='workspace@example.com' \
 *     -e PASSWORD='secret' \
 *     scripts/k6/lint-load.js
 *
 * Optional:
 *   -e PROJECT_ID=…   (reuse an existing project instead of creating one)
 *   -e VUS=10 -e DURATION=3m -e LINT_TIMEOUT_MS=120000
 */

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';

const BASE_URL = (__ENV.BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const EMAIL = __ENV.EMAIL || '';
const PASSWORD = __ENV.PASSWORD || '';
const PROJECT_ID = __ENV.PROJECT_ID || '';
const VUS = Number(__ENV.VUS || 10);
const DURATION = __ENV.DURATION || '3m';
const LINT_TIMEOUT_MS = Number(__ENV.LINT_TIMEOUT_MS || 120_000);

const lintReadyMs = new Trend('lint_ready_ms', true);
const lintTimeouts = new Counter('lint_timeouts');
const putSpecErrors = new Counter('put_spec_errors');

export const options = {
  vus: VUS,
  duration: DURATION,
  thresholds: {
    http_req_failed: ['rate<0.05'],
    http_req_duration: ['p(95)<15000'],
    lint_timeouts: ['count<5'],
  },
};

function authHeaders(token) {
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

function login() {
  const res = http.post(
    `${BASE_URL}/v1/auth/login`,
    JSON.stringify({ email: EMAIL, password: PASSWORD }),
    { headers: { 'Content-Type': 'application/json' }, tags: { name: 'auth_login' } },
  );
  check(res, {
    'login status 200': (r) => r.status === 200,
    'login returns token': (r) => Boolean(r.json('token')),
  });
  return res.json('token');
}

function createProject(token) {
  const title = `k6-load-${Date.now()}`;
  const res = http.post(
    `${BASE_URL}/v1/projects`,
    JSON.stringify({
      title,
      projectType: 'rest',
      specVersion: '3.0.3',
    }),
    { headers: authHeaders(token), tags: { name: 'create_project' } },
  );
  check(res, {
    'create project status 201': (r) => r.status === 201,
    'create project returns id': (r) => Boolean(r.json('id')),
  });
  const projectId = res.json('id');
  if (!projectId) {
    throw new Error(`Create project failed (${res.status}): ${res.body}`);
  }
  console.log(`Created project ${projectId} (${title})`);
  return projectId;
}

function buildSpecYaml(revision) {
  return [
    'openapi: 3.0.3',
    'info:',
    `  title: k6 Load Spec ${revision}`,
    `  version: "1.0.${revision}"`,
    'paths:',
    `  /k6/items/${revision}:`,
    '    get:',
    '      operationId: getK6Item',
    '      summary: k6 probe',
    '      responses:',
    "        '200':",
    '          description: OK',
    '',
  ].join('\n');
}

function putSpec(token, projectId, revision) {
  const res = http.put(
    `${BASE_URL}/v1/projects/${projectId}/spec`,
    JSON.stringify({ content: buildSpecYaml(revision) }),
    { headers: authHeaders(token), tags: { name: 'put_spec' } },
  );
  const ok = check(res, {
    'put spec status 200': (r) => r.status === 200,
  });
  if (!ok) {
    putSpecErrors.add(1);
  }
  return ok;
}

function pollLintReady(token, projectId, startedAt) {
  const deadline = Date.now() + LINT_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const res = http.get(`${BASE_URL}/v1/projects/${projectId}/lint`, {
      headers: authHeaders(token),
      tags: { name: 'get_lint' },
    });
    check(res, {
      'get lint status 200': (r) => r.status === 200,
    });
    if (res.status === 200) {
      const lintedAt = res.json('lintedAt');
      if (typeof lintedAt === 'string' && lintedAt.length > 0) {
        const t = Date.parse(lintedAt);
        if (!Number.isNaN(t) && t >= startedAt - 2000) {
          lintReadyMs.add(Date.now() - startedAt);
          return true;
        }
      }
    }
    sleep(0.5);
  }
  lintTimeouts.add(1);
  return false;
}

export function setup() {
  if (!EMAIL || !PASSWORD) {
    throw new Error('Set EMAIL and PASSWORD env vars (see scripts/k6/README.md).');
  }
  const token = login();
  if (!token) {
    throw new Error('Login failed; cannot start load test.');
  }
  const projectId = PROJECT_ID || createProject(token);
  return { token, projectId };
}

export default function (data) {
  const revision = `${__VU}-${__ITER}-${Date.now()}`;
  const startedAt = Date.now();
  const putOk = putSpec(data.token, data.projectId, revision);
  if (putOk) {
    pollLintReady(data.token, data.projectId, startedAt);
  }
  sleep(1);
}
