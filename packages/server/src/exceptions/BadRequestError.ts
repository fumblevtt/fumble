export class BadRequestError extends Error {
  status = 400;

  constructor(message?: string) {
    super(message ?? 'Bad Request');
    this.name = 'BadRequestError';
  }
}
