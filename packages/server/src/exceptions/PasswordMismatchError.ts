export class PasswordMismatchError extends Error {
  status = 400;

  constructor(message?: string) {
    super(message ?? 'Passwords do not match');
    this.name = 'PasswordMismatchError';
  }
}
