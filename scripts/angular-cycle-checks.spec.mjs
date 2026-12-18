import test from "node:test";
import assert from "node:assert/strict";
import { checkCycles } from "./angular-cycle-checks.mjs";

const complete = {
  lines: 1000,
  version: "2.0",
  shape: "models",
  status: 201,
  exactImport: true,
  full: true,
  specPuts: 1,
  editJobs: 1,
  editRuns: 1,
  jobs: 2,
  succeeded: 2,
  superseded: 0,
};
const check = (rows, parameters = ["1000:2.0"]) =>
  checkCycles({ rows, errors: 0, blocked: 0 }, parameters);
test("complete cycle and expected oversize rejection", () => {
  check(
    [complete, { ...complete, lines: 20001, status: 400, full: false }],
    ["1000:2.0", "20001:2.0"],
  );
});
for (const patch of [
  { status: 409 },
  { status: 400 },
  { status: 200 },
  { exactImport: false },
  { full: false },
  { failure: "TimeoutError" },
  { jobs: 3 },
  { editJobs: 2 },
  { editRuns: 2 },
  { specPuts: 2 },
]) {
  test("reject " + JSON.stringify(patch), () =>
    assert.throws(() => check([{ ...complete, ...patch }])),
  );
}
test("reject empty, missing and substituted scenarios", () => {
  assert.throws(() => check([], []));
  assert.throws(() => check([]));
  assert.throws(() => check([complete], ["3000:2.0"]));
});
