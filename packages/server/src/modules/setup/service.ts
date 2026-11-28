import { AccountPermission } from '@fumblevtt/shared';
import { db } from '@server/db/client';
import { ConflictError, ForbiddenError, PasswordMismatchError } from '@server/exceptions';
import { getPassphrase } from '@server/utils/passphrase';
import { timingSafeEqual } from 'node:crypto';
import { AccountModel } from '../auth/model';
import { AccountService } from '../auth/service';
import type { SetupCreateAdministratorModel } from './model';

let setupCode: string | null = null;

const matchesSetupCode = (input: string) => {
  if (!setupCode) return false;
  const expected = Buffer.from(setupCode);
  const actual = Buffer.from(input.trim().toLowerCase());
  return actual.length === expected.length && timingSafeEqual(actual, expected);
};

export abstract class SetupService {
  static isRequired() {
    return !db
      .query(`SELECT 1 FROM accounts WHERE permission = $permission`)
      .get({ $permission: AccountPermission.Admin });
  }

  /** Only someone with access to the server's console may claim a new instance. */
  static issueCode() {
    setupCode = getPassphrase();
    return setupCode;
  }

  static async createAdministrator({ setupCode: code, ...account }: SetupCreateAdministratorModel) {
    if (account.password !== account.confirmPassword) throw new PasswordMismatchError();
    const passwordHash = await Bun.password.hash(account.password);

    // Checked after the await, so of two requests at once only one creates an administrator.
    if (!this.isRequired()) throw new ConflictError('The instance is already set up');
    if (!matchesSetupCode(code)) throw new ForbiddenError('Wrong setup code');

    const entity = AccountService.insert({
      name: account.name,
      email: account.email,
      passwordHash,
      permission: AccountPermission.Admin,
    });
    setupCode = null;
    return AccountModel.fromEntity(entity);
  }
}
