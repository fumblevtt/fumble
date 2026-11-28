export class InternalServerError extends Error {
  status = 500;

  constructor(message?: string) {
    super(message ?? 'Internal Server Error');
    this.name = 'InternalServerError';
  }
}
