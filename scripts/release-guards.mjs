import { appendFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { stableVersion } from "./check-versions.mjs";

const releaseBranch = "release-please--branches--main";
const pendingLabel = "autorelease: pending";

async function github(path) {
  const response = await fetch(
    `${process.env.GITHUB_API_URL}/repos/${process.env.GITHUB_REPOSITORY}/${path}`,
    {
      headers: { Authorization: `Bearer ${process.env.GH_TOKEN}` },
      signal: AbortSignal.timeout(15000),
    },
  );
  if (!response.ok)
    throw new Error(`GitHub GET ${path} failed (${response.status})`);
  return response.json();
}

async function manifestVersion(get, ref) {
  const file = await get(`contents/.release-please-manifest.json?ref=${ref}`);
  const manifest = JSON.parse(Buffer.from(file.content, "base64").toString());
  const version = manifest["."];
  if (typeof version !== "string" || !stableVersion.test(version))
    throw new Error(`Invalid stable release version at ${ref}`);
  return version;
}

async function tagExists(get, version) {
  const refs = await get(`git/matching-refs/tags/v${version}`);
  return refs.some(({ ref }) => ref === `refs/tags/v${version}`);
}

function isReleasePr(pr) {
  return (
    pr.head.ref === releaseBranch &&
    pr.base.ref === "main" &&
    pr.head.repo?.full_name === pr.base.repo.full_name
  );
}

function pending(pr) {
  return pr.labels.some(({ name }) => name === pendingLabel);
}

export async function checkReleasePr(number, get = github, wait = delay) {
  const path = `pulls/${number}`;
  let pr = await get(path);
  // GitHub may deliver opened before Release Please finishes labeling the PR.
  for (let attempt = 0; attempt < 3 && !pending(pr); attempt++) {
    await wait(3000);
    pr = await get(path);
  }
  if (!isReleasePr(pr) || !pending(pr))
    throw new Error(
      `Expected a release PR with the ${pendingLabel} label on #${number}`,
    );

  const current = await manifestVersion(get, "main");
  const next = await manifestVersion(get, pr.head.sha);
  const base = current.split(".").map(BigInt);
  const candidate = next.split(".").map(BigInt);
  const index = candidate.findIndex((part, i) => part !== base[i]);
  if (index === -1 || candidate[index] < base[index])
    throw new Error(`Release ${next} must be greater than main (${current})`);
  if (await tagExists(get, next))
    throw new Error(`Tag v${next} already exists`);
}

export async function releaseMode(sha, get = github) {
  // Release Please reads the live target branch, including during reruns.
  const version = await manifestVersion(get, "main");
  if (await tagExists(get, version)) return "tagged";

  const prs = await get(`commits/${sha}/pulls`);
  const match = prs.find(
    (pr) =>
      isReleasePr(pr) &&
      pr.merged_at &&
      pr.merge_commit_sha === sha &&
      pr.title === `chore(main): release ${version}` &&
      pending(pr),
  );
  if (!match || (await manifestVersion(get, sha)) !== version)
    throw new Error(
      `Missing v${version} and no matching merged release PR with ${pendingLabel} at ${sha}. Check the label and rerun the original merge workflow.`,
    );
  return "publish";
}

if (import.meta.main) {
  if (process.argv[2] === "pr") {
    await checkReleasePr(process.env.PR_NUMBER);
  } else if (process.argv[2] === "push") {
    const mode = await releaseMode(process.env.GITHUB_SHA);
    appendFileSync(process.env.GITHUB_OUTPUT, `mode=${mode}\n`);
  } else {
    throw new Error("Expected pr or push");
  }
}
