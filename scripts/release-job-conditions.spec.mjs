import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const frontendRequire = createRequire(
  new URL("../apps/frontend/package.json", import.meta.url),
);
const { parse } = frontendRequire("yaml");
const workflow = parse(
  readFileSync(
    new URL("../.github/workflows/release.yml", import.meta.url),
    "utf8",
  ),
);
const PUBLICATION_JOBS = [
  "publish-images",
  "publish-backend-sbom",
  "publish-frontend-sbom",
  "publish-linter-sbom",
  "publish-docs-sbom",
  "finalize-release",
];

function evaluate(
  job,
  { releaseCreated = "true", cancelled = false, results = {} } = {},
) {
  const needs = Object.fromEntries(
    job.needs.map((name) => [name, { result: results[name] ?? "success" }]),
  );
  needs.release.outputs = { release_created: releaseCreated };
  const expression = job.if
    .trim()
    .replace(/^\$\{\{|\}\}$/g, "")
    .replace(/needs\.([a-z][a-z-]*)/g, 'needs["$1"]');
  // These guards only use boolean operators and equality; actionlint validates
  // the GitHub expression syntax separately. This does not emulate its scheduler.
  return runInNewContext(expression, { needs, cancelled: () => cancelled });
}

for (const name of PUBLICATION_JOBS) {
  const job = workflow.jobs[name];

  test(`${name} explicitly handles status so an optional skipped ancestor does not suppress publication`, () => {
    assert.match(job.if, /!cancelled\(\)/);
    // release-pr-versions is intentionally skipped when a release PR was just merged.
    assert.equal(
      evaluate(job, { results: { "release-pr-versions": "skipped" } }),
      true,
    );
  });

  test(`${name} does not publish on an ordinary push or after cancellation`, () => {
    assert.equal(evaluate(job, { releaseCreated: "" }), false);
    assert.equal(evaluate(job, { releaseCreated: "false" }), false);
    assert.equal(evaluate(job, { cancelled: true }), false);
  });

  for (const need of job.needs) {
    test(`${name} requires ${need} to succeed`, () => {
      for (const result of ["failure", "cancelled", "skipped"]) {
        assert.equal(
          evaluate(job, { results: { [need]: result } }),
          false,
          result,
        );
      }
    });
  }
}
