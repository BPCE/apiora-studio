import { RulesetValidationError } from '@modules/ruleset/domain/errors/ruleset.error';

import type { RulesetModel } from '../models/ruleset.model';

type MutableAction = 'updated' | 'deleted' | 'synced';

export const assertRulesetMutable = (
  ruleset: Pick<RulesetModel, 'source' | 'isPlatformDefault'>,
  action: MutableAction,
): void => {
  if (ruleset.source === 'builtin' || ruleset.isPlatformDefault) {
    throw new RulesetValidationError(
      `Built-in platform rulesets cannot be ${action}`,
    );
  }
};
