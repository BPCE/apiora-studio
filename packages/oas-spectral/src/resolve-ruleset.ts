import * as spectralCore from '@stoplight/spectral-core';
import type { Ruleset as RulesetInstance } from '@stoplight/spectral-core';
import { bundleAndLoadRuleset } from '@stoplight/spectral-ruleset-bundler/with-loader';
import { fetch } from '@stoplight/spectral-runtime';
import { oas } from '@stoplight/spectral-rulesets';
import * as fs from 'node:fs';
import { isAbsolute, resolve } from 'node:path';

import { UnknownBuiltinRulesetError } from './errors';
import { loadRulesetBundle } from './ruleset-bundle';
import type { RulesetRef } from './types';

// Use the CommonJS default namespace in native Node ESM as well as CJS.
const { Ruleset } =
  (spectralCore as typeof spectralCore & { default?: typeof spectralCore })
    .default ?? spectralCore;

const toAbsoluteRulesetPath = (rulesetPath: string): string =>
  isAbsolute(rulesetPath) ? rulesetPath : resolve(rulesetPath);

const resolveBuiltinRuleset = (
  id: RulesetRef & { kind: 'builtin' },
): RulesetInstance => {
  if (id.id === 'oas-default') {
    return new Ruleset(oas);
  }

  throw new UnknownBuiltinRulesetError(id.id);
};

const resolveFileRuleset = async (
  ref: RulesetRef & { kind: 'file' },
): Promise<RulesetInstance> =>
  bundleAndLoadRuleset(toAbsoluteRulesetPath(ref.path), { fs, fetch });

export const resolveRuleset = async (
  ref: RulesetRef,
): Promise<RulesetInstance> => {
  if (ref.kind === 'builtin') {
    return resolveBuiltinRuleset(ref);
  }

  if (ref.kind === 'bundle') {
    return loadRulesetBundle(await fs.promises.readFile(ref.path), ref.hash);
  }

  return resolveFileRuleset(ref);
};
