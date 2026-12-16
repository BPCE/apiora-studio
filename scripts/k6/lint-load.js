// Only run through run-local.mts: no user projects, credentials or remote endpoints.
import http from "k6/http";
import execution from "k6/execution";
import { check, sleep } from "k6";
import crypto from "k6/crypto";
import { Counter, Rate, Trend } from "k6/metrics";

const BASE = __ENV.BENCHMARK_BASE_URL;
const SQL = __ENV.BENCHMARK_SQL_URL;
const VUS = Number(__ENV.VUS || 1);
const TIMEOUT = Number(__ENV.LINT_TIMEOUT_MS || 120000);
const large = __ENV.SPEC_FILE ? open(__ENV.SPEC_FILE) : null;
const small = __ENV.SPEC_SMALL_FILE ? open(__ENV.SPEC_SMALL_FILE) : null;
const mixed = __ENV.DATASET === "mixed";
const burst = __ENV.BURST === "true";
if (
  burst &&
  (VUS !== 20 || !mixed || __ENV.DURATION || Number(__ENV.ITERATIONS) !== 1)
)
  throw new Error(
    "Burst requires 20 VUs, mixed data, one iteration and no duration",
  );
const dataset = () =>
  mixed ? (__VU % 5 === 0 ? "10k" : "1k") : large ? "large" : "small";
if (
  __ENV.PROJECT_ID ||
  !/^http:\/\/127\.0\.0\.1:\d+$/.test(BASE || "") ||
  !/^http:\/\/127\.0\.0\.1:\d+$/.test(SQL || "") ||
  !__ENV.BENCHMARK_TOKEN
) {
  throw new Error(
    "Use pnpm k6:local; existing projects and external endpoints are forbidden",
  );
}
if (
  ![1, 2, 5, 10, 20, 50].includes(VUS) ||
  (VUS === 10 && __ENV.ALLOW_10_VUS !== "true") ||
  (VUS === 20 && __ENV.ALLOW_20_VUS !== "true") ||
  (VUS === 50 && __ENV.ALLOW_50_VUS !== "true")
) {
  throw new Error("Invalid VUS or 10/20/50 VUs not explicitly approved");
}
const putMs = new Trend("put_spec_ms", true);
const readyMs = new Trend("save_to_result_ms", true);
const queueMs = new Trend("postgres_queue_ms", true);
const processingMs = new Trend("claim_to_result_ms", true);
const observedMs = new Trend("save_to_sql_observed_ms", true);
const summaryMs = new Trend("lint_summary_ms", true);
const summaryBytes = new Trend("lint_summary_bytes");
const pageMs = new Trend("lint_first_page_ms", true);
const pageBytes = new Trend("lint_first_page_bytes");
const verificationMs = new Trend("diagnostics_verification_ms", true);
const accepted = new Counter("saves_accepted");
const completed = new Counter("piscina_jobs_complete");
const errors = new Rate("save_error_rate");
const retries = new Counter("save_retries");
const retryRate = new Rate("save_retry_rate");
const jobRetries = new Counter("job_retries");
const timeouts = new Counter("lint_timeouts");
const replays = new Counter("idempotent_replays");
const statuses = new Counter("job_outcomes");
export const options = {
  setupTimeout: burst
    ? "420s"
    : VUS === 50
      ? "660s"
      : VUS === 20
        ? "300s"
        : "180s",
  scenarios: {
    saves: __ENV.DURATION
      ? {
          executor: "constant-vus",
          vus: VUS,
          duration: __ENV.DURATION,
          gracefulStop: "130s",
        }
      : {
          executor: "per-vu-iterations",
          vus: VUS,
          iterations: Number(__ENV.ITERATIONS || 3),
          maxDuration: "10m",
        },
  },
  summaryTrendStats: ["min", "med", "p(50)", "p(95)", "p(99)", "max"],
  thresholds: {
    ...Object.fromEntries(
      [
        "list_projects",
        "get_project",
        "get_spec",
        "put_spec",
        "get_lint",
        "lint_first_page",
        "lint_second_page",
        "save_replay",
      ].map((name) => [`http_req_duration{name:${name}}`, []]),
    ),
    ...Object.fromEntries(
      ["1k", "10k"].flatMap((size) =>
        [
          "put_spec_ms",
          "save_to_result_ms",
          "postgres_queue_ms",
          "claim_to_result_ms",
          "saves_accepted",
          "piscina_jobs_complete",
        ].map((name) => [`${name}{dataset:${size}}`, []]),
      ),
    ),
    save_error_rate: ["rate==0"],
    lint_timeouts: ["count==0"],
    checks: ["rate==1"],
    saves_accepted: ["count>0"],
    piscina_jobs_complete: ["count>0"],
    put_spec_ms: ["p(95)<2000"],
    save_to_result_ms: ["p(95)<30000"],
  },
};
function uuid() {
  const bytes = new Uint8Array(crypto.randomBytes(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const h = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
function headers() {
  return {
    Authorization: `Bearer ${__ENV.BENCHMARK_AUTH}`,
    "Content-Type": "application/json",
  };
}
function yaml(projectId, iteration, vu = __VU) {
  const description = `benchmark ${__ENV.RUN_ID} vu ${vu} iteration ${iteration}`;
  const source = mixed && vu % 5 !== 0 ? small : large;
  if (source)
    return (
      source.replace(
        "  title: Swagger Petstore Large",
        `  title: k6 large ${projectId}`,
      ) + `\nx-k6-description: ${JSON.stringify(description)}\n`
    );
  return `openapi: 3.0.3\ninfo:\n  title: k6 ${projectId}\n  version: '1.0.0'\n  description: ${JSON.stringify(description)}\npaths:\n  /items:\n    get:\n      operationId: getItems\n      summary: List items\n      responses:\n        '200':\n          description: OK\n`;
}
function must(ok, message) {
  if (!ok) throw new Error(message);
}
export function setup() {
  for (const metric of [
    accepted,
    completed,
    retries,
    jobRetries,
    timeouts,
    replays,
    statuses,
  ])
    metric.add(0);
  const projects = [];
  for (let vu = 1; vu <= VUS; vu++) {
    const res = http.post(
      `${BASE}/v1/projects`,
      JSON.stringify({
        title: `k6-${__ENV.RUN_ID}-${vu}`,
        projectType: "rest",
        specVersion: "3.0.3",
      }),
      { headers: headers(), tags: { name: "create_project" } },
    );
    must(res.status === 201, `Project creation failed: ${res.status}`);
    projects.push(res.json("id"));
  }
  // Drain initial project jobs and durable promotion/creation intents before measuring saves.
  // Otherwise an initial fanout may legitimately supersede the first measured generation.
  waitUntilReady();
  if (!burst) return { projects };

  // Store and lint the full baseline contracts before releasing the measured writes.
  const burstSaves = projects.map((projectId, index) => {
    const spec = http.get(`${BASE}/v1/projects/${projectId}/spec`, {
      headers: headers(),
      tags: { name: "prepare" },
    });
    must(spec.status === 200, "Cannot read baseline ETag");
    const baselineContent = yaml(projectId, -1, index + 1);
    const baselineRequestId = uuid();
    const baseline = http.put(
      `${BASE}/v1/projects/${projectId}/spec`,
      JSON.stringify({
        content: baselineContent,
        saveRequestId: baselineRequestId,
      }),
      {
        headers: {
          ...headers(),
          "If-Match": spec.headers.Etag || spec.headers.ETag,
        },
        tags: { name: "prepare" },
      },
    );
    must(
      spec.status === 200 && baseline.status === 200,
      "Baseline snapshot preparation failed",
    );
    const content = yaml(projectId, 0, index + 1);
    const requestId = uuid();
    return {
      projectId,
      baselineRequestId,
      baselineHash: crypto.sha256(baselineContent, "hex"),
      etag: baseline.json("etag"),
      requestId,
      hash: crypto.sha256(content, "hex"),
      body: JSON.stringify({ content, saveRequestId: requestId }),
    };
  });
  waitUntilReady();
  for (const prepared of burstSaves) {
    const result = http.get(
      `${SQL}/result?projectId=${prepared.projectId}&requestId=${prepared.baselineRequestId}`,
      {
        headers: { Authorization: `Bearer ${__ENV.BENCHMARK_TOKEN}` },
        tags: { name: "prepare" },
      },
    );
    const job = result.json();
    must(
      result.status === 200 &&
        job.status === "succeeded" &&
        job.result_quality === "complete" &&
        job.publication_mode === "primary" &&
        job.published_job_id === job.id &&
        job.requested_job_id === job.id &&
        job.content_hash === prepared.baselineHash &&
        job.bundle_hash === __ENV.BUNDLE_HASH &&
        job.engine_id === __ENV.ENGINE_ID,
      "Prepared snapshot has no matching complete primary publication",
    );
  }
  const ready = waitUntilReady(true);
  return { projects, burstSaves, burstStartAt: ready.startAt };
}
function waitUntilReady(measure = false) {
  // Fifty project intents need multiple passes of the existing five-second relint scheduler.
  const deadline =
    Date.now() + (VUS === 50 ? 630000 : VUS === 20 ? 270000 : 150000);
  while (Date.now() < deadline) {
    const ready = http.get(`${SQL}/ready${measure ? "?measure=true" : ""}`, {
      headers: { Authorization: `Bearer ${__ENV.BENCHMARK_TOKEN}` },
      tags: { name: "prepare" },
    });
    must(ready.status === 200, "Preparation SQL read failed");
    if (ready.json("ready")) return ready.json();
    sleep(0.5);
  }
  throw new Error("Initial jobs/promotions did not drain before benchmark");
}
let project;
let etag;
let observationStopped = false;
export default function (data) {
  if (observationStopped) {
    sleep(1);
    return;
  }
  try {
    if (!project) {
      project = data.projects[__VU - 1];
      must(!!project, "No synthetic project assigned to this VU");
    }
    const prepared = data.burstSaves?.[__VU - 1];
    const tags = { dataset: dataset() };
    if (!burst && __ENV.THINK_TIME === "true") {
      const listing = http.get(`${BASE}/v1/projects?limit=20`, {
        headers: headers(),
        tags: { name: "list_projects", ...tags },
      });
      must(listing.status === 200, "Cannot browse projects");
      const metadata = http.get(`${BASE}/v1/projects/${project}`, {
        headers: headers(),
        tags: { name: "get_project", ...tags },
      });
      must(
        metadata.status === 200 && metadata.json("id") === project,
        "Cannot consult assigned project",
      );
    }
    if (!burst) {
      const spec = http.get(`${BASE}/v1/projects/${project}/spec`, {
        headers: headers(),
        tags: { name: "get_spec", dataset: dataset() },
      });
      must(spec.status === 200, "Cannot get initial ETag");
      etag = spec.headers.Etag || spec.headers.ETag || spec.json("etag");
      must(!!etag, "Initial ETag missing");
    }
    if (!burst && __ENV.THINK_TIME === "true") sleep(2 + ((__VU + __ITER) % 3));
    // A draining iteration may finish reading/thinking after the active window.
    if (__ENV.DURATION && execution.scenario.progress >= 1) return;
    const requestId = prepared?.requestId ?? uuid();
    const content = prepared ? null : yaml(project, __ITER);
    const hash = prepared?.hash ?? crypto.sha256(content, "hex");
    const body =
      prepared?.body ?? JSON.stringify({ content, saveRequestId: requestId });
    if (prepared) etag = prepared.etag;
    const params = {
      headers: { ...headers(), "If-Match": etag },
      tags: { name: "put_spec", dataset: dataset() },
    };
    if (burst) {
      must(
        !!prepared && Number.isFinite(data.burstStartAt),
        "Burst preparation missing",
      );
      sleep(Math.max(0, (data.burstStartAt - Date.now()) / 1000));
    }
    const start = Date.now();
    let res;
    for (let attempt = 0; attempt < 3; attempt++) {
      res = http.put(`${BASE}/v1/projects/${project}/spec`, body, params);
      putMs.add(res.timings.duration, tags);
      const transient =
        res.status === 0 || res.status === 429 || res.status >= 500;
      retryRate.add(transient && attempt < 2);
      if (!transient || attempt === 2) break;
      retries.add(1);
      sleep(0.2 * 2 ** attempt); // Identical bytes, UUID and expected revision on retry.
    }
    must(
      check(res, { "save accepted": (r) => r.status === 200 }),
      `PUT failed: ${res.status}`,
    );
    const ack = res.json();
    must(
      !!ack.etag && !!ack.specRevision && !!ack.lintGeneration,
      "Incomplete save acknowledgement",
    );
    etag = ack.etag;
    const acceptedAt = Date.now();
    accepted.add(1, tags);
    console.log(
      JSON.stringify({
        event: "save-accepted",
        scenarioStartedAt: execution.scenario.startTime,
        projectId: project,
        requestId,
        revision: ack.specRevision,
        generation: ack.lintGeneration,
        snapshotHash: hash,
        startedAt: start,
        acceptedAt,
        dataset: dataset(),
      }),
    );
    if (burst)
      console.log(
        JSON.stringify({
          event: "burst-accepted",
          projectId: project,
          requestId,
          startedAt: start,
          acceptedAt,
        }),
      );
    const query = `projectId=${project}&requestId=${requestId}`;
    let done = false;
    let observedAttempts = 1;
    while (Date.now() - start < TIMEOUT) {
      const result = http.get(`${SQL}/result?${query}`, {
        headers: { Authorization: `Bearer ${__ENV.BENCHMARK_TOKEN}` },
        tags: { name: "sql_result" },
      });
      must(
        result.status === 200,
        `Benchmark SQL read failed: ${result.status}`,
      );
      const job = result.json();
      if (__ENV.THINK_TIME === "true") {
        const status = http.get(`${BASE}/v1/projects/${project}/lint`, {
          headers: headers(),
          tags: { name: "get_lint", ...tags },
        });
        must(
          status.status === 200 && status.json("diagnostics") === undefined,
          "Lightweight polling failed",
        );
      }
      if (job.id) {
        jobRetries.add(Math.max(0, job.attempt_count - observedAttempts));
        observedAttempts = Math.max(observedAttempts, job.attempt_count);
        must(
          job.spec_revision === ack.specRevision &&
            job.generation === ack.lintGeneration &&
            job.content_hash === hash &&
            job.bundle_hash === __ENV.BUNDLE_HASH &&
            job.engine_id === __ENV.ENGINE_ID &&
            job.policy_id === "studio-v1" &&
            job.protocol_version === 1 &&
            job.publication_mode === "primary",
          "Job identity mismatch",
        );
        if (["superseded", "degraded", "failed"].includes(job.status)) {
          statuses.add(1, { mode: job.publication_mode, status: job.status });
          throw new Error(`Job ${job.id}: ${job.status}/${job.result_quality}`);
        }
        if (job.status === "succeeded") {
          must(
            job.result_quality === "complete" &&
              job.published_job_id === job.id &&
              job.published_generation === ack.lintGeneration &&
              job.published_spec_revision === ack.specRevision &&
              job.published_ruleset_version_id === job.ruleset_version_id &&
              job.published_engine_id === job.engine_id &&
              job.published_policy_id === job.policy_id &&
              job.requested_job_id === job.id,
            "Result is not the corresponding current publication",
          );
          observedMs.add(Date.now() - start);
          const verificationStart = Date.now();
          const visible = http.get(`${BASE}/v1/projects/${project}/lint`, {
            headers: headers(),
            tags: { name: "get_lint", dataset: dataset() },
          });
          summaryMs.add(visible.timings.duration);
          summaryBytes.add(visible.body.length);
          const summary = visible.json();
          must(
            visible.status === 200 &&
              summary.status === "succeeded" &&
              summary.quality === "complete" &&
              summary.stale === false &&
              summary.publicationId === job.id &&
              summary.requestedJobId === job.id &&
              summary.requestedGeneration === ack.lintGeneration &&
              summary.diagnostics === undefined &&
              ["error", "warn", "info", "hint"].every(
                (severity) =>
                  summary.summary[severity] === job.expected_summary[severity],
              ) &&
              summary.total ===
                Object.values(job.expected_summary).reduce((a, b) => a + b, 0),
            "Lightweight summary does not match the exact publication/counts",
          );
          const pageUrl = `${BASE}/v1/projects/${project}/lint/diagnostics?publicationId=${job.id}&limit=20`;
          const first = http.get(pageUrl, {
            headers: headers(),
            tags: { name: "lint_first_page", dataset: dataset() },
          });
          pageMs.add(first.timings.duration);
          pageBytes.add(first.body.length);
          // Normalize object key order only. Array order, duplicates and positions must match.
          const canonical = (items) =>
            JSON.stringify(
              items.map((item) =>
                Object.fromEntries(
                  Object.keys(item)
                    .sort()
                    .map((key) => [key, item[key]]),
                ),
              ),
            );
          const page = first.json();
          must(
            first.status === 200 &&
              page.publicationId === job.id &&
              canonical(page.items) ===
                canonical(job.expected_items.slice(0, 20)),
            "First diagnostic page differs from the published job",
          );
          if (
            (__ITER === 0 || __ENV.THINK_TIME === "true") &&
            page.nextCursor
          ) {
            const next = http.get(
              `${pageUrl}&cursor=${encodeURIComponent(page.nextCursor)}`,
              {
                headers: headers(),
                tags: { name: "lint_second_page", dataset: dataset() },
              },
            );
            must(
              next.status === 200 &&
                next.json("publicationId") === job.id &&
                canonical(next.json("items")) ===
                  canonical(job.expected_items.slice(20, 40)),
              "Second diagnostic page differs from the published job",
            );
          }
          verificationMs.add(Date.now() - verificationStart);
          processingMs.add(Number(job.processing_ms), tags);
          readyMs.add(Date.now() - start, tags);
          queueMs.add(Number(job.queue_ms), tags);
          completed.add(1, tags);
          statuses.add(1, { mode: "primary", status: "succeeded" });
          console.log(
            JSON.stringify({
              dataset: dataset(),
              projectId: project,
              requestId,
              jobId: job.id,
              revision: ack.specRevision,
              generation: ack.lintGeneration,
              snapshotHash: hash,
              bundleHash: job.bundle_hash,
              engineId: job.engine_id,
              quality: job.result_quality,
              startedAt: start,
              acceptedAt,
              verifiedAt: Date.now(),
            }),
          );
          if (job.stop_requested) {
            observationStopped = true;
            console.log(`BENCHMARK_STOP_READY:${project}`);
          }
          done = true;
          break;
        }
      }
      sleep(0.25);
    }
    if (!done) {
      timeouts.add(1);
      throw new Error("Corresponding publication timed out");
    }
    // Replay an acknowledged write once per VU: no second revision or job may appear.
    if (__ITER === 0) {
      const replay = http.put(`${BASE}/v1/projects/${project}/spec`, body, {
        ...params,
        tags: { name: "save_replay", dataset: dataset() },
      });
      must(
        replay.status === 200 &&
          replay.json("specRevision") === ack.specRevision &&
          replay.json("lintGeneration") === ack.lintGeneration,
        "Idempotent replay changed identity",
      );
      replays.add(1);
    }
    errors.add(false);
    if (!burst)
      sleep(__ENV.THINK_TIME === "true" ? 3 + ((__VU + __ITER) % 3) : 1);
  } catch (error) {
    errors.add(true);
    throw error;
  }
}

// k6 renders empty trends as zero. Preserve the absence of a complete result instead.
export function handleSummary(data) {
  const metrics = {};
  for (const [name, metric] of Object.entries(data.metrics)) {
    const values = { ...metric.values };
    if (
      data.metrics.piscina_jobs_complete.values.count === 0 &&
      ["save_to_result_ms", "postgres_queue_ms"].includes(name)
    ) {
      for (const key of Object.keys(values)) values[key] = null;
      values.samples = 0;
    }
    metrics[name] = {
      ...values,
      ...(metric.thresholds ? { thresholds: metric.thresholds } : {}),
    };
  }
  const summary = JSON.stringify({ metrics }, null, 2) + "\n";
  return { [__ENV.BENCHMARK_SUMMARY_PATH]: summary, stdout: summary };
}
