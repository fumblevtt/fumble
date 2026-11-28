import { treaty } from '@elysiajs/eden';
import { AccountPermission } from '@fumblevtt/shared';
import { getTestDatabase } from '@server/test/helpers';
import { signInLimiter } from '@server/utils/rateLimit';
import { beforeEach, describe, expect, test } from 'bun:test';
import Elysia from 'elysia';
import { ConflictError, ForbiddenError, PasswordMismatchError } from '@server/exceptions';
import { SetupController } from './index';
import { SetupService } from './service';

const db = getTestDatabase();
const api = treaty(
  new Elysia().error({ ConflictError, ForbiddenError, PasswordMismatchError }).use(SetupController),
);

const administrator = (setupCode: string) => ({
  setupCode,
  name: 'Game Master',
  email: 'gm@example.com',
  password: 'correct horse battery staple',
  confirmPassword: 'correct horse battery staple',
});

beforeEach(() => {
  db.query(`DELETE FROM accounts WHERE permission = ? OR email = ?`).run(
    AccountPermission.Admin,
    'gm@example.com',
  );
  signInLimiter.clear();
});

describe('SetupController', () => {
  test('GET /setup is required while there is no administrator', async () => {
    const { data } = await api.setup.get();
    expect(data).toEqual({ required: true });
  });

  test('POST /setup creates the administrator once and signs them in', async () => {
    const code = SetupService.issueCode();

    const created = await api.setup.post(administrator(code));
    expect(created.status).toBe(201);
    expect(created.response.headers.getSetCookie().join(';')).toContain('account_access_token=');

    const account = db
      .query<{ permission: string }, [string]>(`SELECT permission FROM accounts WHERE email = ?`)
      .get('gm@example.com');
    expect(account?.permission).toBe(AccountPermission.Admin);
    expect((await api.setup.get()).data).toEqual({ required: false });

    const again = await api.setup.post({ ...administrator(code), email: 'other@example.com' });
    expect(again.status).toBe(409);
  });

  test('POST /setup rejects a wrong setup code', async () => {
    SetupService.issueCode();
    const { status } = await api.setup.post(administrator('wrong-code'));
    expect(status).toBe(403);
    expect(SetupService.isRequired()).toBe(true);
  });

  test('POST /setup accepts the code regardless of case and surrounding spaces', async () => {
    const code = SetupService.issueCode();
    const { status } = await api.setup.post(administrator(`  ${code.toUpperCase()} `));
    expect(status).toBe(201);
  });
});
