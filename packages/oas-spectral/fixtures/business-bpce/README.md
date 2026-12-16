# Business BPCE test fixture

Offline reference for the Business release ruleset and its transitive YAML/MJS
files. `ruleset.yaml` reuses the existing Needs overlay without copying it.

## Origin and licences

Captured from the local catalogue on 4 November 2026. The backend cache reported
[BPCE rulesets](https://github.com/BPCE/bpce-api-guidelines-rulesets), commit
`14005808ecd2f75f7c05c67f4625cb4e6542e65a`; remote provenance was not independently
verified. This fixture does not track the remote `main` branch.

Local adaptations translate TODO comments into English without changing rule
values. Comments affect bundle hashes. Preserve upstream licence headers and
vendored OWASP/documentation attributions.

## Tests and updates

Run from the repository root:

```sh
pnpm --filter @apiora/oas-diagnostics build
pnpm --filter @apiora/oas-spectral build
pnpm --filter @apiora/oas-spectral exec vitest run src/business-reference.spec.ts
```

The six reference cases compare raw and Studio-filtered diagnostics. They retain
known behaviour, including the `extensions-authorized` conflict on `x-apiora-needs`.

Change fixtures only for an approved ruleset update. Use `--update` on the test
command to regenerate snapshots, then review the diff; never regenerate them to
hide a regression.
