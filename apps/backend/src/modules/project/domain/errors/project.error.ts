export class ProjectSlugAlreadyExistsError extends Error {
  constructor(slug: string) {
    super('A project with this name already exists.');
    this.name = 'ProjectSlugAlreadyExistsError';
    void slug;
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
