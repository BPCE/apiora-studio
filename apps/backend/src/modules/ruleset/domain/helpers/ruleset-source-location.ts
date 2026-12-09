import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { StoragePort } from '@shared/ports/storage.port';

export function rulesetSourceLocation(storageKey: string): {
  prefix: string;
  entry: string;
} {
  const match =
    /^(catalog\/rulesets-global\/[^/]+(?:\/sources\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?)\/(.+)$/.exec(
      storageKey,
    );
  if (
    !match ||
    match[2]
      .split('/')
      .some((part) => !part || part === '..' || part === '.') ||
    match[2].includes('\\')
  )
    throw new Error('Invalid ruleset source key');
  return { prefix: match[1], entry: match[2] };
}

export function readRulesetSource(
  storage: StoragePort,
  storageKey: string,
): Promise<string> {
  // New archive-backed sources have an explicit immutable source-tree identity.
  if (
    !/^catalog\/rulesets-global\/[^/]+\/sources\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\//.test(
      storageKey,
    )
  )
    return storage.readText(storageKey);
  const { prefix, entry } = rulesetSourceLocation(storageKey);
  return storage.withDirectory(prefix, (root) =>
    readFile(join(root, entry), 'utf8'),
  );
}
