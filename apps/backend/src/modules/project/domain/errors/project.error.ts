export const PROJECT_IDENTITY_CONFLICT_MESSAGE =
  'A project with this name, spec version, and document version already exists.';

export class ProjectSlugAlreadyExistsError extends Error {
  constructor() {
    super(PROJECT_IDENTITY_CONFLICT_MESSAGE);
    this.name = 'ProjectSlugAlreadyExistsError';
  }
}

export class ProjectNotFoundError extends Error {
  constructor(projectId: string) {
    super(`Project not found: ${projectId}`);
    this.name = 'ProjectNotFoundError';
  }
}

export class ProjectSpecNotFoundError extends Error {
  constructor(projectId: string) {
    super(`Project spec file not found: ${projectId}`);
    this.name = 'ProjectSpecNotFoundError';
  }
}

export class ProjectValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProjectValidationError';
  }
}

export class LintPublicationChangedError extends Error {
  constructor() {
    super('The lint publication is no longer current.');
  }
}
