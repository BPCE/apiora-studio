# Linter v2 validation

Read reports in implementation order. Counts, commands, identities and limitations
belong to each report's validation date.

| Order | Report                                                     | Scope                                                                    |
| ----- | ---------------------------------------------------------- | ------------------------------------------------------------------------ |
| 1     | [Phase 0](./phase-0.md)                                    | ESM/CommonJS, off-thread execution and frozen Business BPCE references   |
| 2     | [Phase 5](./phase-5.md)                                    | Legacy/Piscina parity and post-review fixes                              |
| 3     | [Phase 6](./phase-6.md)                                    | Piscina as sole engine, primary publication and asynchronous checks      |
| 4     | [Memory performance](./performance-memory.md)              | OOM handling and measured large-contract memory requirements             |
| 5     | [Volume and diagnostics UI](./performance-volumetry-ui.md) | Controlled contract sizes, response volume and real-browser observations |

These are the reports currently available; missing phase reports are not implied
to exist. Historical legacy/shadow commands describe their respective phases.
For the current runtime, use the [linter README](https://github.com/BPCE/apiora-studio/blob/main/apps/linter/README.md).

## Design references

- [Target architecture](../../architecture/12-linter-v2.md)
- [Migration plan](../../architecture/13-linter-v2-migration.md)
- [Original audit](../../architecture/apiora-lint-audit.md)
