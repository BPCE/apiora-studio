# @apiora/oas-spectral

Spectral-based OpenAPI lint runner and ruleset resolution. Node only. Same engine as the Apiora backend `GET /lint` worker.

| Package | Role |
|---------|------|
| `@apiora/oas-diagnostics` | Shared `OpenApiDiagnostic` types, mapping, summaries |
| `@apiora/oas-parser` | Fast syntax + structural validation (browser / Node) |
| **`@apiora/oas-spectral`** | **This package:** `resolveRuleset`, `lintOpenApiContent`, `lintOpenApiFile` |

In the Apiora app: project Linter aside tab (`GET /v1/projects/:id/lint`), async worker after each `PUT /spec`.

## Install (monorepo)

```json
{
  "dependencies": {
    "@apiora/oas-spectral": "workspace:*"
  }
}
```

Requires Node 20+. Build `@apiora/oas-diagnostics` first:

```bash
pnpm --filter @apiora/oas-diagnostics build
pnpm --filter @apiora/oas-spectral build
```

## Usage

### Lint (`@apiora/oas-spectral`)

```ts
import {
  getDefaultRulesetRef,
  lintOpenApiContent,
  lintOpenApiFile,
} from '@apiora/oas-spectral';

const diagnostics = await lintOpenApiContent(yamlString);
const fromFile = await lintOpenApiFile('/path/to/spec.yaml');

const custom = await lintOpenApiContent(yamlString, {
  rulesetRef: { kind: 'file', path: '/path/to/ruleset.yaml' },
});
```

Each diagnostic: `{ severity, code, path, message, line?, column? }` (`OpenApiDiagnostic` from `@apiora/oas-diagnostics`).

### Default ruleset cache

Default API guidelines are shallow-cloned from a Git repository at backend startup (not vendored in git). The backend then seeds three catalogue builtins (Business API, Universal, Main) from that `rulesets/` tree.

```ts
import {
  APIORA_NEEDS_RULESET_PATH,
  ensureDefaultRulesetCache,
  getDefaultRulesetRef,
  resolveDefaultRulesetRef,
  resolveRuleset,
} from '@apiora/oas-spectral';

await ensureDefaultRulesetCache({
  cacheDir: '/path/to/rulesets-cache',
  apioraNeedsRulesetPath: APIORA_NEEDS_RULESET_PATH,
  repoUrl: process.env.DEFAULT_RULESET_REPO_URL!,
  ref: process.env.DEFAULT_RULESET_REF ?? 'main',
  defaultEntryFile: 'main-businessapi-release-ruleset.yaml',
  requiredEntryFiles: [
    'main-businessapi-release-ruleset.yaml',
    'main-universal-ruleset.yaml',
    'main-ruleset.yaml',
  ],
});

const ruleset = await resolveRuleset(getDefaultRulesetRef());
const ref = resolveDefaultRulesetRef(process.env.APIORA_RULESET_PATH);
```

Backend env:

| Variable | Role |
|----------|------|
| `DEFAULT_RULESET_REPO_URL` | Git clone URL of the BPCE guidelines rulesets repo (**required** unless `APIORA_RULESET_PATH` is set) |
| `DEFAULT_RULESET_REF` | Branch or tag (default: `main`) |
| `APIORA_RULESET_PATH` | Optional override: seed a single local YAML as Business API instead of cloning |
| `GIT_SSL_NO_VERIFY` | Optional last resort for corporate/self-signed Git hosts. **Git/libcurl only** (not Node.js TLS). Prefer installing the CA. See [INSTALL.md](../../INSTALL.md#corporate-git-tls-ruleset-clone). |

The backend stores the source archive in S3 and materializes it in a temporary directory to prepare builtin versions. Library callers using `ensureDefaultRulesetCache` directly supply their own cache directory.

#### Shipped Apiora rules

| File | Source |
|------|--------|
| `rules/apiora-needs-ruleset.yaml` | Apiora Needs (`x-apiora-needs`): Whos required, Use case description required, at least one complete Use case row, each started Use case must be complete (`severity: info`) |

#### Built-in rulesets

| Id | Source |
|----|--------|
| `oas-default` | Stoplight preset `spectral:oas` (escape hatch) |

Admin catalogue (`rulesets_global`) is planned later.

## VS Code extension

Spectral does not run in the browser. In an extension, run `@apiora/oas-spectral` in the **extension host** (Node).

Call `ensureDefaultRulesetCache()` once before linting, or pass an explicit `rulesetRef`.

## Scripts

| Script | Action |
|--------|--------|
| `pnpm build` | Build `dist/` |
| `pnpm test` | Unit tests (syncs ruleset cache in vitest global setup) |

## Related packages

- `@apiora/oas-diagnostics` - result mapping and summaries
- `@apiora/oas-parser` - fast validation on typing (`checkOpenApi`)
- `@apiora/contracts` - cached lint HTTP response shape

## Immutable ruleset bundles (linter v2)

```ts
import { prepareRulesetBundle, lintOpenApiContent } from '@apiora/oas-spectral';
import { writeFile } from 'node:fs/promises';

// Root bounds all allowed dependencies, including the Needs overlay.
const bundle = await prepareRulesetBundle(
  sourceRoot,
  'fixtures/business-bpce/ruleset.yaml',
  [], // Optional auxiliary resources, relative to sourceRoot.
);
const path = `${immutableDirectory}/${bundle.hash}.json`;
await writeFile(path, bundle.bytes, { flag: 'wx' });
const diagnostics = await lintOpenApiContent(yaml, {
  rulesetRef: { kind: 'bundle', path, hash: bundle.hash },
});
```

The artifact is one JSON object (`manifest`, `files` containing base64 bytes), ready
for immutable object storage without an archive/extraction dependency. Its format-1
manifest contains the entry, sorted POSIX relative paths, byte lengths, SHA-256
checksums and Spectral runtime versions. The bundle identity is SHA-256 of the
UTF-8 `JSON.stringify(manifest)` emitted by the preparer (fixed property order).
An eventual transport checksum is SHA-256 of `bundle.bytes`, a separate value.
Absolute source paths, timestamps and filesystem ordering are excluded.

Spectral's existing YAML migrator and Rollup bundler collect `extends`, implicit
`functions/*.js` and transitive `.js`/`.mjs` imports. Needs is included through the
entry overlay; it must be inside the allowed root. Other auxiliary files must be
listed explicitly. No BPCE fixture is duplicated. Every delivered byte is checked
before compilation, then read through an in-memory filesystem at a fixed virtual
root. The source tree is no longer required. Install bundle objects immutably:
never overwrite a path already used for a given hash.

Only local static module imports and engine-provided Spectral builtins are
accepted. Remote imports/extends, arbitrary packages, dynamic imports, `require`
and symlinks are rejected explicitly. Additional packages must be vendored as
local ESM before preparation; no CDN fallback is available. Format-1 runtime versions record which engine prepared the sources. A worker
verifies the manifest, builtin names and file checksums, then compiles those
sources with its own pinned Spectral dependencies. Updating their versions
requires no bundle promotion. Incompatible rules still fail compilation.
The worker fingerprint includes the installed versions and isolates cached
results across deployments. Pin the engine image by digest.

These functions execute approved internal JavaScript; they are not a sandbox.
Blocking resolution does not prove that arbitrary JavaScript cannot perform I/O
(e.g. through globals). The reference tests forbid socket connections; deployment
still requires the egress policy specified in the architecture. Files accessed
dynamically by custom JavaScript are not discovered automatically.

OpenAPI document `$ref` resolution is separate: this bundle neither vendors those
resources nor changes the legacy missing document-source-URI behavior. The future
S3 document resolver must supply that context explicitly. S3 upload, catalogue
registration/promotion, bounded caches and fanout are outside this first lot.
