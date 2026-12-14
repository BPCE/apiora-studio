import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  readFile,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const cliRequire = createRequire(
  require.resolve("../apps/frontend/node_modules/@angular/cli/package.json"),
);
const pacote = cliRequire("pacote");
const pacoteRequire = createRequire(cliRequire.resolve("pacote"));
const tar = pacoteRequire("tar");
const PACKAGE_CONTENT = "module.exports = 42;\n";
const PACKAGE_MANIFEST = {
  name: "apiora-archive-compatibility",
  version: "1.0.0",
  bin: { "apiora-archive-compatibility": "index.js" },
};

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "apiora-pacote-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = join(root, "package");
  const destination = join(root, "extracted");
  const archive = join(root, "package.tgz");
  const options = { cache: join(root, "cache") };
  await mkdir(source);
  await mkdir(destination);
  await writeFile(
    join(source, "package.json"),
    JSON.stringify(PACKAGE_MANIFEST),
  );
  await writeFile(join(source, "index.js"), PACKAGE_CONTENT, { mode: 0o644 });
  return { root, source, destination, archive, options };
}

test(
  "pacote extracts tar 8 archives while preserving ignore-file and link protections",
  { timeout: 5000 },
  async (t) => {
    const { root, source, destination, archive, options } = await fixture(t);
    await writeFile(join(source, ".gitignore"), "private.txt\n");
    await writeFile(join(root, "private.txt"), "outside the package\n");
    await symlink("../private.txt", join(source, "linked.txt"));
    await tar.c({ cwd: root, gzip: true, file: archive }, ["package"]);

    const result = await pacote.extract(
      `file:${archive}`,
      destination,
      options,
    );

    assert.equal(
      await readFile(join(destination, "index.js"), "utf8"),
      PACKAGE_CONTENT,
    );
    assert.equal(
      await readFile(join(destination, ".npmignore"), "utf8"),
      "private.txt\n",
    );
    await assert.rejects(stat(join(destination, "linked.txt")), {
      code: "ENOENT",
    });
    assert.ok(result.integrity);
  },
);

test(
  "pacote packs a local package through tar 8 and retains executable bin permissions",
  { timeout: 5000 },
  async (t) => {
    const { source, destination, archive, options } = await fixture(t);
    // This dependency-free package needs only its root node in npm-packlist's tree.
    const tree = {
      path: source,
      package: PACKAGE_MANIFEST,
      isProjectRoot: true,
    };
    await pacote.tarball.file(`file:${source}`, archive, { ...options, tree });
    await pacote.extract(`file:${archive}`, destination, options);

    assert.equal(
      await readFile(join(destination, "index.js"), "utf8"),
      PACKAGE_CONTENT,
    );
    assert.equal(
      (await stat(join(destination, "index.js"))).mode & 0o111,
      0o111,
    );
  },
);

test(
  "pacote rejects malformed archives instead of completing extraction",
  { timeout: 5000 },
  async (t) => {
    const { destination, archive, options } = await fixture(t);
    await writeFile(archive, "not a tar archive\n");
    await assert.rejects(
      pacote.extract(`file:${archive}`, destination, options),
    );
  },
);
