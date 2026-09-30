export class OasCheckRulesetNotFoundError extends Error {
  constructor(rulesetId: string) {
    super(`Ruleset not found: ${rulesetId}`);
    this.name = 'OasCheckRulesetNotFoundError';
  }
}

export class OasCheckValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OasCheckValidationError';
  }
}
