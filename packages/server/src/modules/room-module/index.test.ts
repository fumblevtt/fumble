import { treaty } from '@elysiajs/eden';
import { describe, expect, test } from 'bun:test';
import Elysia from 'elysia';
import { ModuleRegistryController } from './index';

describe('ModuleRegistryController', () => {
  test('GET /module-registry lists the public modules without signing in', async () => {
    const { data, status } = await treaty(new Elysia().use(ModuleRegistryController))[
      'module-registry'
    ].get();

    expect(status).toBe(200);
    expect(data).toEqual([]);
  });
});
