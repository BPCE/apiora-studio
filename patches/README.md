# Dependency patches

## detect-port 2.1.0

The patch copies the MIT license identifier from the upstream package manifest
into its nested `dist/package.json` so license scans identify both manifests.

## khroma 2.1.0

The existing patch adds the missing MIT license metadata used by license checks.

## pacote 21.5.1

`tar` 7 has no patched release for the current security advisories. The workspace
therefore pins `tar` 8.0.2. Unlike tar 7, tar 8 extracts an input asynchronously
and returns a Web `ReadableStream` when creating an archive without a file.

The pacote patch adapts its two streaming integration points to those APIs:

- Extraction passes the existing input and security options to `tar.x`, awaits
  completion, propagates failures and retains extraction metadata.
- Archive creation converts the Web stream to a Node stream before piping it
  into pacote's existing Minipass stream.

The filters for links, ignore files, ownership and permissions remain in pacote.
`node-gyp` is upgraded separately to version 13, which supports tar 8 natively.

Run `pnpm test:dependencies` to verify local packing and extraction, executable
permissions, ignore-file handling, link exclusion and malformed-archive rejection.
These tests run in the quality workflow without accessing the network.

Remove this patch when pacote natively supports tar 8, after running the same
compatibility checks against the replacement version.

## require-like 0.1.2

The published package includes Felix Geisendörfer's MIT license in `License`, but
its manifest has no SPDX license field. This patch declares `MIT` without changing
code or the upstream license text, so SPDX consumers retain the correct metadata.

## @easyops-cn/docusaurus-search-local 0.52.3

Apiora configures only English local search. Lunr already includes English, so the
workspace override removes the plugin's unused `lunr-languages` dependency, which
is licensed MPL-1.1. The patch rejects any non-English language configuration
before index generation, instead of failing later on a missing optional module.
The English index and search UI remain unchanged. Other languages require a
separate dependency/license review. Remove the patch and override together if
that support is intentionally introduced.
