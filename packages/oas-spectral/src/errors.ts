export class UnknownBuiltinRulesetError extends Error {
  constructor(id: string) {
    super(`Unknown built-in ruleset id: ${id}`);
    this.name = 'UnknownBuiltinRulesetError';
  }
}

export class InvalidRulesetFileError extends Error {
  constructor(path: string) {
    super(`Ruleset file must contain a YAML object: ${path}`);
    this.name = 'InvalidRulesetFileError';
  }
}

export class UnknownRulesetExtendsError extends Error {
  constructor(reference: string) {
    super(`Unknown ruleset extends reference: ${reference}`);
    this.name = 'UnknownRulesetExtendsError';
  }
}

export class RulesetCacheNotReadyError extends Error {
  constructor() {
    super(
      'Default ruleset cache is not ready. Call ensureDefaultRulesetCache() at startup first.',
    );
    this.name = 'RulesetCacheNotReadyError';
  }
}
