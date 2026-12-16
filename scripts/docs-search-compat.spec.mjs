import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { test } from "node:test";

const docsRequire = createRequire(
  new URL("../apps/docs/package.json", import.meta.url),
);
const pluginRequire = createRequire(
  docsRequire.resolve("@easyops-cn/docusaurus-search-local"),
);
const { processPluginOptions } = pluginRequire("./utils/processPluginOptions");
const { buildIndex } = pluginRequire("./utils/buildIndex");
const DOCUMENT_ID = 42;
const context = { siteDir: tmpdir(), siteConfig: { themeConfig: {} } };
const options = {
  docsRouteBasePath: "/",
  blogRouteBasePath: "/blog",
  docsDir: "docs",
  blogDir: "blog",
  ignoreFiles: [],
  ignoreCssSelectors: [],
};

test("English local search still indexes and finds documentation", () => {
  const config = processPluginOptions({ ...options, language: "en" }, context);
  assert.deepEqual(config.language, ["en"]);
  const [result] = buildIndex(
    [[{ i: DOCUMENT_ID, t: "Install Apiora with Docker images" }]],
    config,
  );
  assert.equal(result.index.search("Docker")[0].ref, String(DOCUMENT_ID));
});

test("non-English search languages fail explicitly before requiring removed language modules", () => {
  for (const language of ["fr", ["en", "fr"], [], ["en", "en"]]) {
    assert.throws(
      () => processPluginOptions({ ...options, language }, context),
      /Apiora local search supports English only/,
    );
  }
});

test("the plugin's installed dependency tree has no unused MPL language modules", () => {
  assert.throws(() => pluginRequire.resolve("lunr-languages"), {
    code: "MODULE_NOT_FOUND",
  });
});
