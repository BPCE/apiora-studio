import { it, expect } from "vitest";

import type * as ConsumerModule from "../src/consumer.js";

// Load the compiled distribution while checking its API against source types.
const { isTransient } = (await import(
  new URL("../dist/consumer.js", import.meta.url).href
)) as typeof ConsumerModule;

it.each([
  "40001", // serialization failure
  "40P01", // deadlock
  "55P03", // lock timeout / lock not available
  "57014", // statement timeout / query cancelled
  "57P01", // administrator shutdown
  "57P02", // crash shutdown
  "57P03", // cannot connect now
  "53300", // too many connections
  "08000",
  "08003",
  "08006",
  "08P01",
])(
  "retries PostgreSQL SQLSTATE %s, including wrapped driver errors",
  (code) => {
    const error = Object.assign(new Error("PostgreSQL error"), { code });
    expect(isTransient(error)).toBe(true);
    expect(isTransient(new Error("Query failed", { cause: error }))).toBe(true);
  },
);

it.each(["23505", "22P02", "42601"])(
  "does not retry a permanent PostgreSQL SQLSTATE %s",
  (code) => {
    expect(
      isTransient(Object.assign(new Error("Invalid query"), { code })),
    ).toBe(false);
  },
);

it("does not retry an identified worker OOM, including wrapped errors", () => {
  const oom = Object.assign(
    new Error("Worker terminated: JS heap out of memory"),
    {
      code: "ERR_WORKER_OUT_OF_MEMORY",
    },
  );
  expect(isTransient(oom)).toBe(false);
  expect(isTransient(new Error("Lint execution failed", { cause: oom }))).toBe(
    false,
  );
});

it.each(["ECONNRESET", "ETIMEDOUT"])(
  "still retries network error %s",
  (code) => {
    expect(
      isTransient(Object.assign(new Error("Network failure"), { code })),
    ).toBe(true);
  },
);
