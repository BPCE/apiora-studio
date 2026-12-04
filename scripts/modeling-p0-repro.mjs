// Characterization only. These cases intentionally demonstrate deferred P0 defects.
import assert from "node:assert/strict";
import { createRequire } from "node:module";

import {
  buildSchemaFromModel,
  tryParseModelFromSchema,
} from "../packages/studio-spec/dist/index.js";

const frontend = createRequire(
  new URL("../apps/frontend/package.json", import.meta.url),
);
const { parse } = frontend("yaml");

if (process.argv[2] === "cyclic") {
  const schema = parse(
    "Node: &node\n  type: object\n  properties:\n    self: *node\n",
  ).Node;
  assert.equal(schema.properties.self, schema);
  try {
    tryParseModelFromSchema("Node", schema);
    process.stdout.write(
      JSON.stringify({ case: "cyclic-anchor", reproduced: false }) + "\n",
    );
    process.exitCode = 1;
  } catch (error) {
    const reproduced = error instanceof RangeError;
    process.stdout.write(
      JSON.stringify({
        case: "cyclic-anchor",
        reproduced,
        error: error.name,
        message: error.message,
      }) + "\n",
    );
    if (!reproduced) process.exitCode = 1;
  }
} else {
  const cases = [
    ["oas31-type-array", { type: ["string", "null"] }],
    ["oas31-boolean-false", false],
    ["inferred-object", { properties: { code: { type: "string" } } }],
    ["null-default-example", { type: "string", default: null, example: null }],
    ["numeric-exclusive-bound", { type: "number", exclusiveMinimum: 0 }],
  ];
  for (const [name, unsupported] of cases) {
    const source = {
      type: "object",
      properties: { label: { type: "string" }, untouched: unsupported },
    };
    const model = tryParseModelFromSchema("Envelope", source);
    assert(model?.fields[0]);
    model.fields[0].description = "Only this property was edited";
    const result = buildSchemaFromModel(model);
    const after = result.properties?.untouched;
    let changed = false;
    try {
      assert.deepEqual(after, unsupported);
    } catch {
      changed = true;
    }
    process.stdout.write(
      JSON.stringify({
        case: name,
        reproduced: changed,
        before: unsupported,
        after: after ?? "<removed>",
      }) + "\n",
    );
    if (!changed) process.exitCode = 1;
  }
}
