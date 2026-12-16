# @apiora/lint-storage

Immutable object storage for Apiora lint inputs. Callers pass an S3 client. This package checks the bucket, the byte length, and the SHA-256 of the body before returning it.

Node only. Used by `@apiora/backend` and `@apiora/linter`.

| Package | Role |
|---------|------|
| **`@apiora/lint-storage`** | **This package:** content-addressed S3 get and put |
| `@apiora/lint-persistence` | PostgreSQL jobs, revisions, and the ruleset catalogue |
| `@apiora/linter` | Worker that reads these objects and runs Spectral |

## What `@apiora/lint-storage` provides

- `ImmutableObjectReference` — bucket, key, optional version, SHA-256, and byte length
- `objectHash` — SHA-256 of the transported bytes
- `putImmutableObject` — write with `If-None-Match: *`, then read back the stored version
- `readImmutableObject` — reject a missing object or a body that does not match the reference
- `SnapshotNotFoundError` and `SnapshotIntegrityError`

## Install (monorepo)

```json
{
  "dependencies": {
    "@apiora/lint-storage": "workspace:*"
  }
}
```

```bash
pnpm --filter @apiora/lint-storage build
```

## Usage

```ts
import {
  putImmutableObject,
  readImmutableObject,
} from '@apiora/lint-storage';

const reference = await putImmutableObject(
  client,
  bucket,
  key,
  bytes,
  'application/yaml',
);

const stored = await readImmutableObject(client, bucket, reference);
```

## Scripts

| Script | Action |
|--------|--------|
| `pnpm build` | Build `dist/` (ESM + CJS + types) |
| `pnpm build:watch` | Rebuild on change |
| `pnpm typecheck` | `tsc --noEmit` |

## Related packages

- `@apiora/lint-persistence` — durable lint jobs and catalogue rows
- `@apiora/oas-spectral` — Spectral runner that consumes the stored snapshot and bundle
