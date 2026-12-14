import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";

import { checkVersions } from "./check-versions.mjs";

const VERSION = "0.33.0";
const PREVIOUS_VERSION = "0.32.1";

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "apiora-versions-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const write = (file, value) => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(
      join(root, file),
      typeof value === "string" ? value : `${JSON.stringify(value, null, 2)}\n`,
    );
  };
  const update = (file, change) => {
    const value = JSON.parse(readFileSync(join(root, file), "utf8"));
    change(value);
    write(file, value);
  };
  const packageFiles = [
    "package.json",
    "apps/frontend/package.json",
    "tools/release/package.json",
  ];
  write(
    "pnpm-workspace.yaml",
    "packages:\n  - 'apps/*'\n  - 'tools/*'\n  - '!tools/excluded'\n",
  );
  for (const [index, path] of packageFiles.entries())
    write(path, {
      name: `@apiora/version-fixture-${index}`,
      version: VERSION,
      private: true,
    });
  write("tools/excluded/package.json", {
    name: "@apiora/excluded",
    version: "1.0.0",
  });
  write("version.txt", `${VERSION}\n`);
  write(".release-please-manifest.json", { ".": VERSION });
  write("release-please-config.json", {
    "release-type": "simple",
    "version-file": "version.txt",
    packages: { ".": {} },
    "extra-files": packageFiles.map((path) => ({
      type: "json",
      path,
      jsonpath: "$.version",
    })),
  });
  return { root, write, update };
}

test("discovers the root and actual pnpm workspace, including custom locations and exclusions", (t) => {
  const { root } = fixture(t);
  const result = checkVersions(root);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.files, [
    "apps/frontend/package.json",
    "package.json",
    "tools/release/package.json",
  ]);
});

for (const path of ["package.json", "apps/frontend/package.json"]) {
  test(`reports a missing version in ${path}`, (t) => {
    const { root, update } = fixture(t);
    update(path, (value) => delete value.version);
    assert.ok(
      checkVersions(root).errors.includes(
        `${path}: expected version ${VERSION}, found <missing>`,
      ),
    );
  });
  test(`reports a mismatched version in ${path}`, (t) => {
    const { root, update } = fixture(t);
    update(path, (value) => {
      value.version = PREVIOUS_VERSION;
    });
    assert.ok(
      checkVersions(root).errors.includes(
        `${path}: expected version ${VERSION}, found "${PREVIOUS_VERSION}"`,
      ),
    );
  });
}

test("reports a new workspace package omitted from Release Please even when its version is correct", (t) => {
  const { root, write } = fixture(t);
  write("tools/new-package/package.json", {
    name: "@apiora/new-package",
    version: VERSION,
  });
  assert.match(
    checkVersions(root).errors.join("\n"),
    /missing \$\.version updater for tools\/new-package\/package.json/,
  );
});

test("reports stale and non-workspace Release Please targets", (t) => {
  const { root, update } = fixture(t);
  update("release-please-config.json", (value) => {
    value["extra-files"].push({
      type: "json",
      path: "apps/deleted/package.json",
      jsonpath: "$.version",
    });
    value["extra-files"].push({
      type: "json",
      path: "tools/excluded/package.json",
      jsonpath: "$.version",
    });
  });
  const errors = checkVersions(root).errors.join("\n");
  assert.match(errors, /apps\/deleted\/package.json is not a workspace/);
  assert.match(errors, /tools\/excluded\/package.json is not a workspace/);
});

for (const entry of [
  { type: "json", path: "package.json", jsonpath: "$.dependencies" },
  { type: "yaml", path: "package.json", jsonpath: "$.version" },
  { type: "json", path: "package.json", jsonpath: "$.version", glob: true },
  "package.json",
]) {
  test(`rejects a non-targeted updater: ${JSON.stringify(entry)}`, (t) => {
    const { root, update } = fixture(t);
    update("release-please-config.json", (value) => {
      value["extra-files"][0] = entry;
    });
    assert.match(
      checkVersions(root).errors.join("\n"),
      /package.json must use type=json, jsonpath=\$\.version/,
    );
  });
}

test("reports a duplicate updater and a root-component override", (t) => {
  const { root, update } = fixture(t);
  update("release-please-config.json", (value) => {
    value["extra-files"].push(value["extra-files"][0]);
    value.packages["."]["extra-files"] = [];
  });
  const errors = checkVersions(root).errors.join("\n");
  assert.match(errors, /duplicate version updater for package.json/);
  assert.match(errors, /without a root-component override/);
});

test("rejects a mismatched or missing release-manifest root version", (t) => {
  const { root, write } = fixture(t);
  for (const value of [{ ".": PREVIOUS_VERSION }, {}]) {
    write(".release-please-manifest.json", value);
    assert.ok(
      checkVersions(root).errors.some((error) =>
        error.startsWith(
          `.release-please-manifest.json ($["."]): expected version ${VERSION}`,
        ),
      ),
    );
  }
});

test("rejects a non-stable product version and requires an explicit policy change for independent releases", (t) => {
  const { root, write, update } = fixture(t);
  write("version.txt", `v${VERSION}\n`);
  update("release-please-config.json", (value) => {
    value.packages["tools/release"] = { "release-type": "node" };
  });
  assert.match(
    checkVersions(root).errors.join("\n"),
    /expected a stable SemVer/,
  );
  assert.match(
    checkVersions(root).errors.join("\n"),
    /independent releases require an explicit CI policy update/,
  );
});

for (const override of [
  { "release-type": "node" },
  { "version-file": "other-version.txt" },
]) {
  test(`rejects incompatible root release overrides: ${JSON.stringify(override)}`, (t) => {
    const { root, update } = fixture(t);
    update("release-please-config.json", (value) => {
      value.packages["."] = override;
    });
    assert.match(
      checkVersions(root).errors.join("\n"),
      /expected one root simple release using version.txt/,
    );
  });
}

test("reports malformed extra-files instead of accepting an incomplete configuration", (t) => {
  const { root, update } = fixture(t);
  update("release-please-config.json", (value) => {
    value["extra-files"] = {};
  });
  assert.throws(() => checkVersions(root), /extra-files must be an array/);
});

test("the CLI exits successfully for an aligned workspace and fails with an explicit mismatch", (t) => {
  const { root, write, update } = fixture(t);
  write(
    "scripts/check-versions.mjs",
    readFileSync(new URL("./check-versions.mjs", import.meta.url), "utf8"),
  );
  const run = () =>
    spawnSync(process.execPath, [join(root, "scripts/check-versions.mjs")], {
      cwd: root,
      encoding: "utf8",
    });
  const success = run();
  assert.equal(success.status, 0, success.stderr);
  assert.match(success.stdout, /3 workspace manifests/);
  update("apps/frontend/package.json", (value) => {
    value.version = PREVIOUS_VERSION;
  });
  const failure = run();
  assert.equal(failure.status, 1);
  assert.ok(
    failure.stderr.includes(
      `apps/frontend/package.json: expected version ${VERSION}, found "${PREVIOUS_VERSION}"`,
    ),
  );
});
