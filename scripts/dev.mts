import { execFileSync, spawn } from "node:child_process";
import {
  existsSync,
  readFileSync,
  readdirSync,
  statSync,
  watch,
} from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { parseEnv } from "node:util";

import { parseAppConfig } from "../apps/backend/src/infrastructure/config/validate-env.ts";

const root = resolve(import.meta.dirname, "..");

export function developmentEnvironment(
  engineId: string,
  files: NodeJS.ProcessEnv,
  inherited: NodeJS.ProcessEnv,
): NodeJS.ProcessEnv {
  if (Number(process.versions.node.split(".")[0]) !== 24)
    throw new Error("pnpm dev requires Node.js 24");

  if (
    inherited.APIORA_LINTER_ENGINE_ID &&
    inherited.APIORA_LINTER_ENGINE_ID !== engineId
  )
    throw new Error(
      "APIORA_LINTER_ENGINE_ID in the shell does not match the built linter. Unset it and restart pnpm dev.",
    );

  const env: NodeJS.ProcessEnv = {
    ...files,
    ...inherited,
    APIORA_LINTER_ENGINE_ID: engineId,
  };

  if (env.NODE_ENV === "production")
    throw new Error("pnpm dev is local-only; NODE_ENV must not be production");

  // Reuse backend defaults and validation, including its local S3 settings.
  const config = parseAppConfig(env);
  const s3 = Object.fromEntries(
    Object.entries(config).filter(
      ([key, value]) =>
        key.startsWith("APIORA_S3_") && typeof value === "string",
    ),
  );
  return { ...env, ...s3 };
}

export function engineInputHash(path: string): string {
  const files = statSync(path).isDirectory()
    ? readdirSync(path, { recursive: true, encoding: "utf8" }).map((file) =>
        resolve(path, file),
      )
    : [path];
  const hash = createHash("sha256");
  for (const file of files.sort()) {
    if (statSync(file).isFile()) hash.update(file).update(readFileSync(file));
  }
  return hash.digest("hex");
}

function main() {
  const files: NodeJS.ProcessEnv = {};

  for (const name of [".env", ".env.secrets"]) {
    const path = resolve(root, "apps/backend", name);
    if (existsSync(path))
      Object.assign(files, parseEnv(readFileSync(path, "utf8")));
  }

  const engineId = execFileSync(
    process.execPath,
    [resolve(root, "apps/linter/dist/main.js"), "--engine-id"],
    { encoding: "utf8" },
  ).trim();
  const env = developmentEnvironment(engineId, files, process.env);
  console.log(`[dev] Primary linter: ${engineId}`);

  if (
    files.APIORA_LINTER_ENGINE_ID &&
    files.APIORA_LINTER_ENGINE_ID !== engineId
  )
    console.log(
      "[dev] Ignoring stale engine identity in local env files; using the built executable for both processes.",
    );

  // Engine inputs are immutable for this dev session. Restart all processes together.
  const inputs = [
    "apps/linter/src",
    "apps/linter/build.ts",
    "apps/linter/package.json",
    "apps/linter/tsconfig.build.json",
    "pnpm-lock.yaml",
    ".nvmrc",
    ...[
      "oas-spectral",
      "oas-diagnostics",
      "lint-storage",
      "lint-persistence",
    ].flatMap((name) => [
      `packages/${name}/src`,
      `packages/${name}/package.json`,
      `packages/${name}/tsup.config.ts`,
    ]),
  ];
  const watchers = inputs
    .filter((path) => existsSync(resolve(root, path)))
    .map((path) => {
      const absolute = resolve(root, path);
      const initialHash = engineInputHash(absolute);
      return watch(absolute, { recursive: true }, () => {
        try {
          if (engineInputHash(absolute) === initialHash) return;
        } catch {
          // Removed or temporarily unreadable engine inputs also require a restart.
        }
        console.error(
          `[dev] Engine input changed (${path}). Stopping all apps; restart pnpm dev to rebuild and align the engine identity.`,
        );
        process.exitCode = 1;
        child.kill("SIGTERM");
      });
    });
  const child = spawn("pnpm", ["run", "dev:apps"], {
    cwd: root,
    env,
    stdio: "inherit",
  });
  const stop = (signal: NodeJS.Signals) => child.kill(signal);
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  child.once("error", (error) => {
    console.error(`[dev] ${error.message}`);
    process.exitCode = 1;
    for (const watcher of watchers) watcher.close();
  });
  child.once("exit", (code) => {
    for (const watcher of watchers) watcher.close();
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);
    process.exitCode = process.exitCode || code || 0;
  });
}

if (import.meta.main) {
  try {
    main();
  } catch (error) {
    console.error(
      `[dev] ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
  }
}
