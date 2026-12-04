import { performance } from "node:perf_hooks";

import { reorderModelingYaml } from "../apps/frontend/src/app/features/projects/utils/modeling-yaml-order.ts";

const SAMPLES = 10;
const WARMUPS = 2;

for (const targetLines of [1000, 3000, 10000, 20000]) {
  const properties = Math.ceil((targetLines - 9) / 3);
  const source = [
    "openapi: 3.1.0",
    "info: {title: Benchmark API, version: 1.0.0}",
    "paths: {}",
    "components:",
    "  schemas:",
    "    Benchmark:",
    "      type: object",
    "      properties:",
    ...Array.from(
      { length: properties },
      (_, index) =>
        `        field${index}:\n          type: string\n          description: Field ${index}`,
    ),
    "",
  ].join("\n");
  const timings: {
    totalMs: number;
    parseMs: number;
    mutationMs: number;
    serializeMs: number;
  }[] = [];
  for (let index = 0; index < SAMPLES + WARMUPS; index += 1) {
    const start = performance.now();
    const result = reorderModelingYaml(
      source,
      ["components", "schemas", "Benchmark", "properties"],
      `field${properties - 1}`,
      "field0",
    );
    if (!result) throw new Error("Benchmark drop was rejected");
    if (index >= WARMUPS)
      timings.push({
        totalMs: performance.now() - start,
        parseMs: result.parseMs,
        mutationMs: result.mutationMs,
        serializeMs: result.serializeMs,
      });
  }
  const median = (key: keyof (typeof timings)[number]) =>
    timings
      .map((sample) => sample[key])
      .sort((a, b) => a - b)
      [Math.floor(SAMPLES / 2)]?.toFixed(2);
  process.stdout.write(
    JSON.stringify({
      lines: source.split("\n").length,
      samples: SAMPLES,
      totalMs: median("totalMs"),
      parseMs: median("parseMs"),
      mutationMs: median("mutationMs"),
      serializeMs: median("serializeMs"),
      parsesPerDrop: 1,
      serializationsPerDrop: 1,
    }) + "\n",
  );
}
