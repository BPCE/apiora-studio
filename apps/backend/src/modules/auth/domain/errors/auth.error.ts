export class InvalidCredentialsError extends Error {
  constructor() {
    super('Invalid email or password');
    this.name = 'InvalidCredentialsError';
  }
}

export class WorkspaceBlockedError extends Error {
  constructor() {
    super('This workspace account is blocked. Contact your administrator.');
    this.name = 'WorkspaceBlockedError';
  }
}
