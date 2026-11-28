export class EmailAlreadyInUseError extends Error {
  status = 409;

  constructor(message?: string) {
    super(message ?? 'Email already in use');
    this.name = 'EmailAlreadyInUseError';
  }
}
