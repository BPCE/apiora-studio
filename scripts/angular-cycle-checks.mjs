import assert from "node:assert/strict";

export function checkImport(row) {
  if (row.lines > 20000) {
    assert.equal(row.status, 400, "Expected admission rejection");
    return false;
  }
  assert.equal(row.status, 201, "Contract import failed");
  assert.equal(row.exactImport, true, "Import changed the source");
  return true;
}

export function checkCycles(results, parameters) {
  assert(parameters.length > 0, "Missing cycle cases");
  assert.equal(results.errors + results.blocked, 0);
  assert.equal(results.rows.length, parameters.length);
  for (const [index, row] of results.rows.entries()) {
    const [lines, version = "3.0.3", shape = "models"] =
      parameters[index].split(":");
    assert.deepEqual(
      [row.lines, row.version, row.shape],
      [Number(lines), version, shape],
    );
    assert(!row.failure);
    if (checkImport(row)) {
      assert.equal(row.full, true);
      assert.equal(row.specPuts, 1);
      assert.equal(row.editJobs, 1);
      assert.equal(row.editRuns, 1);
      assert.equal(row.jobs, row.succeeded + row.superseded);
    } else assert(!row.full);
  }
}
