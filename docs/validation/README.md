# Validation reports

Dated evidence from implementation checks and local measurements. Reports describe
what was executed at the time; they do not certify current deployment behaviour.

- [Modeling P0 validation](./modeling-p0-validation.md): integrity guarantees, alias policy, 744 automated tests, 16 real scenarios and before/after benchmarks.
- [Modeling final review](./modeling-final-review.md): accepted real save/lint measurements, final UX checks, delivery Git inventory and deferred P0 tickets.
- [Modeling audit and improvements](./modeling-audit.md): composition, array UI, YAML ordering and local benchmarks.
- [Linter v2](./linter-v2/README.md): phase validation, parity, memory and volume checks.

For design decisions, see [technical architecture](../architecture/README.md).

- [Modeling architecture consolidation](./modeling-architecture-consolidation.md): targeted mutations, local-draft AST and bounded saves, including performance tradeoffs, the final lint-contract test alignment, and the dated YAML/AST audit with reproducible benchmark evidence.

- [Lint contract test alignment](./lint-contract-test-alignment.md): isolated reference reproduction, preserved publication/concurrency assertions, negative controls and final 1,361-test green workspace verification.
