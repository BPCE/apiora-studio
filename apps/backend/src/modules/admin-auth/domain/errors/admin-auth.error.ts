export class InvalidAdminCredentialsError extends Error {
  constructor() {
    super('Invalid admin credentials');
    this.name = 'InvalidAdminCredentialsError';
  }
}
