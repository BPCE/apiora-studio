export class RulesetNotFoundError extends Error {
  constructor(rulesetId: string) {
    super(`Ruleset not found: ${rulesetId}`);
    this.name = 'RulesetNotFoundError';
  }
}

export class RulesetValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RulesetValidationError';
  }
}

export class RulesetConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RulesetConflictError';
  }
}
