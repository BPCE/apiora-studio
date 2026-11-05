import { it, expect } from "vitest";

const { isTransient } = (await import(
  new URL("../dist/consumer.js", import.meta.url).href
)) as typeof import("../src/consumer.js");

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
