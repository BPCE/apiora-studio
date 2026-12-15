# Working in Apiora Studio

Read this file before editing, together with any instructions in the affected directory.

## Scope and conventions

- Follow the surrounding code and historical conventions; use the existing Prettier and ESLint configurations rather than introducing a new style.
- Write documentation, code comments, and **all product UI copy** (labels, toasts, empty states, spinners, errors, tooltips, aria text) in **English**. Do not add French or other localized strings in the apps. Preserve Unicode test fixtures and upstream licence notices only.
- Apply DRY, KISS and YAGNI. Preserve the hexagonal architecture and NestJS/Drizzle conventions. Avoid unrelated refactoring, file moves and abstractions without a concrete need.
- Keep style cleanups separate from behavior changes. Preserve existing local work and do not commit or push unless requested.
- Use `ci:`, `chore:`, `docs:` or `test:` for CI, build, maintenance, documentation or test-only changes without application behavior changes. Reserve `feat:` and `fix:` for application behavior changes: scopes such as `fix(ci):` still trigger Release Please version bumps. Apply this to commit messages, PR titles and final merge/squash messages.

## New workspace packages

When adding a package under `packages/`, copy an existing library package such as `@apiora/oas-check`. Do not invent a second layout.

- `package.json`: `private`, a one-line `description`, `license: "Apache-2.0"`, `type: "module"`, `sideEffects: false`, `main` / `module` / `types`, an `exports` map with `types`, `import`, and `require`, and `files: ["dist"]`. A package that re-exports nominal types from a dual ESM/CJS dependency (Drizzle tables) must nest `types` under `import` (`.d.ts`) and `require` (`.d.cts`). A single top-level `types` entry makes a CommonJS consumer load the ESM declarations and see two copies of that dependency.
- Scripts: `build` (`tsup`), `build:watch` (`tsup --watch`), and `typecheck` (`tsc --noEmit`). Add `test` (`vitest run`) when the package has unit tests.
- `tsconfig.json`: the same compiler options as the other library packages (`ES2022`, `Bundler`, `verbatimModuleSyntax`, `noUncheckedIndexedAccess`, `rootDir: "./src"`, `noEmit`).
- `tsup.config.ts`: ESM and CJS, `dts`, sourcemaps, `treeshake`, `clean: !options.watch`, and `external` for workspace and runtime dependencies.
- `README.md` in English: package name, role, what it exports, an install snippet, a short usage example, and the scripts. Match the headings used by `@apiora/oas-diagnostics` and `@apiora/oas-check`.
- `src/index.ts` only re-exports. Put each operation in its own file, the same way `@apiora/oas-parser` and `@apiora/oas-diagnostics` do. Do not leave the implementation in the barrel.
- A new app under `apps/` follows the nearest existing app: `license: "Apache-2.0"`, a description, and a README. Do not leave those out.

## Hexagonal Architecture

These rules apply to NestJS application modules under `apps/backend` (and the same shapes elsewhere when they appear).

- Prefer SOLID alongside DRY, KISS and YAGNI: one clear responsibility per type, depend on ports, keep designs as simple as the guarantees allow.
- One Use Case represents one application intention.
- Every Use Case exposes exactly one public operation: `execute()`. Internal helpers stay private. Do not apply the `execute()` rule to domain services, ports, adapters or repositories.
- Controllers stay thin: HTTP mapping and `useCase.execute()` only.
- Separate application orchestration, domain rules and infrastructure. Use Cases depend on ports, never on infrastructure adapters.
- Domain code must not depend on frameworks or persistence drivers.
- NestJS timers, queue workers and other technical schedulers belong next to infrastructure peers (for example under `infrastructure/lint`), not in `domain/` by default. Domain ports still own durable fencing, leases and persistence contracts.
- Keep services cohesive: group methods that share one reason to change. Do not split a class into one service per method, and do not grow facades that mix unrelated concerns.
- SQL, Drizzle and S3 integrations belong to infrastructure (or SPI adapters that implement ports).
- Follow existing module structure and naming conventions (`domain/use-cases`, `domain/ports`, `domain/helpers`, `spi/adapters`, `api/controllers`).
- Do not export free utility functions from the same file as a service class. Place shared helpers in a dedicated helper/util file in the layer that owns the concern.
- Do not create files or abstractions without a clear responsibility. Prefer one focused file over a cloud of `.utils` / `.helpers` / `.queries` / `.services`. A sibling `.queries.ts` next to an adapter is acceptable when it isolates coherent, complex SQL (for example JSONB pagination and publication fencing).
- When refactoring for readability, preserve reliability guarantees: idempotence, leases, heartbeats, fencing, retries, deferred work, cursor progress and concurrency protections. If a structural change might alter one of those, stop and validate before shipping it.

## Test quality

- Prefer descriptive, named constants over repeated magic values (for example `PROJECT_ID`, `WORKSPACE_ID`, `RULESET_ID`, `PUBLISHED_LINT_JOB_ID`).
- Constant values must look like real production formats. For UUID fields, generate with `randomUUID()` from `node:crypto` (for example `const PROJECT_ID = randomUUID()`), assigned once at module scope so mocks and assertions share the same value. Do not use placeholders (`project`, `p1`) or digit-run fakes (`11111111-1111-4111-8111-111111111111`). Match other formats too (quoted lint summary ETags, revision ETags, ISO timestamps, request ids).
- Use meaningful identifiers for projects, workspaces, rulesets and lint jobs.
- Reuse those named constants in mocks and assertions within the same file.
- Keep test fixtures local unless genuine reuse justifies sharing. Do not invent shared factories when a local constant is enough.
- Avoid unnecessary mocks, casts and implementation coupling.
- Tests must remain readable, deterministic and behavior-oriented. Preserve concurrency and safety scenarios when refactoring.

## TypeScript — code quality and readability

These rules apply to all handwritten TypeScript, including tests.

- Declare explicit, named type imports at the top of each file. Use `import type` when a dependency is used exclusively as a type; do not use inline import types such as `import('@apiora/contracts').RulesetVersion` or `typeof import('module')`.
- Preserve runtime imports required by Angular/NestJS injection, decorators or other runtime use. Do not automatically convert them to type-only imports.
- Keep imports at the top, ordered and grouped according to the existing project style and applicable ESLint configuration.
- Do not use `require()` inside TypeScript application functions. Do not hide dynamic `import()` inside a method without a concrete lazy-loading requirement. Preserve legitimate deferred loading and test initialization order; make the reason clear.
- Group related class properties and separate the constructor, getters and methods with blank lines. Keep public operations and private helpers clearly organized; preserve field initialization order.
- Separate logical steps within methods. Prefer meaningful names and straightforward control flow over compact expressions; never sacrifice readability to reduce line count.
- Avoid unnecessary type aliases, casts, non-null assertions and complicated generic types. Extract a helper only when it makes a responsibility easier to understand.

## Verification

- Run formatting, lint, typechecks and relevant tests for the affected modules, then `git diff --check`. Report checks that fail or cannot run; do not disable rules to make them pass.
- Preserve runtime behavior when cleaning up style or imports; check emitted code where useful, especially around dependency injection and deferred loading.
