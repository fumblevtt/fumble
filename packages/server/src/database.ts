import { Database as BunDatabase } from 'bun:sqlite';

export class DatabaseContext {
  private static instance: DatabaseContext;
  public db: BunDatabase;

  private constructor() {
    this.db = new BunDatabase('../database.sqlite', {
      create: true,
    });
  }

  public static getInstance(): DatabaseContext {
    if (!DatabaseContext.instance) {
      DatabaseContext.instance = new DatabaseContext();
    }
    return DatabaseContext.instance;
  }
}

