export class InfoExtensionNotFoundError extends Error {
  constructor(infoExtensionId: string) {
    super(`Info extension not found: ${infoExtensionId}`);
    this.name = 'InfoExtensionNotFoundError';
  }
}

export class InfoExtensionConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InfoExtensionConflictError';
  }
}
