import assert from "node:assert/strict";
import { test } from "node:test";
import { checkReleasePr, releaseMode } from "./release-guards.mjs";

const MERGE = "6bec4dcd57139e6490e2c20276083e7641bac3ae";
const HEAD = "1da2519597f570fd708ddb490a53d804ea6f51ad";
const repo = { full_name: "BPCE/apiora-studio" };
const release = {
  head: { ref: "release-please--branches--main", sha: HEAD, repo },
  base: { ref: "main", repo },
  labels: [{ name: "autorelease: pending" }],
  title: "chore(main): release 0.35.4",
  merge_commit_sha: MERGE,
  merged_at: "2026-12-17T10:46:09Z",
};
const unlabeled = { ...release, labels: [] };
const noWait = async () => {};

function api({
  current = "0.35.4",
  next = "0.35.5",
  tags = [],
  prs = [release],
} = {}) {
  let reads = 0;
  return async (path) => {
    if (path === "pulls/247") return prs[Math.min(reads++, prs.length - 1)];
    if (path === `commits/${MERGE}/pulls`) return prs;
    if (path.startsWith("git/matching-refs/tags/"))
      return tags.map((tag) => ({ ref: `refs/tags/${tag}` }));
    const prefix = "contents/.release-please-manifest.json?ref=";
    if (path.startsWith(prefix)) {
      const version = path === prefix + HEAD ? next : current;
      return {
        content: Buffer.from(JSON.stringify({ ".": version })).toString(
          "base64",
        ),
      };
    }
    assert.fail(`Unexpected GitHub request: ${path}`);
  };
}

test("allow delayed labeling but reject a persistently missing label", async () => {
  await checkReleasePr(247, api({ prs: [unlabeled, release] }), noWait);
  await assert.rejects(
    checkReleasePr(247, api({ prs: [unlabeled] }), noWait),
    /autorelease: pending/,
  );
});

test("compare stable SemVer components numerically and reject existing tags", async () => {
  await checkReleasePr(
    247,
    api({ current: "0.9.9", next: "0.10.0", tags: ["v0.10.0-rc.1"] }),
  );
  for (const next of ["0.30.0", "0.35.4", "0.34.99"])
    await assert.rejects(checkReleasePr(247, api({ next })), /must be greater/);
  await assert.rejects(
    checkReleasePr(247, api({ next: "0.36.0-rc.1" })),
    /Invalid stable/,
  );
  await assert.rejects(
    checkReleasePr(247, api({ tags: ["v0.35.5"] })),
    /already exists/,
  );
});

test("only the exact baseline tag allows calculating another release", async () => {
  assert.equal(
    await releaseMode(MERGE, api({ tags: ["v0.35.4"], prs: [] })),
    "tagged",
  );
  assert.equal(
    await releaseMode(MERGE, api({ tags: ["v0.35.40"] })),
    "publish",
  );
});

test("an untagged version requires the matching pending merge", async () => {
  for (const prs of [
    [],
    [unlabeled],
    [{ ...release, merged_at: null }],
    [{ ...release, merge_commit_sha: HEAD }],
    [{ ...release, title: "chore(main): release 0.30.0" }],
    [{ ...release, head: { ...release.head, ref: "feature/update" } }],
  ])
    await assert.rejects(releaseMode(MERGE, api({ prs })), /Missing v0.35.4/);
});

test("API errors stop the workflow", async () => {
  const unavailable = async () => {
    throw new Error("GitHub unavailable");
  };
  await assert.rejects(releaseMode(MERGE, unavailable), /GitHub unavailable/);
  await assert.rejects(checkReleasePr(247, unavailable), /GitHub unavailable/);
});
