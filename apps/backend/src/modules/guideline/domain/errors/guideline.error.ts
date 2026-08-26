export class GuidelineNotFoundError extends Error {
  constructor(guidelineId: string) {
    super(`Guideline not found: ${guidelineId}`);
    this.name = 'GuidelineNotFoundError';
  }
}

export class GuidelineValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GuidelineValidationError';
  }
}
