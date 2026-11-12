import { execFileSync, spawn } from "node:child_process";
import {
  existsSync,
  readFileSync,
  readdirSync,
  statSync,
  watch,
} from "node:fs";
import type { FSWatcher } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, resolve } from "node:path";
import { createRequire } from "node:module";
import { parseEnv } from "node:util";

import { parseAppConfig } from "../apps/backend/src/infrastructure/config/validate-env.ts";

import { ENGINE_PACKAGES } from "../apps/linter/build.ts";

const root = resolve(import.meta.dirname, "..");
const require = createRequire(import.meta.url);
const concurrentlyCli = resolve(
  dirname(require.resolve("concurrently/package.json")),
  "dist/bin/index.js",
);

const commands = [
  ["contracts", "pnpm --filter @apiora/contracts build:watch"],
  ["oas-parser", "pnpm --filter @apiora/oas-parser build:watch"],
  ["oas-check", "pnpm --filter @apiora/oas-check build:watch"],
  ["oas-diff", "pnpm --filter @apiora/oas-diff build:watch"],
  ["studio-spec", "pnpm --filter @apiora/studio-spec build:watch"],
  ["ui", "pnpm build:ui:watch"],
  ["back", "pnpm --filter @apiora/backend start:dev"],
  ["front", "pnpm --filter @apiora/frontend start"],
  ["linter", "pnpm --filter @apiora/linter start --consume"],
] as const;

export function engineInputs(directory = root): string[] {
  return [
    "apps/linter/src",
    "apps/linter/build.ts",
    "apps/linter/package.json",
    "apps/linter/tsconfig.json",
    "apps/linter/tsconfig.build.json",
    "apps/linter/dist",
    "pnpm-lock.yaml",
    "pnpm-workspace.yaml",
    ".nvmrc",
    ...ENGINE_PACKAGES.flatMap((name) => {
      const path = `packages/${name.replace("@apiora/", "")}`;
      return [
        "src",
        "package.json",
        "tsconfig.json",
        "tsup.config.ts",
        "dist",
      ].map((file) => `${path}/${file}`);
    }),
  ].map((path) => resolve(directory, path));
}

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
  const directory = statSync(path).isDirectory();
  const files = directory
    ? readdirSync(path, { recursive: true, encoding: "utf8" }).map((file) =>
        resolve(path, file),
      )
    : [path];
  const hash = createHash("sha256");
  for (const file of files.sort()) {
    if (
      statSync(file).isFile() &&
      !/\.(spec|test)\.[cm]?ts$|\.d\.[cm]?ts$|\.map$/.test(file) &&
      (!directory || /\.[cm]?[jt]s(?:on)?$/.test(file))
    )
      hash.update(file).update(readFileSync(file));
  }
  return hash.digest("hex");
}

async function main() {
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

  process.exitCode = await runDevelopment(env);
}

/** The same concurrently CLI as before, with a bounded process-group shutdown. */
export function runDevelopment(
  env: NodeJS.ProcessEnv,
  options: {
    commands?: readonly (readonly [string, string])[];
    inputs?: readonly string[];
    cwd?: string;
    shutdownMs?: number;
  } = {},
): Promise<number> {
  const apps = options.commands ?? commands;
  const shutdownMs =
    options.shutdownMs ?? Number(env.APIORA_LINTER_SHUTDOWN_MS ?? 30000) + 1000;
  if (!Number.isSafeInteger(shutdownMs) || shutdownMs < 1)
    throw new Error("Invalid development shutdown budget");

  return new Promise((done, reject) => {
    const child = spawn(
      process.execPath,
      [
        concurrentlyCli,
        "-k",
        "--kill-timeout",
        String(shutdownMs),
        "--names",
        apps.map(([name]) => name).join(","),
        ...apps.map(([, command]) => command),
      ],
      {
        cwd: options.cwd ?? root,
        env,
        stdio: "inherit",
        detached: process.platform !== "win32",
      },
    );
    let requestedExit: number | undefined;
    let killTimer: ReturnType<typeof setTimeout> | undefined;
    const forceStop = () => {
      if (!child.pid) return;
      try {
        if (process.platform === "win32") child.kill("SIGKILL");
        else process.kill(-child.pid, "SIGKILL");
      } catch (error) {
        if (
          !(error instanceof Error && "code" in error && error.code === "ESRCH")
        )
          throw error;
      }
    };
    const stop = (exitCode: number) => {
      if (requestedExit !== undefined) return;
      requestedExit = exitCode;
      child.kill("SIGTERM");
      killTimer = setTimeout(forceStop, shutdownMs);
    };
    const interrupted = () => stop(0);
    const watchers: FSWatcher[] = [];
    const cleanup = () => {
      for (const watcher of watchers) watcher.close();
      clearTimeout(killTimer);
      process.removeListener("SIGINT", interrupted);
      process.removeListener("SIGTERM", interrupted);
    };
    process.once("SIGINT", interrupted);
    process.once("SIGTERM", interrupted);
    child.once("error", (error) => {
      cleanup();
      forceStop();
      reject(error);
    });
    child.once("close", (code, signal) => {
      cleanup();
      // Also remove descendants if the orchestrator itself died unexpectedly.
      forceStop();
      done(requestedExit ?? (signal ? 1 : (code ?? 1)));
    });
    try {
      for (const path of options.inputs ?? engineInputs()) {
        if (!existsSync(path)) continue;
        const initialHash = engineInputHash(path);
        const watcher = watch(path, { recursive: true }, () => {
          try {
            if (engineInputHash(path) === initialHash) return;
          } catch {
            /* Removed inputs require a rebuild. */
          }
          console.error(
            `[dev] Engine input changed (${path}). Stopping all apps; restart pnpm dev to rebuild and align the engine identity.`,
          );
          stop(1);
        });
        watcher.once("error", (error) => {
          cleanup();
          forceStop();
          reject(error);
        });
        watchers.push(watcher);
      }
    } catch (error) {
      cleanup();
      forceStop();
      reject(error);
    }
  });
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    console.error(
      `[dev] ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
  });
}
