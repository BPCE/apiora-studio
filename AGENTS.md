# Working in Apiora Studio

Read this file before editing, together with any instructions in the affected directory.

## Scope and conventions

- Follow the surrounding code and historical conventions; use the existing Prettier and ESLint configurations rather than introducing a new style.
- Write documentation and code comments in English. Preserve deliberate localized UI messages, Unicode test data and upstream licence notices.
- Apply DRY, KISS and YAGNI. Preserve the hexagonal architecture and NestJS/Drizzle conventions. Avoid unrelated refactoring, file moves and abstractions without a concrete need.
- Keep style cleanups separate from behavior changes. Preserve existing local work and do not commit or push unless requested.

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
