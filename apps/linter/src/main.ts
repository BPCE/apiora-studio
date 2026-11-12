import { readFile } from "node:fs/promises";
import { readConfig, readConsumerConfig } from "./config.js";
import { Linter } from "./linter.js";
import { ENGINE_ID } from "./engine.js";
import { LintConsumer, lintFailureDetails } from "./consumer.js";
import { connectQueue } from "./database.js";
import type { LintRequest } from "./model.js";

// Explicit execution, observation and read-only comparison commands.
async function main() {
  const requestPath = process.argv[2];

  if (requestPath === "--engine-id") {
    process.stdout.write(ENGINE_ID + "\n");
    return;
  }

  if (requestPath === "--compare") {
    const projectIds = process.argv.slice(3);

    if (
      !projectIds.length ||
      projectIds.some(
        (id) =>
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            id,
          ),
      )
    )
      throw new Error("--compare requires explicit project UUIDs");

    const config = readConsumerConfig();
    const { pool, queue } = connectQueue(config.databaseUrl, 1);

    try {
      process.stdout.write(
        JSON.stringify(
          await queue.compareShadows(config.engineId, projectIds),
          null,
          2,
        ) + "\n",
      );
    } finally {
      await pool.end();
    }

    return;
  }

  if (requestPath === "--consume" || requestPath === "--consume-shadow") {
    await consume(requestPath === "--consume" ? "primary" : "shadow");
    return;
  }

  if (!requestPath)
    throw new Error(
      "Usage: node dist/main.js <request.json> | --consume | --engine-id | --compare <project-id>...",
    );

  const config = readConfig();
  const linter = await Linter.create(config);
  const shutdown = () => {
    void linter.close().catch(() => {
      process.exitCode = 1;
    });
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);

  try {
    const request = JSON.parse(
      await readFile(requestPath, "utf8"),
    ) as LintRequest;
    const result = await linter.run(request);
    process.stdout.write(JSON.stringify(result) + "\n");

    if (result.quality === "degraded") process.exitCode = 2;
  } finally {
    await linter.close();
    process.removeListener("SIGTERM", shutdown);
    process.removeListener("SIGINT", shutdown);
  }
}

async function consume(mode: "primary" | "shadow") {
  if (mode === "primary" && !process.env.APIORA_LINTER_ENGINE_ID)
    throw new Error("APIORA_LINTER_ENGINE_ID required for primary consumption");

  const config = readConfig();
  const consumerConfig = readConsumerConfig();

  if (consumerConfig.engineId !== ENGINE_ID)
    throw new Error("Configured engine does not match this build");

  const linter = await Linter.create(config);
  const { pool, queue } = connectQueue(
    consumerConfig.databaseUrl,
    config.threads,
  );
  const consumer = new LintConsumer(
    queue,
    linter,
    consumerConfig,
    config.threads,
    mode,
  );
  const stop = () => {
    void consumer.close().catch(() => {
      process.exitCode = 1;
    });
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);

  try {
    await consumer.run();
  } finally {
    try {
      await consumer.close();
    } finally {
      await pool.end();
      process.removeListener("SIGTERM", stop);
      process.removeListener("SIGINT", stop);
    }
  }
}

main().catch((error: unknown) => {
  process.stderr.write(
    JSON.stringify({
      event: "linter-failed",
      quality: "failed",
      error: error instanceof Error ? error.name : "Error",
      ...lintFailureDetails(error),
    }) + "\n",
  );
  process.exitCode = 1;
});
