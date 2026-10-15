# ADR 05: Replace Spectral runtime with Vacuum (Go)

| Field | Value |
|-------|-------|
| **Status** | **Proposed** |
| **Date** | 2026-10-15 |
| **Authors** | Engineering |
| **Related** | [03-lint-spectral-design](./03-lint-spectral-design.md) (V1 Spectral), [ADR 04](./04-lint-ruleset-consensus-adr.md) (lint module / rulesets / queue) |
| **Does not supersede** | ADR 04 product model (catalogue, consensus). This ADR only changes the **lint execution engine**. |

---

## Context

Apiora Studio runs OpenAPI lint asynchronously after `PUT /spec` (and create/import), persists diagnostics in PostgreSQL, and serves `GET /lint`. Today the engine is **Spectral** via `@apiora/oas-spectral` and `SpectralRunnerPort` → `SpectralRunnerAdapter` (Nest worker threads).

Observed limits:

1. **Workload mismatch** — lint is CPU + heap heavy (parse YAML, walk AST, evaluate rules), not I/O. Node/V8 handles I/O well; large parallel Spectral runs spike RAM/CPU and can restart small pods.
2. **Load evidence** — under concurrent `PUT /spec` + poll `GET /lint` (k6, prod-like 2 CPU / 2 GiB), unbounded Spectral concurrency caused backend restarts / client EOFs. Mitigated in app by **debounce 1.5s**, **max 2 concurrent lints**, and **120s worker timeout** (see `ProjectLintSchedulerService`). That stabilizes the API; it does not fix per-lint cost on large contracts.
3. **Scale of specs** — enterprise OpenAPI routinely reaches tens of thousands of lines. Public benchmarks (e.g. Speakeasy blog comparing Spectral / Vacuum / their Go linter) show Spectral ~10–20× slower and heavier on 50k–80k line specs.
4. **CI** — the same Spectral cost can OOM or timeout lint jobs on constrained runners.

Alternatives considered at product level:

| Option | Verdict |
|--------|---------|
| Stay on Spectral + concurrency caps | Short-term OK; wrong long-term ceiling for large specs |
| OpenLint (Spectral fork) | Same Node runtime model; does not fix CPU/RAM profile |
| Speakeasy `openapi` lint (Go) | Excellent perf; weaker drop-in for existing Spectral ruleset YAML / catalogue |
| Custom engine (Go/Rust) | Not justified; years of surface area |
| **Vacuum (Go)** | Fast native binary + **Spectral-compatible rulesets** — best fit for Apiora |

---

## Decision

**Adopt [Vacuum](https://quobix.com/vacuum/) as the OpenAPI lint execution engine**, invoked from Nest behind the existing hexagonal port. Keep **Spectral-format ruleset YAML** as the authoring/storage contract for the platform and admin catalogue.

### Architecture (unchanged outer flow)

```text
PUT /spec → schedule (debounce + concurrency) → RunProjectLintUseCase
  → LintRunnerPort.lintFile(spec, ruleset)
  → VacuumRunnerAdapter (spawn vacuum CLI)
  → map JSON → LintDiagnosticModel[]
  → project_lint_state (PostgreSQL)
GET /lint → cache read (unchanged)
```

Domain / HTTP / PG / frontend contracts stay. Only the adapter and packaging change.

### Port rename (recommended)

Rename `SpectralRunnerPort` / `SPECTRAL_RUNNER_PORT` → **`LintRunnerPort` / `LINT_RUNNER_PORT`** (diagnostics models similarly). Keep field shapes compatible with current UI (`severity`, `code`, `path`, `message`, `line`, `column`).

### Runtime packaging

**Phase 1 (default):** ship the `vacuum` binary in the **backend Docker image** (multi-stage copy). Adapter runs:

```text
vacuum lint -r <rulesetPath> -f json <specPath>
# or vacuum spectral-report when mapping is simpler
```

one-shot process per job; no long-lived Vacuum daemon. Scheduler concurrency (max 2) still applies.

**Phase 2 (optional, with ADR 04 BullMQ):** dedicated lint worker image still embedding Vacuum; Nest only enqueues jobs.

### Ruleset policy

| Ruleset kind | Expectation |
|--------------|-------------|
| Declarative YAML (`given` / `then`, core functions: `pattern`, `schema`, `truthy`, …) | Target: run as-is or with small `extends` mapping (`spectral:oas` → `vacuum:oas`) |
| Apiora Needs overlay (`apiora-needs-ruleset.yaml`) | Validate early; core `schema` functions |
| Corporate / custom **JS** (`functionsDir`, custom `function: …`) | Compatibility gate: must pass parity CI or be rewritten (Vacuum custom JS ≠ Node Spectral) |

**Hard gate before cutover:** parity script on the real BPCE default ruleset + 2–3 representative specs (small + large): compare finding codes/severities (allow documented diffs).

### Why not Speakeasy lint as primary engine

Speakeasy’s Go linter optimizes their SDK pipeline and built-in rules; custom rules use TS/goja, not the Spectral ruleset-as-source-of-truth model Apiora already ships (catalogue, Git clone, overlays). Vacuum’s explicit Spectral ruleset path minimizes migration risk for BPCE style guides.

Speakeasy remains a valid **benchmark peer**, not the default integration target.

---

## Consequences

### Positive

- Lower CPU/RAM per lint; better fit for large OpenAPI and small pods.
- Nest stays the orchestration layer (I/O, auth, PG); heavy work moves to a native child process.
- Hexagonal boundary already isolates the swap (`RunProjectLintUseCase` unchanged in spirit).
- CI lint jobs can reuse the same binary and rulesets.

### Negative / costs

- Docker image grows by the Vacuum binary; version must be pinned and upgraded deliberately.
- Not 100% Spectral: custom JS rules and some `extends` presets need validation or rewrite.
- Diagnostic `path` / codes may differ slightly → UI/tests may need golden updates.
- Two toolchains during migration (Spectral fallback flag optional).

### Neutral

- Debounce + concurrency caps remain useful with Vacuum (protect the pod under many concurrent projects).
- ADR 04 (module split, BullMQ, consensus) stays independent; Vacuum is the engine inside the lint worker.

---

## Rollout plan

| Phase | Work | Exit criteria |
|-------|------|----------------|
| **0 — ADR** | This document approved | Status → Accepted |
| **1 — Spike** | Install Vacuum locally; lint Apiora Needs + default corporate ruleset on petstore + one large fixture; document incompatibilities | Written gap list |
| **2 — Adapter** | `VacuumRunnerAdapter` + diagnostic mapper; feature flag `LINT_ENGINE=spectral\|vacuum` (default spectral) | Unit tests on mapper; flag works in compose |
| **3 — Parity CI** | Script comparing Spectral vs Vacuum on golden specs/rulesets | No unexpected severity/code deltas (or waive list) |
| **4 — Image** | Pin Vacuum in backend Dockerfile; loadtest (`pnpm docker:up:loadtest` + k6) with large-ish body optional | Stable 10 VU run; memory headroom improved vs Spectral baseline |
| **5 — Cutover** | Default `vacuum`; keep Spectral package only if still needed for ruleset resolve/cache helpers | Prod flag or release notes; Spectral runtime removable later |
| **6 — Cleanup** | Rename ports; drop off-thread Spectral worker path; update docs 03 | Docs + code consistent |

OAS Check / size ceilings (oversized refuse) remain; they are product guards, not a substitute for a faster engine.

---

## Non-goals

- Replacing Nest with Go.
- Building an in-house OpenAPI linter.
- Changing collaborative ruleset consensus (ADR 04).
- Requiring Vacuum dashboard/TUI/LSP inside Studio.

---

## Open questions

1. **Vacuum version pin** — track upstream releases how often? (propose: pin semver in Dockerfile + renovate/manual bump.)
2. **Custom JS rules in corporate rulesets** — inventory and owner for rewrites before cutover.
3. **`spectral-report` vs `lint -f json`** — which output maps cleanest to `LintDiagnosticModel`?
4. **Fallback** — keep `LINT_ENGINE=spectral` for one release after cutover, or hard switch?
5. **License / supply chain** — confirm Vacuum license and binary provenance acceptable for BPCE images.

---

## References

- Vacuum: https://quobix.com/vacuum/ — Spectral-oriented rulesets: https://quobix.com/vacuum/rulesets/custom-rulesets/
- Speakeasy (benchmark / alternate Go linter): https://www.speakeasy.com/blog/why-we-built-our-own-openapi-linter
- Current port: `apps/backend/src/shared/ports/spectral-runner.port.ts`
- Current adapter: `apps/backend/src/infrastructure/lint/spectral-runner.adapter.ts`
- Scheduler caps: `apps/backend/src/modules/project/domain/services/project-lint-scheduler.service.ts`
- Load harness: `compose.loadtest.yaml`, `scripts/k6/lint-load.js`
