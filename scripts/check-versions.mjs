import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const stableVersion = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export function workspacePackageFiles(root) {
  root = realpathSync(root);
  // Ask pnpm so includes, exclusions and future workspace locations have one owner.
  const projects = JSON.parse(
    execFileSync("pnpm", ["--recursive", "list", "--depth", "-1", "--json"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }),
  );
  return [
    ...new Set([
      "package.json",
      ...projects.map((project) =>
        relative(root, join(project.path, "package.json"))
          .split("\\")
          .join("/"),
      ),
    ]),
  ].sort();
}

export function checkVersions(root = repositoryRoot) {
  root = realpathSync(root);
  const readJson = (file) => JSON.parse(readFileSync(join(root, file), "utf8"));
  const expected = readFileSync(join(root, "version.txt"), "utf8").trim();
  const errors = [];
  const mismatch = (file, actual) =>
    errors.push(
      `${file}: expected version ${expected}, found ${actual === undefined ? "<missing>" : JSON.stringify(actual)}`,
    );

  if (!stableVersion.test(expected)) {
    errors.push(
      `version.txt: expected a stable SemVer (major.minor.patch), found ${JSON.stringify(expected)}`,
    );
  }

  const manifest = readJson(".release-please-manifest.json");
  if (manifest["."] !== expected)
    mismatch('.release-please-manifest.json ($["."])', manifest["."]);

  const config = readJson("release-please-config.json");
  const rootRelease = { ...config, ...config.packages?.["."] };
  if (
    rootRelease["release-type"] !== "simple" ||
    rootRelease["version-file"] !== "version.txt" ||
    !config.packages ||
    Object.keys(config.packages).length !== 1 ||
    !config.packages["."]
  ) {
    errors.push(
      "release-please-config.json: expected one root simple release using version.txt; independent releases require an explicit CI policy update",
    );
  }
  if (Object.keys(manifest).length !== 1) {
    errors.push(
      ".release-please-manifest.json: expected only the root release; independent releases require an explicit CI policy update",
    );
  }

  const files = workspacePackageFiles(root);
  const workspace = new Set(files);
  const configured = new Set();
  const extraFiles = config["extra-files"] ?? [];
  if (!Array.isArray(extraFiles))
    throw new Error("release-please-config.json: extra-files must be an array");
  if (config.packages?.["."]?.["extra-files"] !== undefined) {
    errors.push(
      "release-please-config.json: keep lockstep extra-files at the top level, without a root-component override",
    );
  }

  for (const entry of extraFiles) {
    const path = typeof entry === "string" ? entry : entry?.path;
    if (!workspace.has(path)) {
      errors.push(
        `release-please-config.json: ${path ?? "<missing path>"} is not a workspace package manifest (expected version ${expected}, found <not in workspace>)`,
      );
      continue;
    }
    if (configured.has(path))
      errors.push(
        `release-please-config.json: duplicate version updater for ${path}`,
      );
    configured.add(path);
    if (
      entry.type !== "json" ||
      entry.jsonpath !== "$.version" ||
      entry.glob === true
    ) {
      errors.push(
        `release-please-config.json: ${path} must use type=json, jsonpath=$.version and an explicit file path`,
      );
    }
  }

  for (const file of files) {
    const actual = readJson(file).version;
    if (actual !== expected) mismatch(file, actual);
    if (!configured.has(file)) {
      errors.push(
        `release-please-config.json: missing $.version updater for ${file} (expected version ${expected}, found ${actual === undefined ? "<missing>" : JSON.stringify(actual)})`,
      );
    }
  }
  return { version: expected, files, errors };
}

if (import.meta.main) {
  try {
    const result = checkVersions();
    if (result.errors.length) {
      console.error(result.errors.join("\n"));
      process.exitCode = 1;
    } else {
      console.log(
        `Lockstep versions OK: ${result.files.length} workspace manifests and release manifest match version.txt (${result.version}).`,
      );
    }
  } catch (error) {
    console.error(`Version check failed: ${error.message}`);
    process.exitCode = 1;
  }
}
