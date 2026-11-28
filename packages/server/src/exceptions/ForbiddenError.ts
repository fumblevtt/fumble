export class ForbiddenError extends Error {
  status = 403;

  constructor(message?: string) {
    super(message ?? 'Forbidden');
    this.name = 'ForbiddenError';
  }
}
