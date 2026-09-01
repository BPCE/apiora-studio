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

Default API guidelines are synced from a remote URL at backend startup (not vendored in git).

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
  defaultRulesetUrl: process.env.DEFAULT_RULESET_URL!,
});

const ruleset = await resolveRuleset(getDefaultRulesetRef());
const ref = resolveDefaultRulesetRef(process.env.APIORA_RULESET_PATH);
```

Backend env:

| Variable | Role |
|----------|------|
| `DEFAULT_RULESET_URL` | Raw URL of `main-ruleset.yaml` (**required** unless `APIORA_RULESET_PATH` is set) |
| `DEFAULT_RULESET_REPO_URL` | Git clone URL when not a GitHub raw URL (private Git host) |
| `DEFAULT_RULESET_REF` | Branch or tag (default: `main`) |
| `APIORA_RULESET_PATH` | Optional override: lint from a local YAML file instead of the cache |

Cache directory: `$APIORA_STORAGE_ROOT/rulesets-cache/` (generated overlay + synced `rulesets/` tree).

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
