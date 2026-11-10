# Linter v2 validation

Read reports in implementation order. Counts, commands, identities and limitations
belong to each report's validation date; translating these documents does not rerun
their tests or benchmarks.

| Order | Report                                                      | Scope                                                                    |
| ----- | ----------------------------------------------------------- | ------------------------------------------------------------------------ |
| 1     | [Phase 0](./phase-0.md)                                     | ESM/CommonJS, off-thread execution and frozen Business BPCE references   |
| 2     | [Phase 5](./phase-5.md)                                     | Legacy/Piscina parity and post-review fixes                              |
| 3     | [Phase 5 local observation](./phase-5-local-observation.md) | Interrupted real-contract observation and explicit environment limits    |
| 4     | [Phase 6](./phase-6.md)                                     | Piscina as sole engine, primary publication and asynchronous checks      |
| 5     | [Memory performance](./performance-memory.md)               | OOM handling and measured large-contract memory requirements             |
| 6     | [Volume and diagnostics UI](./performance-volumetry-ui.md)  | Controlled contract sizes, response volume and real-browser observations |
| 7     | [Readability cleanup](./readability-cleanup.md)             | Historical conventions, complete file inventory and quality checks       |

These are the reports currently available; missing phase reports are not implied
to exist. Historical legacy/shadow commands describe their respective phases.
For the current runtime, use the [linter README](../../../apps/linter/README.md).

## Design references

- [Target architecture](../../architecture/12-linter-v2.md)
- [Migration plan](../../architecture/13-linter-v2-migration.md)
- [Original audit](../../architecture/apiora-lint-audit.md), retained in its supplied French version.
