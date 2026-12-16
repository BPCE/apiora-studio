import { it, expect, vi } from "vitest";
import { readConfig } from "../src/config.js";

vi.mock("node:os", () => ({ availableParallelism: () => 2 }));
vi.mock("node:fs", () => ({ readFileSync: () => "200000 100000" }));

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

it("allows two workers explicitly within the CPU and memory budget", () => {
  const memory = vi
    .spyOn(process, "constrainedMemory")
    .mockReturnValue(3 * 1024 ** 3);

  try {
    expect(readConfig({ APIORA_S3_BUCKET: "apiora-test" }).threads).toBe(1);
    expect(
      readConfig({
        APIORA_S3_BUCKET: "apiora-test",
        APIORA_LINTER_THREADS: "2",
        APIORA_LINTER_WORKER_HEAP_MB: "768",
      }).threads,
    ).toBe(2);
    expect(() =>
      readConfig({
        APIORA_S3_BUCKET: "apiora-test",
        APIORA_LINTER_THREADS: "3",
        APIORA_LINTER_WORKER_HEAP_MB: "768",
      }),
    ).toThrow("Invalid APIORA_LINTER_THREADS");
  } finally {
    memory.mockRestore();
  }
});
