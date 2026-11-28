export class ResourceNotFoundError extends Error {
  status = 404;

  constructor(message?: string) {
    super(message ?? 'Resource not found');
    this.name = 'ResourceNotFoundError';
  }
}
