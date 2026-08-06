import { Ruleset } from '@stoplight/spectral-core';
import { bundleAndLoadRuleset } from '@stoplight/spectral-ruleset-bundler/with-loader';
import { fetch } from '@stoplight/spectral-runtime';
import { oas } from '@stoplight/spectral-rulesets';
import * as fs from 'node:fs';
import { isAbsolute, resolve } from 'node:path';

import { UnknownBuiltinRulesetError } from './errors';
import type { RulesetRef } from './types';

const toAbsoluteRulesetPath = (rulesetPath: string): string =>
  isAbsolute(rulesetPath) ? rulesetPath : resolve(rulesetPath);

const resolveBuiltinRuleset = (id: RulesetRef & { kind: 'builtin' }): Ruleset => {
  if (id.id === 'oas-default') {
    return new Ruleset(oas);
  }

  throw new UnknownBuiltinRulesetError(id.id);
};

const resolveFileRuleset = async (
  ref: RulesetRef & { kind: 'file' },
): Promise<Ruleset> =>
  bundleAndLoadRuleset(toAbsoluteRulesetPath(ref.path), { fs, fetch });

export const resolveRuleset = async (ref: RulesetRef): Promise<Ruleset> => {
  if (ref.kind === 'builtin') {
    return resolveBuiltinRuleset(ref);
  }

  return resolveFileRuleset(ref);
};
