export class UnauthorizedError extends Error {
  status = 401;

  constructor(message?: string) {
    super(message ?? 'Unauthorized');
    this.name = 'UnauthorizedError';
  }
}
