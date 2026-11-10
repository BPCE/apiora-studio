# Business BPCE — frozen local reference

This fixture is the only tracked copy of the BPCE ruleset needed by Spectral tests.
It replaces their former Git download; no copy of Needs is added.

## Origin verified on 4 November 2026

Read-only local PostgreSQL catalogue inspection: `bpce-business-api` is the platform
default. Its entry is `apiora-default-ruleset.yaml`, extending
`rulesets/main-businessapi-release-ruleset.yaml`, then `apiora-needs-ruleset.yaml`.
Projects with explicit selection may use another ruleset: this reference covers
the Business default, not all projects or remote BPCE deployments.

The 22 YAML/MJS files in `rulesets/` are copied unchanged from that local catalogue
and match corresponding backend cache files. The cache reports repository
`https://github.com/BPCE/bpce-api-guidelines-rulesets.git`, commit
`14005808ecd2f75f7c05c67f4625cb4e6542e65a`; this declared provenance was not rechecked
over the network. Tracked content here is the test reference, independently of
remote branch `main`.

Only the local Business release dependency closure is retained: no Universal or
Arazzo preset, upstream README or cache. Associated JavaScript functions:

- `model-integrity-ruleset.mjs`;
- `security-custom-ruleset.mjs`;
- `owasp-extended-ruleset.mjs` and `imported/owasp-ruleset.mjs` (OWASP 2.0.1, attribution retained);
- `spectral-documentation-ruleset-extended.mjs` and `imported/spectral-documentation-ruleset.mjs` (documentation 1.3.1, attribution retained).

Spectral package imports are supplied locally through bundler builtins and lockfile
dependencies. unpkg comments are attributions, not downloads. Upstream licence
headers are retained. `ruleset.yaml` reproduces the backend overlay with a relative
path to existing Needs file `../../rules/apiora-needs-ruleset.yaml`, verified
identical to the catalogue copy at capture time.

## Cases and results

`valid.yaml` contains one GET operation with OAuth2, models and responses; variants
are small mutations in `src/business-reference.spec.ts` without duplicating YAML.
They reuse the Needs structure already tested by `resolve-ruleset.spec.ts`.

| Case                | Reference                                                                                            |
| ------------------- | ---------------------------------------------------------------------------------------------------- |
| `valid`             | No Business errors/warnings; four Needs info diagnostics because steps are unfilled                  |
| `business`          | Title containing API, non-SemVer version and empty operationId                                       |
| `security`          | OAuth2 scope referenced but absent from the scheme: native rule and BPCE JS function                 |
| `documentation`     | Missing operation description; generic `info-description-valid-content` information hidden by Studio |
| `apiora-complete`   | No Needs diagnostics; existing `extensions-authorized` conflict on `x-apiora-needs`                  |
| `apiora-incomplete` | Needs info retained by Studio; same existing extension conflict                                      |

The extension conflict is intentionally recorded as current behaviour, not fixed
to make tests pass. `valid` complies with Business but does not produce an entirely
empty list: Needs remains to be filled. No engine exception is accepted as a reference.

Vitest snapshots in `src/__snapshots__/business-reference.spec.ts.snap` retain
separate diagnostics before filtering and after `filterStudioLintDiagnostics`,
with HTTP contract fields (`code`, `severity`, `path`, `message`), sorted without
removing duplicates. Positions are not in goldens; repetitions also compare full
results in order, after clearing the Spectral cache and after another contract
(A→B→A). The test prohibits network connections and checks none were attempted.

Run from the root:

```sh
pnpm --filter @apiora/oas-diagnostics build
pnpm --filter @apiora/oas-spectral build
pnpm --filter @apiora/oas-spectral test
```

To review only the references:

```sh
pnpm --filter @apiora/oas-spectral exec vitest run src/business-reference.spec.ts
```

For an approved ruleset/engine change, explicitly edit affected files, then use
`--update` on this command and review the snapshot diff. Do not regenerate snapshots
to conceal a regression. The future linter must reproduce these results or obtain
approval for an explicit difference. No capture script, provenance manifest or CI change.
