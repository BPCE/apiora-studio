import { it, expect } from "vitest";
import { readConfig } from "../src/config.js";

it("starts conservatively and rejects invalid configuration", () => {
  const config = readConfig({ APIORA_S3_BUCKET: "apiora-dev" });
  expect(config.threads).toBe(1);
  expect(config.maxQueue).toBe(0);
  for (const input of [
    {},
    { APIORA_LINTER_THREADS: "0" },
    { APIORA_LINTER_MAX_QUEUE: "Infinity" },
    { APIORA_S3_FORCE_PATH_STYLE: "yes" },
    { APIORA_S3_ENDPOINT: "file:///tmp" },
  ]) {
    expect(() =>
      readConfig({
        APIORA_S3_BUCKET: "apiora-dev",
        ...input,
        ...(!Object.keys(input).length ? { APIORA_S3_BUCKET: "" } : {}),
      }),
    ).toThrow();
  }
});
