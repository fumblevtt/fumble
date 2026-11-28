export class SocketNotReadyError extends Error {
  status = 503;

  constructor(message?: string) {
    super(message ?? 'Socket server not initialized');
    this.name = 'SocketNotReadyError';
  }
}
