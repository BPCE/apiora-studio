// Inventory first. Optional transfer copies only non-reproducible legacy data; it never deletes data or changes SQL pointers.
import { createRequire } from "node:module";
import { readFile, readdir, stat } from "node:fs/promises";
import { resolve, relative, join, sep } from "node:path";
import { parseArgs } from "node:util";

const root = resolve(import.meta.dirname, "..");
const requireBackend = createRequire(`${root}/apps/backend/package.json`);
const { values } = parseArgs({
  options: {
    "storage-root": { type: "string" },
    "publish-nondefault": { type: "boolean", default: false },
  },
});
if (!values["storage-root"])
  throw Error("--storage-root must identify a backed-up PVC directory");
const directory = resolve(values["storage-root"]);
const { S3Client } = requireBackend("@aws-sdk/client-s3");
const { Pool } = requireBackend("pg");
const { S3StorageAdapter } = requireBackend(
  `${root}/apps/backend/dist/src/infrastructure/storage/s3-storage.adapter.js`,
);
const { encodeSourceDirectory } = requireBackend(
  `${root}/apps/backend/dist/src/infrastructure/storage/source-directory.js`,
);
if (
  !process.env.DATABASE_URL ||
  !process.env.APIORA_S3_ENDPOINT ||
  !process.env.APIORA_S3_BUCKET
)
  throw Error("Explicit DATABASE_URL and APIORA_S3_* environment required");
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const client = new S3Client({
  endpoint: process.env.APIORA_S3_ENDPOINT,
  region: process.env.APIORA_S3_REGION ?? "us-east-1",
  forcePathStyle: process.env.APIORA_S3_FORCE_PATH_STYLE !== "false",
  credentials: {
    accessKeyId: process.env.APIORA_S3_ACCESS_KEY_ID,
    secretAccessKey: process.env.APIORA_S3_SECRET_ACCESS_KEY,
  },
  requestChecksumCalculation: "WHEN_REQUIRED",
  responseChecksumValidation: "WHEN_REQUIRED",
});
const storage = new S3StorageAdapter(client, process.env.APIORA_S3_BUCKET);
const report = {
  mode: values["publish-nondefault"] ? "copy-nondefault" : "inventory-only",
  legacyProjects: [],
  customSources: [],
  unexpectedFiles: [],
  failures: [],
};
const known = new Set();
const localPath = (key) => {
  const path = resolve(directory, key);
  const inside = relative(directory, path);
  if (!inside || inside === ".." || inside.startsWith(`..${sep}`))
    throw Error("Unsafe stored key");
  return path;
};
async function copyText(key, content) {
  if (await storage.exists(key)) {
    if ((await storage.readText(key)) !== content)
      throw Error("Existing S3 content differs; refusing overwrite");
  } else if (values["publish-nondefault"]) {
    await storage.writeText(key, content);
    if ((await storage.readText(key)) !== content)
      throw Error("S3 copy verification failed");
  }
}
try {
  const projects = await pool.query(
    "select id,workspace_id from projects where spec_revision=0",
  );
  for (const project of projects.rows) {
    const key = `w/${project.workspace_id}/projects/${project.id}/spec.yaml`;
    known.add(key);
    try {
      let content;
      try {
        content = await readFile(localPath(key), "utf8");
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
        report.legacyProjects.push({
          id: project.id,
          source: "not-on-pvc",
          presentInS3: await storage.exists(key),
        });
        continue;
      }
      await copyText(key, content);
      report.legacyProjects.push({
        id: project.id,
        source: "pvc",
        presentInS3: await storage.exists(key),
      });
    } catch (error) {
      report.failures.push({ key, error: error.message });
    }
  }
  const rulesets = await pool.query(
    "select id,storage_key from rulesets where source <> 'builtin'",
  );
  for (const ruleset of rulesets.rows) {
    const archivePrefix =
      /^(catalog\/rulesets-global\/[^/]+\/sources\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\//.exec(
        ruleset.storage_key,
      );
    if (archivePrefix) {
      const present = await storage.exists(
        `${archivePrefix[1]}/.apiora-source.json`,
      );
      if (!present)
        report.failures.push({
          id: ruleset.id,
          error:
            "Referenced S3 source archive is absent; inspect retained local data before proceeding",
        });
      report.customSources.push({
        id: ruleset.id,
        source: "archive-key",
        presentInS3: present,
        requiresPvcCopy: false,
      });
      continue;
    }
    const prefix = `catalog/rulesets-global/${ruleset.id}`;
    if (!ruleset.storage_key.startsWith(`${prefix}/`))
      throw Error("Unrecognized ruleset key; manual inventory required");
    known.add(`${prefix}/`);
    try {
      const archive = await encodeSourceDirectory(localPath(prefix));
      const content = await readFile(localPath(ruleset.storage_key), "utf8");
      // Preserve the original storage key for legacy read APIs and the complete dependency tree for preparation.
      await copyText(`${prefix}/.apiora-source.json`, archive);
      await copyText(ruleset.storage_key, content);
      report.customSources.push({
        id: ruleset.id,
        source: "pvc",
        presentInS3: await storage.exists(`${prefix}/.apiora-source.json`),
      });
    } catch (error) {
      report.failures.push({ id: ruleset.id, error: error.message });
    }
  }
  const builtins = await pool.query(
    "select id from rulesets where source='builtin'",
  );
  for (const builtin of builtins.rows)
    known.add(`catalog/rulesets-global/${builtin.id}/`);
  known.add("rulesets-cache/");
  async function inspect(path) {
    for (const entry of await readdir(path, { withFileTypes: true })) {
      const absolute = join(path, entry.name);
      const key = relative(directory, absolute).split(sep).join("/");
      if (
        [...known].some(
          (prefix) =>
            key === prefix.replace(/\/$/, "") ||
            (prefix.endsWith("/") && key.startsWith(prefix)),
        )
      )
        continue;
      if (entry.isDirectory()) await inspect(absolute);
      else
        report.unexpectedFiles.push({
          key,
          type: entry.isFile() ? "file" : "nonregular",
        });
    }
  }
  await stat(directory);
  await inspect(directory);
  if (report.failures.length || report.unexpectedFiles.length)
    process.exitCode = 1;
  console.log(JSON.stringify(report, null, 2));
} finally {
  await pool.end();
  client.destroy();
}
