export class WorkspaceSlugAlreadyExistsError extends Error {
  constructor(slug: string) {
    super(`Workspace slug already exists: ${slug}`);
    this.name = 'WorkspaceSlugAlreadyExistsError';
  }
}

export class WorkspaceNameAlreadyExistsError extends Error {
  constructor(name: string) {
    super(`Workspace name already exists: ${name}`);
    this.name = 'WorkspaceNameAlreadyExistsError';
  }
}

export class WorkspaceValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkspaceValidationError';
  }
}

export class WorkspaceNotFoundError extends Error {
  constructor(workspaceId: string) {
    super(`Workspace not found: ${workspaceId}`);
    this.name = 'WorkspaceNotFoundError';
  }
}
