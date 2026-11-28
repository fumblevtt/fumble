export class GamemasterRequiredError extends Error {
  status = 409;

  constructor(message?: string) {
    super(message ?? 'At least one user must have Gamemaster permission.');
    this.name = 'GamemasterRequiredError';
  }
}
