export class PayloadTooLargeError extends Error {
  status = 413;

  constructor(message?: string) {
    super(message ?? 'Payload Too Large');
    this.name = 'PayloadTooLargeError';
  }
}
