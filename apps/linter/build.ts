import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { getSpectralRuntimeVersions } from "@apiora/oas-spectral";

export const ENGINE_PACKAGES = [
  "@apiora/oas-spectral",
  "@apiora/oas-diagnostics",
  "@apiora/lint-storage",
  "@apiora/lint-persistence",
] as const;

// Small build stamp, not a provenance archive: hash distributed code + the frozen dependency graph.
export function engineFingerprint(
  parts: readonly (readonly [string, string])[],
): string {
  return createHash("sha256")
    .update(
      JSON.stringify(
        [...parts].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
      ),
    )
    .digest("hex");
}

export function writeEngineVersion(appDirectory: string, lockfile: string) {
  const require = createRequire(resolve(appDirectory, "package.json"));
  const inputs: [string, string][] = [
    ["pnpm-lock.yaml", readFileSync(lockfile, "utf8")],
    ["spectral-runtime", JSON.stringify(getSpectralRuntimeVersions())],
  ];

  for (const [label, directory] of [
    ["linter", resolve(appDirectory, "dist")],
    ...ENGINE_PACKAGES.map((name) => [name, dirname(require.resolve(name))]),
  ] as [string, string][]) {
    for (const file of readdirSync(directory)
      .filter((file) => /\.(cjs|js)$/.test(file))
      .sort())
      inputs.push([
        `${label}/${file}`,
        readFileSync(resolve(directory, file), "utf8"),
      ]);
  }

  const fingerprint = engineFingerprint(inputs);
  writeFileSync(
    resolve(appDirectory, "dist/engine-version.json"),
    JSON.stringify({ format: 1, fingerprint }) + "\n",
  );
  return fingerprint;
}

if (import.meta.main)
  writeEngineVersion(
    dirname(fileURLToPath(import.meta.url)),
    fileURLToPath(new URL("../../pnpm-lock.yaml", import.meta.url)),
  );
